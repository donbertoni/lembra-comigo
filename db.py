"""Database layer supporting PostgreSQL/Supabase via DATABASE_URL with SQLite fallback."""
import os
import re
import sqlite3
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode


def database_url():
    url = os.environ.get("DATABASE_URL", "").strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    return url


def is_postgres():
    return database_url().startswith("postgresql://")


def _pg_dsn(url):
    parts = urlsplit(url)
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


def connect(data_dir):
    url = database_url()
    if url.startswith("postgresql://"):
        dsn = _pg_dsn(url)
        try:
            import psycopg
            conn = psycopg.connect(dsn, connect_timeout=10)
            return PgConnectionWrapper(conn)
        except ModuleNotFoundError:
            import psycopg2
            conn = psycopg2.connect(dsn, connect_timeout=10)
            return PgConnectionWrapper(conn)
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
