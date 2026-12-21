import { boundedBody, RequestError, youtubeId } from './worker-validation.js';

export async function youtubeInfo(value) {
  const video = youtubeId(value);
  const url = `https://www.youtube.com/watch?v=${video}`;
  const oembed = new URL('https://www.youtube.com/oembed');
  oembed.search = new URLSearchParams({ url, format: 'json' });
  let title = '', artist = '';
  try {
    const response = await fetch(oembed, {
      headers: { Accept: 'application/json', 'User-Agent': 'LembraComigo/1.0' },
      signal: AbortSignal.timeout(6000), redirect: 'manual',
    });
    if (response.ok) {
      const data = JSON.parse(new TextDecoder().decode(await boundedBody(response, 32768)));
      title = String(data.title ?? '').trim().slice(0, 120);
      artist = String(data.author_name ?? '').trim().slice(0, 120);
    }
  } catch {
    // Manual entry remains available if YouTube does not return metadata.
  }
  return { video, title, artist, url };
}

export function hermesEndpoint(env) {
  if (!env.HERMES_AUDIO_URL || !env.HERMES_AUDIO_TOKEN || env.HERMES_NO_TRAINING_CONFIRMED !== 'true') return null;
  try {
    const url = new URL(env.HERMES_AUDIO_URL);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    return !url.username && !url.password && (url.protocol === 'https:' || (local && url.protocol === 'http:')) ? url : null;
  } catch {
    return null;
  }
}

export async function identifySinging(request, env, owner) {
  const endpoint = hermesEndpoint(env);
  if (!endpoint) throw new RequestError('Hermes ainda não conectado. Nenhum áudio foi processado.', 503);
  if (request.headers.get('X-Audio-Consent') !== 'yes') throw new RequestError('Consentimento específico necessário.', 403);
  const type = request.headers.get('Content-Type') || '';
  if (!['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav'].includes(type.split(';')[0])) {
    throw new RequestError('Formato de áudio não suportado.', 415);
  }
  const audio = await boundedBody(request, 2 * 1024 * 1024, 'Áudio muito grande. Grave até 15 segundos.');
  if (!(await env.AUDIO_LIMIT.limit({ key: owner })).success) {
    throw new RequestError('Aguarde alguns segundos antes de tentar outra vez.', 429);
  }
  let result;
  try {
    const response = await fetch(endpoint, {
      method: 'POST', body: audio, redirect: 'manual', signal: AbortSignal.timeout(25000),
      headers: {
        'Content-Type': type, Accept: 'application/json', Authorization: 'Bearer ' + env.HERMES_AUDIO_TOKEN,
        'X-Lembra-Purpose': 'song-identification', 'X-Audio-Retention': 'none',
      },
    });
    if (!response.ok) throw new Error();
    result = JSON.parse(new TextDecoder().decode(await boundedBody(response, 65536)));
  } catch {
    throw new RequestError('Hermes indisponível. Nenhum resultado inventado; tente o caminho manual.', 502);
  }
  if (result?.audio_deleted !== true || result.training_used !== false) {
    throw new RequestError('O agente não confirmou o descarte e o não uso para treinamento. Nenhum resultado foi aceito.');
  }
  const candidates = Object.hasOwn(result, 'candidates') ? result.candidates : [];
  if (!Array.isArray(candidates)) throw new RequestError('Resposta inválida do agente.');
  const limits = { title: 120, artist: 120, url: 600, evidence: 300 };
  return {
    candidates: candidates.slice(0, 5).filter(item => item?.title).map(item =>
      Object.fromEntries(Object.entries(limits).map(([key, max]) => [key, String(item[key] ?? '').slice(0, max)]))),
    audio_deleted: true,
  };
}
