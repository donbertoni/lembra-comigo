import { ascii, boundedBody, clean, contribution, normalizeCode, RequestError, visitReport, youtubeId } from './worker-validation.js';
import { hermesEndpoint, identifySinging, youtubeInfo } from './worker-integrations.js';

const tokenPattern = '[A-Za-z0-9_-]{32,64}';
const workspacePath = new RegExp(`^/api/workspace/(${tokenPattern})(?:/(actions|identify|contributions/\\d+/(?:photo|audio)))?$`);
const familyPath = new RegExp(`^/api/family/(${tokenPattern})(/contributions)?$`);
const codeInUse = 'Este código já está em uso por outra família. Escolha outro.';
const privacy = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src https://www.youtube-nocookie.com; media-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'",
};
const json = (value, status = 200) => Response.json(value, { status, headers: privacy });
const sql = (db, query, ...params) => db.prepare(query).bind(...params);
const tokens = size => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(size))))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const objField = (body, key, fallback = '') => Object.hasOwn(body, key) ? body[key] : fallback;
const constraint = (error, field) => String(error.message).includes('UNIQUE constraint failed: ' + field);

async function createWorkspace(db, body) {
  const name = clean(body.name == null || body.name === '' ? 'Dona Graciosa' : body.name, 80, true);
  const bio = clean(objField(body, 'bio'), 300);
  const requested = body.code ?? '';
  if (typeof requested !== 'string') throw new RequestError('Código inválido.');
  const fixedCode = requested.trim() ? normalizeCode(requested) : '';
  const words = ascii(name).toUpperCase().match(/[A-Z0-9]+/g) || [];
  const first = words.find(word => !['DONA', 'SEU', 'SR', 'SRA', 'DR', 'DRA', 'DE', 'DA', 'DO'].includes(word));
  const prefix = first?.length >= 3 ? first.slice(0, 10) : 'FAMILIA';
  const owner = tokens(32);
  const share = tokens(32);
  for (let attempt = 0; attempt < 21; attempt++) {
    const code = fixedCode || (attempt < 20
      ? `${prefix}-${1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000}`
      : `FAM-${Array.from(crypto.getRandomValues(new Uint8Array(3)), n => n.toString(16).padStart(2, '0')).join('').toUpperCase()}`);
    try {
      await db.batch([
        sql(db, 'INSERT INTO families(owner,share,name,bio,code) VALUES (?,?,?,?,?)', owner, share, name, bio, code),
        sql(db, `INSERT INTO playlist(id,owner,title,artist,video,context)
                 SELECT printf('%02d-', position) || ?, ?, title, artist, video, context FROM demo_playlist`, tokens(9), owner),
      ]);
      return json({ owner, code, name }, 201);
    } catch (error) {
      if (!constraint(error, 'families.code')) throw error;
      if (fixedCode || attempt === 20) throw new RequestError(codeInUse);
    }
  }
}

async function getWorkspace(db, owner) {
  const [families, timeline, playlist, reports] = await db.batch([
    sql(db, 'SELECT name,bio,code,share FROM families WHERE owner=?', owner),
    sql(db, `SELECT id,author,relation,title,song,artist,year,memory,url,
              photo != '' AS photo, audio != '' AS audio, created
              FROM contributions WHERE owner=? ORDER BY id DESC`, owner),
    sql(db, 'SELECT id,title,artist,video,context FROM playlist WHERE owner=? ORDER BY created,id', owner),
    sql(db, 'SELECT content FROM reports WHERE owner=? ORDER BY created DESC,id DESC', owner),
  ]);
  const family = families.results[0];
  if (!family) throw new RequestError('Este link não está disponível. Peça um novo à família.', 404);
  const contributions = timeline.results.map(row => ({
    ...row,
    photo: row.photo ? `/api/workspace/${owner}/contributions/${row.id}/photo` : '',
    audio: row.audio ? `/api/workspace/${owner}/contributions/${row.id}/audio` : '',
  }));
  return json({ ...family, contributions, playlist: playlist.results, reports: reports.results.map(row => JSON.parse(row.content)) });
}

