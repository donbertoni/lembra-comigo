"""Small, independently extensible persistence layer; all queries scoped to owner."""
import json
import re
import secrets
from urllib.parse import urlsplit, parse_qs

DEFAULT_SONGS = [
    {'title': 'Asa Branca', 'artist': 'Luiz Gonzaga', 'video': 'zIy3EwyBBI0', 'context': 'Exemplo de repertório brasileiro. Pergunte à família se faz parte da história.'},
    {'title': 'Trem das Onze', 'artist': 'Adoniran Barbosa', 'video': 'ceBdGz3eTFg', 'context': 'Exemplo de repertório, não uma preferência atribuída a Dona Graciosa.'},
]


def initialize(db):
    db.executescript('''
    CREATE TABLE IF NOT EXISTS playlist (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES families(owner),
      title TEXT NOT NULL, artist TEXT NOT NULL, video TEXT NOT NULL,
      context TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(owner, video));
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES families(owner),
      content TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS playlist_owner ON playlist(owner);
    CREATE INDEX IF NOT EXISTS reports_owner ON reports(owner);
    CREATE TABLE IF NOT EXISTS playlist_initialized (
      owner TEXT PRIMARY KEY REFERENCES families(owner));
    ''')
    for row in db.execute('SELECT owner FROM families WHERE owner NOT IN (SELECT owner FROM playlist_initialized)').fetchall():
        seed(db, row[0])


def seed(db, owner):
    for song in DEFAULT_SONGS:
        db.execute('INSERT INTO playlist(id,owner,title,artist,video,context) VALUES (?,?,?,?,?,?)',
                   (secrets.token_urlsafe(12), owner, *song.values()))
    db.execute('INSERT INTO playlist_initialized(owner) VALUES (?)', (owner,))


def read(db, owner):
    return {'playlist': [dict(row) for row in db.execute('SELECT id,title,artist,video,context FROM playlist WHERE owner=? ORDER BY created,id', (owner,))],
            'reports': [json.loads(row[0]) for row in db.execute('SELECT content FROM reports WHERE owner=? ORDER BY created DESC,rowid DESC', (owner,))]}


def youtube_id(value):
    if not isinstance(value, str):
        raise ValueError('Informe um link do YouTube.')
    if re.fullmatch(r'[a-zA-Z0-9_-]{11}', value):
        return value
    url = urlsplit(value)
    if url.scheme != 'https' or url.username or url.password:
        raise ValueError('Use um link https do YouTube.')
    host = url.hostname
    if host == 'youtu.be':
        video = url.path.strip('/')
    elif host in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'):
        video = (parse_qs(url.query).get('v', [''])[0] if url.path == '/watch'
                 else url.path.split('/')[-1] if url.path.startswith(('/embed/', '/shorts/')) else '')
    else:
        video = ''
    if not re.fullmatch(r'[a-zA-Z0-9_-]{11}', video):
        raise ValueError('Não encontramos o vídeo. Cole o link completo do YouTube.')
    return video


def report(value, clean):
    if not isinstance(value, dict):
        raise ValueError('Relato inválido.')
    events = value.get('events', [])
    if not isinstance(events, list) or len(events) > 200:
        raise ValueError('Limite de 200 registros por relato.')
    def number(v, maximum):
        if type(v) is not int or not 0 <= v <= maximum:
            raise ValueError('Tempo inválido no relato.')
        return v
    result = {'id': clean(value.get('id', ''), 80, True),
              'date': clean(value.get('date', ''), 40, True),
              'seconds': number(value.get('seconds'), 86400),
              'recorded': value.get('recorded') is True, 'example': False,
              'transcript': '', 'insights': [], 'events': [], 'songs': []}
    for event in events:
        if not isinstance(event, dict):
            raise ValueError('Observação inválida.')
        result['events'].append({'at': number(event.get('at'), 86400),
            **{key: clean(event.get(key, ''), limit) for key, limit in
               {'signal': 80, 'text': 1200, 'song': 120}.items()}})
    songs = value.get('songs', [])
    if not isinstance(songs, list) or len(songs) > 100:
        raise ValueError('Lista de músicas inválida.')
    result['songs'] = [clean(song, 120, True) for song in songs]
    result['pause'] = any(e['signal'] == 'Preferiu uma pausa' for e in result['events'])
    return result


def mutate(db, owner, body, clean):
    action = body.get('action')
    if action == 'song-add':
        if db.execute('SELECT COUNT(*) FROM playlist WHERE owner=?', (owner,)).fetchone()[0] >= 100:
            raise ValueError('A playlist atingiu o limite de 100 músicas.')
        song = (secrets.token_urlsafe(12), owner, clean(body.get('title', ''), 120, True),
                clean(body.get('artist', ''), 120), youtube_id(body.get('url', '')),
                clean(body.get('context', ''), 1800))
        db.execute('INSERT OR IGNORE INTO playlist(id,owner,title,artist,video,context) VALUES (?,?,?,?,?,?)', song)
    elif action == 'song-delete':
        db.execute('DELETE FROM playlist WHERE owner=? AND id=?', (owner, clean(body.get('id', ''), 80, True)))
    elif action == 'report-save':
        if body.get('consent') is not True:
            raise ValueError('Autorize guardar as observações neste espaço privado.')
        value = report(body.get('report'), clean)
        if db.execute('SELECT COUNT(*) FROM reports WHERE owner=?', (owner,)).fetchone()[0] >= 100:
            raise ValueError('Limite de 100 relatos. Exclua um relato antes de salvar outro.')
        # A foreign report id cannot overwrite another family's report.
        db.execute('INSERT INTO reports(id,owner,content) VALUES (?,?,?)',
                   (value['id'], owner, json.dumps(value, ensure_ascii=False)))
    elif action == 'report-delete':
        db.execute('DELETE FROM reports WHERE owner=? AND id=?', (owner, clean(body.get('id', ''), 80, True)))
    elif action == 'invite-rotate':
        db.execute('UPDATE families SET share=? WHERE owner=?', (secrets.token_urlsafe(32), owner))
    elif action == 'contribution-delete':
        db.execute('DELETE FROM contributions WHERE owner=? AND id=?', (owner, body.get('id')))
    elif action == 'workspace-delete':
        for table in ('playlist', 'reports', 'contributions', 'playlist_initialized'):
            db.execute(f'DELETE FROM {table} WHERE owner=?', (owner,))
        db.execute('DELETE FROM families WHERE owner=?', (owner,))
    else:
        raise ValueError('Ação desconhecida.')
