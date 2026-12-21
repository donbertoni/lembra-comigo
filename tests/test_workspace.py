import json
import os
from unittest.mock import patch, MagicMock
import test_server
import integrations


class WorkspaceTests(test_server.AppTests):
    def test_legacy_workspace_gets_examples_once_and_respects_deletion(self):
        import sqlite3
        import workspace
        with sqlite3.connect(':memory:') as db:
            db.execute('CREATE TABLE families(owner TEXT PRIMARY KEY)')
            db.execute("INSERT INTO families VALUES ('existing-family')")
            workspace.initialize(db)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM playlist').fetchone()[0], 6)
            db.execute('DELETE FROM playlist')
            workspace.initialize(db)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM playlist').fetchone()[0], 0)

    def test_contribution_requires_explicit_authorization(self):
        _, share = self.workspace()
        body = self.sample()
        del body['consent']
        self.assertEqual(self.request('/api/family/'+share+'/contributions',body)[0], 400)

    def action(self, owner, action, **fields):
        return self.request('/api/workspace/'+owner+'/actions', {'action': action, **fields})

    def test_playlist_is_isolated_and_validates_youtube(self):
        owner, share = self.workspace()
        other, _ = self.workspace()
        self.assertEqual(self.action(owner, 'song-add', title='Canção', url='https://evil.example/watch?v=abcdefghijk')[0], 400)
        self.assertEqual(self.action(owner, 'song-add', title='Canção', artist='Família', url='https://youtu.be/abcdefghijk')[0], 200)
        owner_playlist = self.request('/api/workspace/'+owner)[1]['playlist']
        self.assertEqual(len(owner_playlist), 7)
        self.assertEqual([s['title'] for s in owner_playlist[:4]], [
            'La Verginella',
            'Quel Massolin de Fiori',
            'Merica, Merica',
            'Pombinha Branca (Vola Colomba)',
        ])
        self.assertEqual(len(self.request('/api/workspace/'+other)[1]['playlist']), 6)
        self.assertEqual(self.action(share, 'song-add', title='Canção', url='https://youtu.be/abcdefghijk')[0], 404)
        self.assertEqual(self.action(owner, 'song-add', title='Music Link', url='https://music.youtube.com/watch?v=1234567890a')[0], 200)

    def test_reports_require_consent_and_isolate_access(self):
        owner, share = self.workspace()
        other, _ = self.workspace()
        report={'id':'report-test', 'date':'2026-12-15T20:00:00Z','seconds':20,
                'events':[{'at':3,'text':'Falou do quintal','song':'Peixe vivo'}],
                'songs':['Peixe vivo'],'transcript':'must not persist'}
        self.assertEqual(self.action(owner,'report-save',report=report)[0],400)
        self.assertEqual(self.action(owner,'report-save',report=report,consent=True)[0],200)
        self.assertEqual(self.action(share,'report-delete',id=report['id'])[0],404)
        self.assertEqual(self.action(other,'report-delete',id=report['id'])[0],200)
        data=self.request('/api/workspace/'+owner)[1]['reports']
        self.assertEqual(len(data),1)
        self.assertEqual(data[0]['transcript'],'')
        self.assertEqual(data[0]['events'][0]['text'],'Falou do quintal')
        self.assertEqual(set(self.request('/api/family/'+share)[1]),{'name'})
        self.assertEqual(self.action(owner,'report-delete',id=report['id'])[0],200)
        self.assertEqual(self.request('/api/workspace/'+owner)[1]['reports'],[])

    def test_revocation_and_erasure(self):
        owner, share=self.workspace()
        self.request('/api/family/'+share+'/contributions',self.sample())
        self.assertEqual(self.action(owner,'invite-rotate')[0],200)
        self.assertEqual(self.request('/api/family/'+share)[0],404)
        self.assertEqual(self.request('/api/workspace/'+owner)[1]['contributions'][0]['author'],'Helena')
        self.assertEqual(self.action(owner,'workspace-delete')[0],200)
        self.assertEqual(self.request('/api/workspace/'+owner)[0],404)
        import server
        with server.database() as db:
            for table in ('playlist','reports','contributions'):
                self.assertEqual(db.execute(f'SELECT COUNT(*) FROM {table} WHERE owner=?',(owner,)).fetchone()[0],0)

    def test_audio_boundary_is_disabled_and_no_bytes_are_stored(self):
        owner,_=self.workspace()
        with patch.dict(os.environ,{},clear=True):
            self.assertFalse(self.request('/api/capabilities')[1]['recognition'])
            self.assertEqual(self.request('/api/workspace/'+owner+'/identify',{}, {'Content-Type':'audio/webm'})[0],503)
        import server
        self.assertEqual(sorted(p.name for p in server.DATA.iterdir()),['entre-notas.sqlite3'])

    def test_hermes_contract_requires_no_retention_and_no_training(self):
        env={'HERMES_AUDIO_URL':'https://hermes.example/identify', 'HERMES_AUDIO_TOKEN':'test-only-not-a-secret', 'HERMES_NO_TRAINING_CONFIRMED':'true'}
        with patch.dict(os.environ,env,clear=True),patch('urllib.request.build_opener') as build:
            response=MagicMock()
            build.return_value.open.return_value.__enter__.return_value=response
            response.read.return_value=json.dumps({'audio_deleted':False,'training_used':False,'candidates':[]}).encode()
            with self.assertRaises(ValueError):integrations.identify(b'fake-audio','audio/webm')
            response.read.return_value=json.dumps({'audio_deleted':True,'training_used':False,'candidates':[{'title':'Peixe vivo','artist':'Tradicional','url':'https://youtu.be/abcdefghijk'}]}).encode()
            self.assertEqual(integrations.identify(b'fake-audio','audio/webm')[0]['title'],'Peixe vivo')
            request=build.return_value.open.call_args.args[0]
            self.assertEqual(request.data,b'fake-audio')

    def test_passwordless_code_login_and_profile_update(self):
        status, created, _ = self.request('/api/workspaces', {'name': 'Dona Graciosa', 'bio': 'Avó querida', 'code': 'AAAAAAAA'})
        self.assertEqual(status, 201)
        code = created['code']
        self.assertRegex(code, r'^[A-HJ-KM-NP-Z2-9]{3}-[A-HJ-KM-NP-Z2-9]{3}$')
        self.assertNotEqual(code, 'AAAA-AAAA')
        owner = created['owner']
        status, login, _ = self.request('/api/login', {'code': code.lower().replace('-', ' ')})
        self.assertEqual(status, 200)
        self.assertEqual(login['owner'], owner)
        self.assertEqual(login['name'], 'Dona Graciosa')
        self.assertEqual(self.request('/api/login', {'code': 'GRACIOSA-2026'})[0], 400)
        self.assertEqual(self.action(owner, 'profile-update', name='Vó Graciosa', bio='Ama música italiana', rotateCode='yes')[0], 200)
        ws = self.request('/api/workspace/' + owner)[1]
        self.assertEqual(ws['name'], 'Vó Graciosa')
        self.assertEqual(ws['bio'], 'Ama música italiana')
        self.assertRegex(ws['code'], r'^[A-HJ-KM-NP-Z2-9]{3}-[A-HJ-KM-NP-Z2-9]{3}$')
        self.assertNotEqual(ws['code'], code)
        self.assertEqual(self.request('/api/login', {'code': code})[0], 404)
        self.assertEqual(self.request('/api/login', {'code': ws['code'].replace('-', '')})[0], 200)

    def test_legacy_code_is_replaced_without_changing_direct_access(self):
        import server
        owner, share = self.workspace()
        with server.database() as db:
            db.execute('UPDATE families SET code=? WHERE owner=?', ('GRACIOSA-2026', owner))
        server.initialize()
        status, workspace_data, _ = self.request('/api/workspace/' + owner)
        self.assertEqual(status, 200)
        self.assertEqual(workspace_data['share'], share)
        self.assertEqual(self.request('/api/login', {'code': workspace_data['code']})[1]['owner'], owner)

    def test_existing_eight_character_code_survives_initialize_and_login(self):
        import server
        owner, share = self.workspace()
        code = 'R7KQ-3M9X'
        with server.database() as db:
            db.execute('UPDATE families SET code=? WHERE owner=?', (code, owner))
        server.initialize()
        for entered in (code, ' r7kq 3m9x '):
            status, login, _ = self.request('/api/login', {'code': entered})
            self.assertEqual(status, 200)
            self.assertEqual(login['owner'], owner)
            self.assertEqual(login['code'], code)
        status, data, _ = self.request('/api/workspace/' + owner)
        self.assertEqual(status, 200)
        self.assertEqual(data['share'], share)
        self.assertEqual(data['code'], code)

    def test_multimedia_contribution_persists_photo_and_audio_with_validation(self):
        owner, share = self.workspace()
        tiny_jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA=='
        tiny_audio = 'data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibQ=='
        body = self.sample()
        body.update(title='Almoço de domingo', song='', photo=tiny_jpg, audio=tiny_audio)
        self.assertEqual(self.request('/api/family/' + share + '/contributions', body)[0], 201)
        saved = self.request('/api/workspace/' + owner)[1]['contributions'][0]
        self.assertEqual(saved['title'], 'Almoço de domingo')
        self.assertEqual(saved['photo'], tiny_jpg)
        self.assertEqual(saved['audio'], tiny_audio)
        # Reject SVG XSS or bad media data URLs.
        bad_svg = self.sample(photo='data:image/svg+xml;base64,PHN2Zy8+')
        self.assertEqual(self.request('/api/family/' + share + '/contributions', bad_svg)[0], 400)
        bad_audio = self.sample(audio='javascript:alert(1)')
        self.assertEqual(self.request('/api/family/' + share + '/contributions', bad_audio)[0], 400)

    def test_postgres_sql_translation_helpers(self):
        import db as database_layer
        self.assertIn('SERIAL PRIMARY KEY', database_layer.translate_sql_for_postgres('CREATE TABLE x (id INTEGER PRIMARY KEY)'))
        self.assertEqual(
            database_layer.translate_sql_for_postgres("INSERT OR IGNORE INTO playlist(id,owner) VALUES (?,?)"),
            "INSERT INTO playlist(id,owner) VALUES (%s,%s) ON CONFLICT DO NOTHING",
        )
        self.assertIn('sslmode=require', database_layer._pg_dsn('postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres'))
        self.assertNotIn('sslmode=require', database_layer._pg_dsn('postgresql://u:p@localhost:5432/postgres'))
        with self.assertRaises(ValueError):
            database_layer._pg_dsn('postgresql://postgres:[YOUR-PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres')

    def test_postgres_pooler_options_and_safe_fallback_on_failure(self):
        import tempfile
        import types
        import db as database_layer

        captured = {}
        fake_conn = MagicMock()

        def fake_connect(dsn, **kwargs):
            captured['dsn'] = dsn
            captured['kwargs'] = kwargs
            return fake_conn

        fake_psycopg = types.SimpleNamespace(connect=fake_connect)
        try:
            with patch.dict(os.environ, {'DATABASE_URL': '"postgres://postgres.proj:sec@aws-0-sa-east-1.pooler.supabase.com:6543/postgres"'}):
                database_layer.reset_state()
                with patch.dict('sys.modules', {'psycopg': fake_psycopg}):
                    with tempfile.TemporaryDirectory() as td:
                        conn = database_layer.connect(td)
                        self.assertEqual(conn.backend, 'postgres')
                        self.assertEqual(captured['kwargs'].get('prepare_threshold'), None)
                        self.assertIn('sslmode=require', captured['dsn'])
                        self.assertEqual(database_layer.status(), {'storage': 'postgres', 'postgresConfigured': True})

            with patch.dict(os.environ, {'DATABASE_URL': 'postgresql://postgres:[YOUR-PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres'}):
                database_layer.reset_state()
                with tempfile.TemporaryDirectory() as td:
                    with database_layer.connect(td) as conn:
                        self.assertEqual(conn.backend, 'sqlite')
                    st = database_layer.status()
                    self.assertEqual(st['storage'], 'sqlite')
                    self.assertTrue(st['postgresConfigured'])
                    self.assertIn('invalid_url:', st['postgresFallbackReason'])

            with patch.dict(os.environ, {'DATABASE_URL': 'postgresql://postgres:supersecret123@aws-0-sa-east-1.pooler.supabase.com:6543/postgres'}):
                database_layer.reset_state()
                with patch.object(database_layer, '_connect_postgres', side_effect=RuntimeError('could not connect to postgresql://postgres:supersecret123@host:6543/postgres')):
                    with tempfile.TemporaryDirectory() as td:
                        with database_layer.connect(td) as conn:
                            self.assertEqual(conn.backend, 'sqlite')
                        st = database_layer.status()
                        self.assertEqual(st['storage'], 'sqlite')
                        self.assertIn('connection_failed:', st['postgresFallbackReason'])
                        self.assertNotIn('supersecret123', st['postgresFallbackReason'])
        finally:
            database_layer.reset_state()