async function getMedia(db, request, owner, id, kind) {
  const row = await sql(db, `SELECT ${kind} AS data FROM contributions WHERE owner=? AND id=?`, owner, id).first();
  if (!row?.data) throw new RequestError('Mídia não encontrada.', 404);
  const marker = row.data.indexOf(';base64,');
  let bytes;
  try {
    bytes = Uint8Array.fromBase64(row.data.slice(marker + 8));
  } catch {
    throw new RequestError('Mídia inválida.');
  }
  const headers = new Headers({ ...privacy, 'Content-Type': row.data.slice(5, marker), 'Accept-Ranges': 'bytes' });
  const range = request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(bytes.length - 1, Number(range[2])) : bytes.length - 1;
    if (start > end) {
      headers.set('Content-Range', `bytes */${bytes.length}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
    return new Response(bytes.subarray(start, end + 1), { status: 206, headers });
  }
  return new Response(bytes, { headers });
}

async function addContribution(db, share, body) {
  const fields = contribution(body);
  const mediaFields = [fields.photo, fields.audio];
  try {
    for (const data of mediaFields) if (data) Uint8Array.fromBase64(data.slice(data.indexOf(';base64,') + 8));
  } catch {
    throw new RequestError('Formato de foto ou áudio inválido.');
  }
  const result = await sql(db, `INSERT INTO contributions(owner,author,relation,title,song,artist,year,memory,url,photo,audio)
    SELECT owner,?,?,?,?,?,?,?,?,?,? FROM families WHERE share=?
      AND (SELECT COUNT(*) FROM contributions WHERE contributions.owner=families.owner)<200`,
    fields.author, fields.relation, fields.title, fields.song, fields.artist, fields.year, fields.memory,
    fields.url, ...mediaFields, share).run();
  if (!result.meta.changes) {
    if (!(await sql(db, 'SELECT 1 FROM families WHERE share=?', share).first())) throw new RequestError('Link não encontrado.', 404);
    throw new RequestError('Esta demo atingiu o limite de contribuições.', 409);
  }
  return json({ ok: true }, 201);
}

async function mutate(db, owner, body) {
  const field = key => objField(body, key);
  switch (body.action) {
    case 'song-add': {
      const title = clean(field('title'), 120, true);
      const artist = clean(field('artist'), 120);
      const video = youtubeId(field('url'));
      const context = clean(field('context'), 1800);
      const result = await sql(db, `INSERT INTO playlist(id,owner,title,artist,video,context)
        SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM playlist WHERE owner=?)<100
        ON CONFLICT(owner, video) DO NOTHING`, 'new-' + tokens(12), owner, title, artist, video, context, owner).run();
      if (!result.meta.changes && (await sql(db, 'SELECT COUNT(*) AS count FROM playlist WHERE owner=?', owner).first()).count >= 100) {
        throw new RequestError('A playlist atingiu o limite de 100 músicas.');
      }
      break;
    }
    case 'song-delete':
      await sql(db, 'DELETE FROM playlist WHERE owner=? AND id=?', owner, clean(field('id'), 80, true)).run();
      break;
    case 'profile-update': {
      const name = clean(field('name'), 80, true);
      const bio = clean(field('bio'), 300);
      try {
        if (typeof body.code === 'string' && body.code.trim()) {
          await sql(db, 'UPDATE families SET name=?,bio=?,code=? WHERE owner=?', name, bio, normalizeCode(body.code), owner).run();
        } else {
          await sql(db, 'UPDATE families SET name=?,bio=? WHERE owner=?', name, bio, owner).run();
        }
      } catch (error) {
        if (!constraint(error, 'families.code')) throw error;
        throw new RequestError(codeInUse);
      }
      break;
    }
    case 'report-save': {
      if (body.consent !== true) throw new RequestError('Autorize guardar as observações neste espaço privado.');
      const value = visitReport(body.report);
      try {
        const result = await sql(db, `INSERT INTO reports(id,owner,content)
          SELECT ?,?,? WHERE (SELECT COUNT(*) FROM reports WHERE owner=?)<100`,
          value.id, owner, JSON.stringify(value), owner).run();
        if (!result.meta.changes) throw new RequestError('Limite de 100 relatos. Exclua um relato antes de salvar outro.');
      } catch (error) {
        if (!constraint(error, 'reports.id')) throw error;
        throw new RequestError('Este registro já foi salvo.');
      }
      break;
    }
    case 'report-delete':
      await sql(db, 'DELETE FROM reports WHERE owner=? AND id=?', owner, clean(field('id'), 80, true)).run();
      break;
    case 'invite-rotate':
      await sql(db, 'UPDATE families SET share=? WHERE owner=?', tokens(32), owner).run();
      break;
    case 'contribution-delete':
      if (typeof body.id === 'string' || typeof body.id === 'number') {
        await sql(db, 'DELETE FROM contributions WHERE owner=? AND id=?', owner, body.id).run();
      }
      break;
    case 'workspace-delete':
      await sql(db, 'DELETE FROM families WHERE owner=?', owner).run();
      break;
    default:
      throw new RequestError('Ação desconhecida.');
  }
  return json({ ok: true });
}

async function api(request, env, url) {
  const db = env.DB;
  const path = url.pathname;
  const workspace = path.match(workspacePath);
  const family = path.match(familyPath);
  if (request.method === 'GET') {
    if (path === '/api/health') {
      await sql(db, 'SELECT owner FROM families LIMIT 1').first();
      return json({ ok: true, storage: 'd1' });
    }
    if (path === '/api/capabilities') {
      return json({ recognition: !!hermesEndpoint(env), provider: 'Hermes', paidFallback: false, storage: 'd1' });
    }
    if (path === '/api/youtube-info') return json(await youtubeInfo(url.searchParams.get('url') || ''));
    if (workspace && !workspace[2]) return getWorkspace(db, workspace[1]);
    if (workspace && workspace[2]?.startsWith('contributions/')) {
      const [, id, kind] = workspace[2].split('/');
      return getMedia(db, request, workspace[1], id, kind);
    }
    if (family && !family[2]) {
      const row = await sql(db, 'SELECT name FROM families WHERE share=?', family[1]).first();
      if (!row) throw new RequestError('Este link não está disponível. Peça um novo à família.', 404);
      return json(row);
    }
  }
  if (request.method === 'POST') {
    const origin = request.headers.get('Origin');
    if ((origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
      throw new RequestError('Origem não permitida.', 403);
    }
    if (workspace?.[2] === 'identify') {
      await requireOwner(db, workspace[1]);
      return json(await identifySinging(request, env, workspace[1]));
    }
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
      throw new RequestError('Envie apenas texto em JSON. Áudio não é aceito.', 415);
    }
    const key = request.headers.get('CF-Connecting-IP') || 'local';
    if (!(await env.POST_LIMIT.limit({ key })).success) throw new RequestError('Muitos envios. Aguarde um minuto.', 429);
    const bytes = await boundedBody(request, family?.[2] ? 1500000 : 524288);
    let body;
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    } catch {
      throw new RequestError('Conteúdo inválido.');
    }
    if (path === '/api/login') {
      const code = normalizeCode(objField(body, 'code'));
      const row = await sql(db, 'SELECT owner,name,bio,code FROM families WHERE code=?', code).first();
      if (!row) throw new RequestError('Não encontramos um espaço com este código. Confira as letras e números.', 404);
      return json(row);
    }
    if (path === '/api/workspaces') return createWorkspace(db, body);
    if (workspace?.[2] === 'actions') {
      await requireOwner(db, workspace[1]);
      return mutate(db, workspace[1], body);
    }
    if (family?.[2]) return addContribution(db, family[1], body);
  }
  throw new RequestError('Não encontrado.', 404);
}

async function requireOwner(db, owner) {
  if (!(await sql(db, 'SELECT 1 FROM families WHERE owner=?', owner).first())) {
    throw new RequestError('Espaço não encontrado.', 404);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(request, env, url);
      if ((url.pathname === '/' || url.pathname.startsWith('/familia/')) && ['GET', 'HEAD'].includes(request.method)) {
        const html = new URL('/', url);
        const headers = new Headers(request.headers);
        headers.delete('If-None-Match');
        headers.delete('If-Modified-Since');
        const asset = await env.ASSETS.fetch(new Request(html, { method: request.method, headers }));
        const response = new Response(asset.body, asset);
        for (const [key, value] of Object.entries(privacy)) response.headers.set(key, value);
        if (request.method === 'HEAD' || !response.ok) return response;
        return new HTMLRewriter().on('meta[property="og:image"], meta[name="twitter:image"]', {
          element: element => element.setAttribute('content', new URL('/og-image-v2.png', url).href),
        }).transform(response);
      }
      return await env.ASSETS.fetch(request);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      return json({ error: 'Serviço temporariamente indisponível.' }, 503);
    }
  },
};
