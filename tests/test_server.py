import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


class AppTests(unittest.TestCase):
    def setUp(self):
        server.RATE.clear()

    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.old_data = server.DATA
        server.DATA = Path(cls.directory.name)
        server.initialize()
        cls.httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        cls.port = cls.httpd.server_port
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        server.DATA = cls.old_data
        cls.directory.cleanup()

    def request(self, path, body=None, headers=None, method=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.port)
        payload = json.dumps(body).encode() if body is not None else None
        actual_headers = {'Content-Type': 'application/json'} if payload else {}
        actual_headers.update(headers or {})
        conn.request(method or ('POST' if payload else 'GET'), path, payload, actual_headers)
        response = conn.getresponse()
        content = response.read()
        result = (response.status, json.loads(content), dict(response.headers))
        conn.close()
        return result

    def workspace(self):
        status, result, _ = self.request('/api/workspaces', {})
        self.assertEqual(status, 201)
        owner = result['owner']
        _, data, _ = self.request('/api/workspace/' + owner)
        return owner, data['share']

    def sample(self, **kwargs):
        return dict(author='Helena', relation='irmã', song='Peixe vivo', artist='', year='1972', memory='Tocava nos domingos com a família.', url='', consent=True, **kwargs)

    def test_cross_browser_contribution_persists_without_owner_token(self):
        owner, share = self.workspace()
        self.assertNotEqual(owner, share)
        status, _, _ = self.request('/api/family/' + share + '/contributions', self.sample())
        self.assertEqual(status, 201)
        status, data, _ = self.request('/api/workspace/' + owner)
        self.assertEqual(data['contributions'][0]['memory'], self.sample()['memory'])
        self.assertEqual(data['contributions'][0]['author'], 'Helena')
        with server.database() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM contributions WHERE owner=?', (owner,)).fetchone()[0], 1)

    def test_family_capability_does_not_expose_private_workspace(self):
        owner, share = self.workspace()
        _, data, _ = self.request('/api/family/' + share)
        self.assertEqual(set(data), {'name'})
        self.assertEqual(self.request('/api/workspace/' + share)[0], 404)
        self.assertEqual(self.request('/api/family/' + owner)[0], 404)
        another_owner, _ = self.workspace()
        _, other, _ = self.request('/api/workspace/' + another_owner)
        self.assertEqual(other['contributions'], [])

    def test_profile_rename_preserves_existing_invitation_and_contributions(self):
        owner, share = self.workspace()
        self.request('/api/family/' + share + '/contributions', self.sample())
        with server.database() as db:
            db.execute('UPDATE families SET name=? WHERE owner=?', ('Dona Lúcia', owner))
        server.initialize()
        _, family, _ = self.request('/api/family/' + share)
        self.assertEqual(family['name'], 'Dona Graciosa')
        _, workspace, _ = self.request('/api/workspace/' + owner)
        self.assertEqual(workspace['share'], share)
        self.assertEqual(len(workspace['contributions']), 1)

    def test_validation_rejects_unsafe_links_and_invalid_year(self):
        _, share = self.workspace()
        for changes in ({'url':'javascript:alert(1)'}, {'year':'xx'}, {'author':''}, {'memory':'x'*1801}, {'song':12}, {'url':'https://user:password@example.com'}):
            body = self.sample()
            body.update(changes)
            self.assertEqual(self.request('/api/family/' + share + '/contributions', body)[0], 400)

    def test_no_audio_endpoint_or_unbounded_payload(self):
        self.assertEqual(self.request('/api/audio', {}, {'Content-Type':'audio/webm'})[0], 415)
        self.assertEqual(self.request('/api/workspaces', {}, {'Content-Length':'600000'})[0], 413)
        self.assertEqual(self.request('/api/recordings', {})[0], 404)
        with server.database() as db:
            tables = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        self.assertEqual(set(tables), {'families', 'contributions', 'playlist', 'reports', 'playlist_initialized'})

    def test_cross_origin_posts_and_unknown_tokens_are_rejected(self):
        self.assertEqual(self.request('/api/workspaces', {}, {'Origin':'https://untrusted.example'})[0], 403)
        self.assertEqual(self.request('/api/workspaces', {}, {'Sec-Fetch-Site':'cross-site'})[0], 403)
        self.assertEqual(self.request('/api/family/' + 'a'*43)[0], 404)

    def test_sensitive_capability_responses_are_never_cached(self):
        owner, _ = self.workspace()
        _, _, headers = self.request('/api/workspace/' + owner)
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertEqual(headers['Referrer-Policy'], 'no-referrer')
        self.assertIn("object-src 'none'", headers['Content-Security-Policy'])

    def test_frontend_and_database_are_separate_and_traversal_denied(self):
        self.assertEqual(self.request('/data/entre-notas.sqlite3')[0], 404)
        self.assertEqual(self.request('/../server.py')[0], 404)
        self.assertEqual(self.request('/%2e%2e/server.py')[0], 404)


if __name__ == '__main__':
    unittest.main()
