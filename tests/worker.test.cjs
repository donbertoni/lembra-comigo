const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { after, before, test } = require('node:test');
const { Miniflare, Response, convertV4MiniflareOptions } = require('miniflare');

const root = resolve(__dirname, '..');
const config = JSON.parse(readFileSync(join(root, 'wrangler.jsonc'), 'utf8'));
const origin = 'http://localhost';
const relays = [];
const legacyFamily = { owner: 'o'.repeat(43), share: 's'.repeat(43), code: 'R7KQ-3M9X' };
const legacyContribution = `INSERT INTO contributions(id,owner,author,relation,song,artist,year,memory,url)
  VALUES (?,?,'Helena','Neta','Peixe vivo','','','Cantamos juntos.','')`;
let mf, db;

async function applyMigration(name) {
  const migration = readFileSync(join(root, 'migrations', name), 'utf8');
  await db.batch(migration.split(';').map(statement => statement.trim()).filter(Boolean).map(statement => db.prepare(statement)));
}

before(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{
      name: config.name,
      modules: [config.main, 'worker-validation.js', 'worker-integrations.js'].map(path =>
        ({ type: 'ESModule', path: join(root, path), contents: readFileSync(join(root, path), 'utf8') })),
      modulesRoot: root,
      compatibilityDate: config.compatibility_date,
      assets: { ...config.assets, directory: join(root, config.assets.directory), routerConfig: { has_user_worker: true } },
      d1Databases: { DB: config.d1_databases[0].database_id },
      ratelimits: Object.fromEntries(config.ratelimits.map(({ name, ...limit }) => [name, limit])),
      bindings: {
        HERMES_AUDIO_URL: 'https://hermes.example/identify',
        HERMES_AUDIO_TOKEN: 'test-token',
        HERMES_NO_TRAINING_CONFIRMED: 'true',
      },
      outboundService: async request => {
        if (new URL(request.url).hostname === 'www.youtube.com') {
          return Response.json({ title: 'Título verificado', author_name: 'Artista' });
        }
        const bytes = Array.from(new Uint8Array(await request.arrayBuffer()));
        relays.push({ url: request.url, bytes, headers: Object.fromEntries(request.headers) });
        if (bytes[0] === 1) return Response.redirect('https://other.example/');
        return Response.json({ audio_deleted: true, training_used: bytes[0] === 2,
          candidates: [{ title: 'Pista', artist: 'Artista', url: '', evidence: 'Trecho' }] });
      },
    }],
  }));
  db = await mf.getD1Database('DB');
  await applyMigration('0001_workspace.sql');
  await db.batch([
    db.prepare("INSERT INTO families(owner,share,name,bio,code) VALUES (?,?,'Família existente','Avó querida',?)")
      .bind(legacyFamily.owner, legacyFamily.share, legacyFamily.code),
    db.prepare(legacyContribution).bind(17, legacyFamily.owner),
    db.prepare(legacyContribution).bind(42, legacyFamily.owner),
    db.prepare('DELETE FROM contributions WHERE id=42'),
    db.prepare("INSERT INTO playlist(id,owner,title,artist,video,context) VALUES ('legacy-song',?,'Peixe vivo','','abcdefghijk','')")
      .bind(legacyFamily.owner),
    db.prepare("INSERT INTO reports(id,owner,content) VALUES ('legacy-report',?,?)")
      .bind(legacyFamily.owner, JSON.stringify({ id: 'legacy-report' })),
  ]);
  await applyMigration('0002_short_family_codes.sql');
});

after(async () => { await mf?.dispose(); });

function request(path, options) {
  return mf.dispatchFetch(origin + path, options);
}

