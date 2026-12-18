"""Database layer supporting PostgreSQL/Supabase via DATABASE_URL with safe SQLite fallback."""
import os
import re
import sqlite3
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

_PG_FALLBACK_REASON = None
_PG_RETRY_AFTER = 0.0
_PG_COOLDOWN_SECS = 60.0
_URL_SCRUB_RE = re.compile(r"postgres(?:ql)?://\S+", re.IGNORECASE)


def _sanitize_error(exc):
    text = _URL_SCRUB_RE.sub("postgresql://***", str(exc) or type(exc).__name__)
    text = re.sub(r"password\s*=\s*\S+", "password=***", text, flags=re.IGNORECASE)
    return text.strip()[:220]


def database_url():
    raw = os.environ.get("DATABASE_URL", "").strip()
    if len(raw) >= 2 and raw[0] == raw[-1] and raw[0] in ("'", '"'):
        raw = raw[1:-1].strip()
    if raw.startswith("postgres://"):
        raw = "postgresql://" + raw[len("postgres://"):]
    return raw


def is_postgres():
    return active_storage() == "postgres"


def active_storage():
    url = database_url()
    if url.startswith("postgresql://") and _PG_FALLBACK_REASON is None:
        return "postgres"
    return "sqlite"


def status():
    url = database_url()
    configured = bool(url)
    info = {
        "storage": active_storage(),
        "postgresConfigured": configured,
    }
    if configured and _PG_FALLBACK_REASON:
        info["postgresFallbackReason"] = _PG_FALLBACK_REASON
    return info


def reset_state():
    global _PG_FALLBACK_REASON, _PG_RETRY_AFTER
    _PG_FALLBACK_REASON = None
    _PG_RETRY_AFTER = 0.0


def _pg_dsn(url):
    if "[YOUR-PASSWORD]" in url or "[PASSWORD]" in url:
        raise ValueError("DATABASE_URL ainda contém o placeholder [YOUR-PASSWORD].")
    try:
        parts = urlsplit(url)
    except ValueError as exc:
        raise ValueError("DATABASE_URL malformada; faça URL-encode de caracteres especiais na senha.") from exc
    if not parts.hostname:
        raise ValueError("DATABASE_URL sem host válido.")
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    if "sslmode" not in query and parts.hostname not in ("localhost", "127.0.0.1", "::1"):
        query["sslmode"] = "require"
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


