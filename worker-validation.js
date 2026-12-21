export class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function clean(value, maximum, required = false) {
  if (typeof value !== 'string') throw new RequestError('Preencha os campos com texto.');
  value = value.trim();
  if (value.length > maximum || (required && !value)) {
    throw new RequestError('Confira os campos obrigatórios e o tamanho dos textos.');
  }
  return value;
}

const codeAlphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const codeLength = 6;
const codeCharacters = new RegExp(`^(?:[${codeAlphabet}]{${codeLength}}|[${codeAlphabet}]{8})$`);
const formatCode = value => value.slice(0, value.length / 2) + '-' + value.slice(value.length / 2);

export function generateCode() {
  const ceiling = 256 - (256 % codeAlphabet.length);
  let code = '';
  while (code.length < codeLength) {
    for (const byte of crypto.getRandomValues(new Uint8Array(codeLength))) {
      if (byte < ceiling) code += codeAlphabet[byte % codeAlphabet.length];
      if (code.length === codeLength) break;
    }
  }
  return formatCode(code);
}

export function normalizeCode(value) {
  if (typeof value !== 'string') throw new RequestError('Informe o código da família com letras e números.');
  const compact = value.replace(/[\s-]/g, '');
  const uppercase = compact.toUpperCase();
  if (!/^[A-Za-z2-9]+$/.test(compact) || !codeCharacters.test(uppercase)) {
    throw new RequestError('Use os 6 ou 8 caracteres do código da família (ex.: K4M-9P2).');
  }
  return formatCode(uppercase);
}

function httpsUrl(value) {
  if (!/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function youtubeId(value) {
  if (typeof value !== 'string') throw new RequestError('Informe um link do YouTube.');
  value = value.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  const url = httpsUrl(value);
  if (!url) throw new RequestError('Use um link https do YouTube.');
  const hosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'www.youtube-nocookie.com'];
  let video = '';
  if (url.hostname === 'youtu.be') {
    video = url.pathname.split('/').filter(Boolean)[0] || '';
  } else if (hosts.includes(url.hostname)) {
    if (url.pathname === '/watch') video = url.searchParams.get('v') || '';
    else video = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] || '';
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(video)) {
    throw new RequestError('Não encontramos o vídeo. Cole o link completo do YouTube.');
  }
  return video;
}

export function contribution(body) {
  if (body.consent !== true && body.consent !== 'yes') {
    throw new RequestError('Confirme a autorização para compartilhar esta história com quem organiza a família.');
  }
  const limits = { author: 80, relation: 80, title: 120, song: 120, artist: 120, year: 4, memory: 1800, url: 600 };
  const fields = Object.fromEntries(Object.entries(limits).map(([key, limit]) =>
    [key, clean(Object.hasOwn(body, key) ? body[key] : '', limit, key === 'author' || key === 'memory')]));
  if (!fields.song && !fields.title) throw new RequestError('Informe o nome de uma música ou um título para a lembrança.');
  if (fields.year && !/^(18|19|20)\d{2}$/.test(fields.year)) {
    throw new RequestError('Use um ano com quatro números, ou deixe em branco.');
  }
  if (fields.url && !httpsUrl(fields.url)) {
    throw new RequestError('O link da música deve começar com https:// e não conter credenciais.');
  }
  fields.photo = media(body, 'photo', 'foto', 600000,
    /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/,
    'Use uma imagem JPG, PNG ou WebP de até 450 KB.');
  fields.audio = media(body, 'audio', 'áudio', 750000,
    /^data:audio\/(?:webm|ogg|mp4|mpeg|mp3|wav|aac|x-m4a)(?:;codecs=[A-Za-z0-9.,_-]+)?;base64,[A-Za-z0-9+/=]+$/,
    'Use um áudio curto (até 550 KB) em formato WebM, OGG, MP3, M4A ou WAV.');
  return fields;
}

function media(body, key, label, limit, pattern, error) {
  const value = Object.hasOwn(body, key) ? body[key] : '';
  if (typeof value !== 'string') throw new RequestError(`Formato de ${label} inválido.`);
  const data = value.trim();
  if (data && (data.length > limit || !pattern.test(data))) throw new RequestError(error);
  return data;
}

export function visitReport(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError('Relato inválido.');
  const read = (obj, key) => Object.hasOwn(obj, key) ? obj[key] : '';
  const number = (n, maximum) => {
    if (!Number.isInteger(n) || n < 0 || n > maximum) throw new RequestError('Tempo inválido no relato.');
    return n;
  };
  const events = Object.hasOwn(value, 'events') ? value.events : [];
  if (!Array.isArray(events) || events.length > 200) throw new RequestError('Limite de 200 registros por relato.');
  const songs = Object.hasOwn(value, 'songs') ? value.songs : [];
  if (!Array.isArray(songs) || songs.length > 100) throw new RequestError('Lista de músicas inválida.');
  const observations = events.map(event => {
    if (!event || typeof event !== 'object' || Array.isArray(event)) throw new RequestError('Observação inválida.');
    return {
      at: number(event.at, 86400),
      signal: clean(read(event, 'signal'), 80), text: clean(read(event, 'text'), 1200), song: clean(read(event, 'song'), 120),
    };
  });
  return {
    id: clean(read(value, 'id'), 80, true), date: clean(read(value, 'date'), 40, true),
    seconds: number(value.seconds, 86400), recorded: value.recorded === true, example: false,
    transcript: '', insights: [], events: observations, songs: songs.map(song => clean(song, 120, true)),
    pause: observations.some(event => event.signal === 'Preferiu uma pausa'),
  };
}

export async function boundedBody(message, limit, error = 'Conteúdo muito grande.') {
  const declared = Number(message.headers.get('Content-Length'));
  if (declared > limit || !message.body) throw new RequestError(error, 413);
  const reader = message.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new RequestError(error, 413);
    }
    chunks.push(value);
  }
  if (!size) throw new RequestError(error, 413);
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