async function json(path, status, body, headers) {
  const response = await request(path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const raw = await response.text();
  assert.match(response.headers.get('Content-Type') || '', /application\/json/, raw);
  const data = JSON.parse(raw);
  assert.equal(response.status, status, JSON.stringify(data));
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  return data;
}

async function create(body = {}) {
  return json('/api/workspaces', 201, body);
}

test('health, static assets, invitation routing and absolute social metadata', async () => {
  assert.deepEqual(await json('/api/health', 200), { ok: true, storage: 'd1' });
  const { owner } = await create();
  const { share } = await json('/api/workspace/' + owner, 200);
  for (const path of ['/', '/familia/' + share]) {
    const response = await request(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    assert.match(response.headers.get('Content-Security-Policy'), /object-src 'none'/);
    const html = await response.text();
    assert.match(html, /property="og:image" content="http:\/\/localhost\/og-image-v2\.png"/);
    assert.match(html, /\/manifest\.webmanifest/);
  }
  for (const path of ['/manifest.webmanifest?v=2', '/fonts/fraunces.ttf', '/icon-512.png', '/og-image-v2.png']) {
    assert.equal((await request(path)).status, 200);
  }
  assert.equal((await request('/server.py')).status, 404);
});

test('family code and direct access resolve the same editable private workspace', async () => {
  const { owner, name, code } = await create({ code: 'AAAAAAAA' });
  const codePattern = /^[A-HJ-KM-NP-Z2-9]{3}-[A-HJ-KM-NP-Z2-9]{3}$/;
  assert.match(code, codePattern);
  assert.notEqual(code, 'AAAA-AAAA');
  assert.equal(name, 'Dona Graciosa');
  const workspace = '/api/workspace/' + owner;
  const { share } = await json(workspace, 200);
  assert.equal((await json('/api/login', 200, { code: code.toLowerCase().replace('-', '  ') })).owner, owner);
  assert.deepEqual(await json('/api/family/' + share, 200), { name });
  await json('/api/workspace/' + share, 404);
  await json('/api/family/' + owner, 404);
  await json('/api/login', 400, { code: 'GRACIOSA-2026' });
  await json('/api/login', 400, { code: 'A0BI-L1OZ' });
  await json(workspace + '/actions', 200, { action: 'profile-update', name: 'Vó Graciosa', bio: 'Gosta de cantar.', code: 'AAAAAAAA' });
  assert.equal((await json(workspace, 200)).code, code);
  await json(workspace + '/actions', 200, { action: 'profile-update', name: 'Vó Graciosa', bio: 'Gosta de cantar.', rotateCode: 'yes' });
  const { code: newCode } = await json(workspace, 200);
  assert.match(newCode, codePattern);
  assert.notEqual(newCode, code);
  await json('/api/login', 404, { code });
  assert.deepEqual(await json('/api/login', 200, { code: newCode.replace('-', '') }), {
    owner, name: 'Vó Graciosa', bio: 'Gosta de cantar.', code: newCode,
  });
  assert.deepEqual(await json('/api/family/' + share, 200), { name: 'Vó Graciosa' });
  await json('/api/login', 400, { code: '' });
  await json('/api/login', 429, { code: newCode });
});

test('D1 upgrade preserves legacy login, links and workspace data', async () => {
  const { owner, share, code } = legacyFamily;
  const name = 'Família existente';
  for (const entered of [code, ' r7kq 3m9x ']) {
    assert.deepEqual(await json('/api/login', 200, { code: entered }, { 'CF-Connecting-IP': '192.0.2.8' }), {
      owner, name, bio: 'Avó querida', code,
    });
  }
  assert.deepEqual(await json('/api/family/' + share, 200), { name });
  const workspace = await json('/api/workspace/' + owner, 200);
  assert.equal(workspace.share, share);
  assert.deepEqual(workspace.contributions.map(item => [item.id, item.memory]), [[17, 'Cantamos juntos.']]);
  assert.deepEqual(workspace.playlist.map(song => song.id), ['legacy-song']);
  assert.deepEqual(workspace.reports, [{ id: 'legacy-report' }]);
  const inserted = await db.prepare(legacyContribution).bind(null, owner).run();
  assert.ok(inserted.meta.last_row_id > 42);
});

test('playlist preserves the four favorite versions first; edits are isolated', async () => {
  const { owner } = await create();
  const workspace = '/api/workspace/' + owner;
  const { playlist } = await json(workspace, 200);
  assert.deepEqual(playlist.map(song => song.video), ['StV1lcgQbNw', 'cMqKXKsnp5I', 'GXENyrFouEI', 'A485V75OLLA', 'zIy3EwyBBI0', 'ceBdGz3eTFg']);
  const video = 'abcdefghijk';
  const url = 'https://youtu.be/' + video;
  const lookup = await json('/api/youtube-info?url=' + encodeURIComponent(url), 200);
  assert.deepEqual(lookup, { video, title: 'Título verificado', artist: 'Artista', url: 'https://www.youtube.com/watch?v=' + video });
  const action = { action: 'song-add', title: lookup.title, artist: lookup.artist, url };
  await json(workspace + '/actions', 200, action);
  await json(workspace + '/actions', 200, action);
  await json(workspace + '/actions', 400, { ...action, url: 'https://example.com/watch?v=' + video });
  const added = (await json(workspace, 200)).playlist;
  assert.equal(added.length, 7);
  assert.equal(added[6].video, video);
  const other = await create();
  assert.equal((await json('/api/workspace/' + other.owner, 200)).playlist.length, 6);
  await json(workspace + '/actions', 200, { action: 'song-delete', id: added[6].id });
  assert.deepEqual((await json(workspace, 200)).playlist, playlist);
});

test('LGPD-gated text, photo and short audio are private; revocation and deletion work', async () => {
  const { owner } = await create();
  const workspace = '/api/workspace/' + owner;
  const { share } = await json(workspace, 200);
  const path = '/api/family/' + share + '/contributions';
  const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';
  const audio = 'data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibQ==';
  const body = { author: 'Helena', title: 'Almoço', memory: 'Cantamos com a família.', photo, audio };
  await json(path, 400, body);
  await json(path, 400, { ...body, consent: true, photo: 'data:image/svg+xml;base64,PHN2Zy8+' });
  await json(path, 400, { ...body, consent: true, audio: 'data:audio/webm;base64,A' });
  await json(path, 403, { ...body, consent: true }, { Origin: 'https://other.example' });
  await json(path, 201, { ...body, consent: 'yes' }, { Origin: origin });
  const [saved] = (await json(workspace, 200)).contributions;
  assert.equal(saved.memory, body.memory);
  for (const [kind, data] of Object.entries({ photo, audio })) {
    const response = await request(saved[kind]);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), data.split(';base64,')[0].slice(5));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(data.split(',')[1], 'base64'));
    await json(saved[kind].replace(owner, share), 404);
  }
  const range = await request(saved.audio, { headers: { Range: 'bytes=1-3' } });
  assert.equal(range.status, 206);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), Buffer.from(audio.split(',')[1], 'base64').subarray(1, 4));
  await json(workspace + '/actions', 200, { action: 'invite-rotate' });
  await json(path, 404, { ...body, consent: true });
  await json(workspace + '/actions', 200, { action: 'workspace-delete' });
  await json(workspace, 404);
  await json(saved.photo, 404);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM playlist WHERE owner=?').bind(owner).first()).count, 0);
});