def translate_sql_for_postgres(sql):
    text = sql.strip()
    if not text:
        return ""
    text = re.sub(r"\bINTEGER\s+PRIMARY\s+KEY\b", "SERIAL PRIMARY KEY", text, flags=re.IGNORECASE)
    if re.match(r"^INSERT\s+OR\s+IGNORE\s+INTO\b", text, flags=re.IGNORECASE):
        text = re.sub(r"^INSERT\s+OR\s+IGNORE\s+INTO\b", "INSERT INTO", text, flags=re.IGNORECASE)
        if not re.search(r"\bON\s+CONFLICT\b", text, flags=re.IGNORECASE):
            text = text.rstrip(";") + " ON CONFLICT DO NOTHING"
    # Replace ? parameter placeholders with %s (outside single-quoted literals).
    out = []
    in_quote = False
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == "'":
            out.append(ch)
            if in_quote and i + 1 < len(text) and text[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_quote = not in_quote
        elif ch == "?" and not in_quote:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


class Row:
    """Row adapter supporting both index (row[0]) and key (row['col']) access plus dict(row)."""
    def __init__(self, columns, values):
        self._columns = tuple(columns)
        self._values = tuple(values)
        self._map = dict(zip(self._columns, self._values))

    def __getitem__(self, key):
        if isinstance(key, int):
            return self._values[key]
        return self._map[key]

    def keys(self):
        return self._columns

    def __iter__(self):
        return iter(self._values)

    def __len__(self):
        return len(self._values)


class PgCursorWrapper:
    def __init__(self, cursor):
        self._cursor = cursor
        self._cols = [d[0] for d in (cursor.description or [])]

    def _wrap(self, row):
        if row is None:
            return None
        return Row(self._cols, row)

    def fetchone(self):
        return self._wrap(self._cursor.fetchone())

    def fetchall(self):
        return [self._wrap(r) for r in self._cursor.fetchall()]

    def __iter__(self):
        for r in self._cursor:
            yield self._wrap(r)


class PgConnectionWrapper:
    backend = "postgres"

    def __init__(self, conn):
        self._conn = conn

    def execute(self, sql, params=()):
        translated = translate_sql_for_postgres(sql)
        cur = self._conn.cursor()
        cur.execute(translated, tuple(params))
        return PgCursorWrapper(cur)

    def executescript(self, script):
        for statement in script.split(";"):
            stmt = statement.strip()
            if stmt:
                self.execute(stmt)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type is None:
            self._conn.commit()
        else:
            self._conn.rollback()
        self._conn.close()
        return False


class SqliteConnectionWrapper:
    backend = "sqlite"

    def __init__(self, conn):
        self._conn = conn

    def execute(self, sql, params=()):
        return self._conn.execute(sql, params)

    def executescript(self, script):
        return self._conn.executescript(script)

    def __enter__(self):
        self._conn.__enter__()
        return self

    def __exit__(self, exc_type, exc, tb):
        try:
            return self._conn.__exit__(exc_type, exc, tb)
        finally:
            self._conn.close()


def _connect_postgres(url):
    dsn = _pg_dsn(url)
    try:
        import psycopg
        # prepare_threshold=None is required for PgBouncer / Supabase Transaction Pooler (port 6543).
        conn = psycopg.connect(dsn, connect_timeout=5, prepare_threshold=None)
        return PgConnectionWrapper(conn)
    except ModuleNotFoundError:
        try:
            import psycopg2
        except ModuleNotFoundError as exc:
            raise ModuleNotFoundError(
                "Driver Postgres ausente (psycopg/psycopg2). Configure o Build Command no Render como: pip install -r requirements.txt && python3 build.py"
            ) from exc
        conn = psycopg2.connect(dsn, connect_timeout=5)
        return PgConnectionWrapper(conn)


def _record_pg_fallback(reason, permanent=False):
    global _PG_FALLBACK_REASON, _PG_RETRY_AFTER
    _PG_FALLBACK_REASON = reason
    _PG_RETRY_AFTER = float("inf") if permanent else (time.monotonic() + _PG_COOLDOWN_SECS)
    print(f"[db] Fallback para SQLite local: {reason}", file=sys.stderr, flush=True)


def record_init_failure(exc):
    _record_pg_fallback(f"init_failed: {_sanitize_error(exc)}", permanent=False)


def connect(data_dir):
    global _PG_FALLBACK_REASON, _PG_RETRY_AFTER
    url = database_url()
    if url:
        if not url.startswith("postgresql://"):
            if _PG_FALLBACK_REASON is None:
                _record_pg_fallback("invalid_url: DATABASE_URL deve começar com postgresql:// ou postgres://.", permanent=True)
        elif time.monotonic() >= _PG_RETRY_AFTER:
            try:
                wrapper = _connect_postgres(url)
                _PG_FALLBACK_REASON = None
                _PG_RETRY_AFTER = 0.0
                return wrapper
            except ModuleNotFoundError as exc:
                _record_pg_fallback(f"driver_missing: {_sanitize_error(exc)}", permanent=True)
            except ValueError as exc:
                _record_pg_fallback(f"invalid_url: {_sanitize_error(exc)}", permanent=True)
            except Exception as exc:
                _record_pg_fallback(f"connection_failed: {_sanitize_error(exc)}", permanent=False)
    path = Path(data_dir)
    path.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path / "entre-notas.sqlite3", timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    return SqliteConnectionWrapper(conn)


def ensure_column(db, table, column, definition):
    backend = getattr(db, "backend", "sqlite")
    if backend == "postgres":
        exists = db.execute(
            "SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?",
            (table, column),
        ).fetchone()
    else:
        cols = [row[1] for row in db.execute(f"PRAGMA table_info({table})").fetchall()]
        exists = column in cols
    if not exists:
        db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def is_integrity_error(exc):
    if isinstance(exc, sqlite3.IntegrityError):
        return True
    name = type(exc).__name__
    return name in ("IntegrityError", "UniqueViolation", "ForeignKeyViolation")
