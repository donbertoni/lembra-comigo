"""Lembra Comigo. PostgreSQL/Supabase (via DATABASE_URL) or SQLite persistence; optional in-memory relay to Hermes."""
import db as database_layer
import integrations
import workspace
import json
import os
import re
import secrets
import time
from collections import defaultdict, deque
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit, unquote, parse_qs

ROOT = Path(__file__).parent
DATA = Path(os.environ.get("DATA_DIR", str(ROOT / "data")))
TOKEN = re.compile(r"^[A-Za-z0-9_-]{32,64}$")
IMAGE_DATA_URL = re.compile(r"^data:image/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$")
AUDIO_DATA_URL = re.compile(r"^data:audio/(?:webm|ogg|mp4|mpeg|mp3|wav|aac|x-m4a)(?:;codecs=[A-Za-z0-9.,_-]+)?;base64,[A-Za-z0-9+/=]+$")
LIMIT = 524288
MEDIA_LIMIT = 1500000
MAX_PHOTO_CHARS = 600000
MAX_AUDIO_CHARS = 750000
RATE = defaultdict(deque)
RATE_LOCK = Lock()


def database():
    return database_layer.connect(DATA)


def _run_schema_init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS families (
      owner TEXT PRIMARY KEY, share TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '', code TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS contributions (
      id INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES families(owner),
      author TEXT NOT NULL, relation TEXT NOT NULL, song TEXT NOT NULL,
      artist TEXT NOT NULL, year TEXT NOT NULL, memory TEXT NOT NULL,
      url TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
      photo TEXT NOT NULL DEFAULT '', audio TEXT NOT NULL DEFAULT '',
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    """)
    database_layer.ensure_column(db, "families", "bio", "TEXT NOT NULL DEFAULT ''")
    database_layer.ensure_column(db, "families", "code", "TEXT NOT NULL DEFAULT ''")
    database_layer.ensure_column(db, "contributions", "title", "TEXT NOT NULL DEFAULT ''")
    database_layer.ensure_column(db, "contributions", "photo", "TEXT NOT NULL DEFAULT ''")
    database_layer.ensure_column(db, "contributions", "audio", "TEXT NOT NULL DEFAULT ''")
    db.execute("CREATE UNIQUE INDEX IF NOT EXISTS families_code_idx ON families(code) WHERE code <> ''")
    # Preserve existing demo invitations while updating the fictional profile.
    db.execute("UPDATE families SET name=? WHERE name=?", ("Dona Graciosa", "Dona Lúcia"))
    for row in db.execute("SELECT owner, name FROM families WHERE code='' OR code IS NULL").fetchall():
        code = workspace.assign_unique_code(db, row[1])
        db.execute("UPDATE families SET code=? WHERE owner=?", (code, row[0]))
    workspace.initialize(db)


def initialize():
    try:
        with database() as db:
            _run_schema_init(db)
    except Exception as exc:
        if database_layer.active_storage() == "postgres":
            database_layer.record_init_failure(exc)
            with database() as db:
                _run_schema_init(db)
        else:
            raise


def clean(value, maximum, required=False):
    if not isinstance(value, str):
        raise ValueError("Preencha os campos com texto.")
    value = value.strip()
    if len(value) > maximum or (required and not value):
        raise ValueError("Confira os campos obrigatórios e o tamanho dos textos.")
    return value


def contribution(body):
    if body.get('consent') not in (True, 'yes'):
        raise ValueError('Confirme a autorização para compartilhar esta história com quem organiza a família.')
    fields = {key: clean(body.get(key, ""), maximum, key in ("author", "memory"))
              for key, maximum in {"author": 80, "relation": 80, "title": 120, "song": 120, "artist": 120,
                                   "year": 4, "memory": 1800, "url": 600}.items()}
    if not fields["song"] and not fields["title"]:
        raise ValueError("Informe o nome de uma música ou um título para a lembrança.")
    if fields["year"] and not re.fullmatch(r"(?:18|19|20)\d{2}", fields["year"]):
        raise ValueError("Use um ano com quatro números, ou deixe em branco.")
    if fields["url"]:
        parsed = urlsplit(fields["url"])
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("O link da música deve começar com https:// e não conter credenciais.")
    photo = body.get("photo", "")
    if not isinstance(photo, str):
        raise ValueError("Formato de foto inválido.")
    photo = photo.strip()
    if photo:
        if len(photo) > MAX_PHOTO_CHARS or not IMAGE_DATA_URL.fullmatch(photo):
            raise ValueError("Use uma imagem JPG, PNG ou WebP de até 450 KB.")
    audio = body.get("audio", "")
    if not isinstance(audio, str):
        raise ValueError("Formato de áudio inválido.")
    audio = audio.strip()
    if audio:
        if len(audio) > MAX_AUDIO_CHARS or not AUDIO_DATA_URL.fullmatch(audio):
            raise ValueError("Use um áudio curto (até 550 KB) em formato WebM, OGG, MP3, M4A ou WAV.")
    fields["photo"] = photo
    fields["audio"] = audio
    return fields


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "dist"), **kwargs)

    def log_message(self, *_):
        # Capability links must not appear in access logs.
        pass

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src https://www.youtube-nocookie.com; media-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'")
        super().end_headers()

    def reply(self, status, data):
        encoded = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        parsed = urlsplit(self.path)
        path = parsed.path
        if path == "/api/health":
            return self.reply(200, {"ok": True, **database_layer.status()})
        if path == "/api/capabilities":
            return self.reply(200, {
                "recognition": integrations.configured(),
                "provider": "Hermes",
                "paidFallback": False,
                "storage": database_layer.active_storage(),
            })
        if path == "/api/youtube-info":
            url_param = parse_qs(parsed.query).get("url", [""])[0]
            try:
                return self.reply(200, workspace.fetch_youtube_info(url_param))
            except ValueError as exc:
                return self.reply(400, {"error": str(exc)})
        match = re.fullmatch(r"/api/(family|workspace)/([A-Za-z0-9_-]+)", path)
        if match:
            mode, token = match.groups()
            if not TOKEN.fullmatch(token):
                return self.reply(404, {"error": "Link não encontrado."})
            with database() as db:
                family = db.execute(f"SELECT * FROM families WHERE {'share' if mode == 'family' else 'owner'}=?", (token,)).fetchone()
                if not family:
                    return self.reply(404, {"error": "Este link não está disponível. Peça um novo à família."})
                if mode == "family":
                    return self.reply(200, {"name": family["name"]})
                rows = db.execute(
                    "SELECT id,author,relation,title,song,artist,year,memory,url,photo,audio,created FROM contributions WHERE owner=? ORDER BY id DESC",
                    (token,),
                ).fetchall()
                return self.reply(200, {
                    "name": family["name"],
                    "bio": family["bio"],
                    "code": family["code"],
                    "share": family["share"],
                    "contributions": [dict(row) for row in rows],
                    **workspace.read(db, token),
                })
        if path.startswith("/api/"):
            return self.reply(404, {"error": "Não encontrado."})
        if path == "/" or path.startswith("/familia/"):
            self.path = "/index.html"
        elif unquote(path) not in ("/index.html", "/styles.css", "/extensions.css", "/extensions.js", "/report-model.js", "/app.js", "/icon.svg", "/icon-192.png", "/icon-512.png", "/apple-touch-icon-v2.png", "/og-image-v2.png", "/logo-light.png", "/logo-dark.png", "/fonts/figtree.ttf", "/fonts/fraunces.ttf", "/fonts/figtree-OFL.txt", "/fonts/fraunces-OFL.txt", "/manifest.webmanifest"):
            return self.reply(404, {"error": "Não encontrado."})
        super().do_GET()

    def do_POST(self):
        origin = self.headers.get("Origin")
        if origin:
            origin_host = urlsplit(origin).netloc
            allowed = {self.headers.get("Host"), self.headers.get("X-Forwarded-Host")}
            if origin_host not in allowed:
                return self.reply(403, {"error": "Origem não permitida."})
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.reply(403, {"error": "Origem não permitida."})
        path = urlsplit(self.path).path
        audio_match = re.fullmatch(r'/api/workspace/([A-Za-z0-9_-]+)/identify', path)
        if audio_match:
            return self.identify_audio(audio_match[1])
        if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self.reply(415, {"error": "Envie apenas texto em JSON. Áudio não é aceito."})
        max_body = MEDIA_LIMIT if re.fullmatch(r"/api/family/[A-Za-z0-9_-]+/contributions", path) else LIMIT
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= max_body:
                return self.reply(413, {"error": "Conteúdo muito grande."})
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError("Conteúdo inválido.")
        except (ValueError, UnicodeError):
            return self.reply(400, {"error": "Conteúdo inválido."})
        # Per-client in-process limit; deliberately no cookies, tracking or IP persistence.
        key = self.client_address[0]
        now = time.monotonic()
        with RATE_LOCK:
            while RATE[key] and RATE[key][0] < now - 60:
                RATE[key].popleft()
            if len(RATE[key]) >= 60:
                return self.reply(429, {"error": "Muitos envios. Aguarde um minuto."})
            RATE[key].append(now)
        if path == "/api/login":
            try:
                code = workspace.normalize_code(body.get("code", ""))
            except ValueError as exc:
                return self.reply(400, {"error": str(exc)})
            with database() as db:
                family = db.execute("SELECT owner, name, bio, code FROM families WHERE code=?", (code,)).fetchone()
                if not family:
                    return self.reply(404, {"error": "Não encontramos um espaço com este código. Confira as letras e números."})
                return self.reply(200, {"owner": family["owner"], "name": family["name"], "bio": family["bio"], "code": family["code"]})
        if path == "/api/workspaces":
            owner, share = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
            try:
                name = clean(body.get("name", "Dona Graciosa") or "Dona Graciosa", 80, True)
                bio = clean(body.get("bio", ""), 300)
                requested_code = body.get("code", "")
                if requested_code is not None and not isinstance(requested_code, str):
                    raise ValueError("Código inválido.")
                with database() as db:
                    code = workspace.assign_unique_code(db, name, (requested_code or "").strip())
                    db.execute("INSERT INTO families(owner,share,name,bio,code) VALUES (?,?,?,?,?)", (owner, share, name, bio, code))
                    workspace.seed(db, owner)
            except ValueError as exc:
                return self.reply(400, {"error": str(exc)})
            return self.reply(201, {"owner": owner, "code": code, "name": name})
        match = re.fullmatch(r'/api/workspace/([A-Za-z0-9_-]+)/actions', path)
        if match:
            with database() as db:
                if not db.execute('SELECT 1 FROM families WHERE owner=?', (match[1],)).fetchone():
                    return self.reply(404, {"error": "Espaço não encontrado."})
                try:
                    workspace.mutate(db, match[1], body, clean)
                except Exception as exc:
                    if isinstance(exc, ValueError):
                        return self.reply(400, {"error": str(exc)})
                    if database_layer.is_integrity_error(exc):
                        return self.reply(400, {"error": "Este registro já foi salvo."})
                    raise
            return self.reply(200, {"ok": True})
        match = re.fullmatch(r"/api/family/([A-Za-z0-9_-]+)/contributions", path)
        if match and TOKEN.fullmatch(match[1]):
            try:
                fields = contribution(body)
            except ValueError as exc:
                return self.reply(400, {"error": str(exc)})
            with database() as db:
                family = db.execute("SELECT owner FROM families WHERE share=?", (match[1],)).fetchone()
                if not family:
                    return self.reply(404, {"error": "Link não encontrado."})
                count = db.execute("SELECT COUNT(*) FROM contributions WHERE owner=?", (family[0],)).fetchone()[0]
                if count >= 200:
                    return self.reply(409, {"error": "Esta demo atingiu o limite de contribuições."})
                db.execute(
                    "INSERT INTO contributions(owner,author,relation,title,song,artist,year,memory,url,photo,audio) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                    (family[0], fields["author"], fields["relation"], fields["title"], fields["song"], fields["artist"],
                     fields["year"], fields["memory"], fields["url"], fields["photo"], fields["audio"]),
                )
            return self.reply(201, {"ok": True})
        return self.reply(404, {"error": "Não encontrado."})

    def identify_audio(self, owner):
        # Fail closed BEFORE reading any raw audio when the agent is not approved.
        with database() as db:
            if not db.execute('SELECT 1 FROM families WHERE owner=?', (owner,)).fetchone():
                return self.reply(404, {'error': 'Espaço não encontrado.'})
        if not integrations.configured():
            return self.reply(503, {'error': 'Hermes ainda não conectado. Nenhum áudio foi processado.'})
        if self.headers.get('X-Audio-Consent') != 'yes':
            return self.reply(403, {'error': 'Consentimento específico necessário.'})
        content_type = self.headers.get('Content-Type', '')
        if content_type.split(';')[0] not in ('audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav'):
            return self.reply(415, {'error': 'Formato de áudio não suportado.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= integrations.MAX_AUDIO:
                return self.reply(413, {'error': 'Áudio muito grande. Grave até 15 segundos.'})
            # Per-workspace cooldown also applies behind a shared reverse proxy.
            with RATE_LOCK:
                key = 'audio:' + owner
                if RATE[key] and RATE[key][-1] > time.monotonic() - 10:
                    return self.reply(429, {'error': 'Aguarde alguns segundos antes de tentar outra vez.'})
                RATE[key] = deque([time.monotonic()])
            audio = self.rfile.read(length)
            try:
                candidates = integrations.identify(audio, content_type)
            finally:
                del audio  # No file, database, cache or retry queue ever receives audio.
            return self.reply(200, {'candidates': candidates, 'audio_deleted': True})
        except ValueError as exc:
            return self.reply(400, {'error': str(exc)})
        except Exception:
            return self.reply(502, {'error': 'Hermes indisponível. Nenhum resultado inventado; tente o caminho manual.'})


if __name__ == "__main__":
    initialize()
    server = ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "3000"))), Handler)
    print(f"Lembra Comigo na porta {server.server_port}", flush=True)
    server.serve_forever()