test('visit report saves only explicitly authorized observations; never visit audio or transcripts', async () => {
  const { owner } = await create();
  const workspace = '/api/workspace/' + owner;
  const report = { id: 'visit-test', date: '2026-01-01', seconds: 10, recorded: true,
    audio: 'audio not retained', transcript: 'not retained', events: [{ at: 4, signal: 'Preferiu uma pausa', text: 'Pausa para conversar' }] };
  await json(workspace + '/actions', 400, { action: 'report-save', report });
  await json(workspace + '/actions', 200, { action: 'report-save', consent: true, report });
  const [saved] = (await json(workspace, 200)).reports;
  assert.equal(saved.recorded, true);
  assert.equal(saved.pause, true);
  assert.equal(saved.transcript, '');
  assert.equal(saved.audio, undefined);
  assert.deepEqual(saved.events, [{ ...report.events[0], song: '' }]);
  await json(workspace + '/actions', 200, { action: 'report-delete', id: report.id });
  assert.deepEqual((await json(workspace, 200)).reports, []);
});

test('deleting the newest memory never reassigns its ID or media link', async () => {
  const { owner } = await create();
  const workspace = '/api/workspace/' + owner;
  const { share } = await json(workspace, 200);
  const path = '/api/family/' + share + '/contributions';
  const body = { author: 'Helena', title: 'Almoço', memory: 'Cantamos.', consent: true, photo: 'data:image/png;base64,AAAA' };
  await json(path, 201, body);
  const [deleted] = (await json(workspace, 200)).contributions;
  await json(workspace + '/actions', 200, { action: 'contribution-delete', id: deleted.id });
  await json(path, 201, { ...body, title: 'Outro encontro' });
  const [newest] = (await json(workspace, 200)).contributions;
  assert.ok(newest.id > deleted.id);
  await json(deleted.photo, 404);
  await json(workspace + '/actions', 200, { action: 'contribution-delete', id: deleted.id });
  assert.deepEqual((await json(workspace, 200)).contributions.map(row => row.id), [newest.id]);
});

test('Hermes relays only opted-in clips, never follows redirects or accepts training', async () => {
  assert.deepEqual(await json('/api/capabilities', 200), { recognition: true, provider: 'Hermes', paidFallback: false, storage: 'd1' });
  const { owner } = await create();
  const path = '/api/workspace/' + owner + '/identify';
  function clip(path, bytes, consent = 'yes') {
    return request(path, { method: 'POST',
      headers: { 'Content-Type': 'audio/webm;codecs=opus', 'X-Audio-Consent': consent }, body: Uint8Array.from(bytes) });
  }
  assert.equal((await clip(path, [0, 1], 'no')).status, 403);
  assert.equal(relays.length, 0);
  const success = await clip(path, [0, 1]);
  assert.equal(success.status, 200);
  assert.equal((await success.json()).candidates[0].title, 'Pista');
  assert.deepEqual(relays[0].bytes, [0, 1]);
  assert.equal(relays[0].headers.authorization, 'Bearer test-token');
  assert.equal(relays[0].headers['x-audio-retention'], 'none');
  const redirect = await create();
  assert.equal((await clip('/api/workspace/' + redirect.owner + '/identify', [1])).status, 502);
  const training = await create();
  assert.equal((await clip('/api/workspace/' + training.owner + '/identify', [2])).status, 400);
  assert.equal(relays.length, 3);
  assert.ok(relays.every(relay => relay.url === 'https://hermes.example/identify'));
});
