"""Optional, explicit Hermes audio boundary. No paid provider or fallback.

The operator implements the contract in docs/hermes.md. Audio is only relayed
in memory after per-recording consent; this module has no file storage.
"""
import json
import os
import urllib.request
from urllib.parse import urlsplit

MAX_AUDIO = 2 * 1024 * 1024


def configured():
    url = urlsplit(os.environ.get('HERMES_AUDIO_URL', ''))
    transport = url.scheme == 'https' or (url.scheme == 'http' and url.hostname in ('127.0.0.1', 'localhost', '::1'))
    return bool(transport and url.hostname and not url.username and not url.password
                and os.environ.get('HERMES_AUDIO_TOKEN')
                and os.environ.get('HERMES_NO_TRAINING_CONFIRMED') == 'true')


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None  # Never forward audio or authorization to another host.


def identify(audio, content_type):
    if not configured():
        raise ValueError('O agente Hermes ainda não está conectado. Use o título ou um trecho lembrado.')
    request = urllib.request.Request(
        os.environ['HERMES_AUDIO_URL'], data=audio, method='POST', headers={
            'Content-Type': content_type, 'Accept': 'application/json',
            'Authorization': 'Bearer ' + os.environ['HERMES_AUDIO_TOKEN'],
            'X-Lembra-Purpose': 'song-identification', 'X-Audio-Retention': 'none',
        })
    with urllib.request.build_opener(NoRedirect).open(request, timeout=25) as response:
        result = json.loads(response.read(65537))
    if result.get('audio_deleted') is not True or result.get('training_used') is not False:
        raise ValueError('O agente não confirmou o descarte e o não uso para treinamento. Nenhum resultado foi aceito.')
    items = result.get('candidates', [])
    if not isinstance(items, list):
        raise ValueError('Resposta inválida do agente.')
    return [{key: str(item.get(key, ''))[:limit] for key, limit in
             {'title': 120, 'artist': 120, 'url': 600, 'evidence': 300}.items()}
            for item in items[:5] if isinstance(item, dict) and item.get('title')]
