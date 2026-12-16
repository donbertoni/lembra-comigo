'use strict';

// Features depend only on api(), state and the existing accessible app shell.
// Providers do not run in the browser and have no access to the family timeline.
state.name = 'Dona Graciosa';
state.bio = '';
state.code = '';
state.storage = 'sqlite';
state.playlist = [];
state.recognition = false;
state.youtube = null;
state.textComfort = storageGet('lembra-text-comfort', false);
if (state.textComfort) document.documentElement?.classList?.add('text-comfort');
navItems.splice(1, 0, ['musicas', 'music', 'Nossas músicas']);

const isYoutubeUrl = (url = '') => /^https:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(String(url).trim());

// Multimedia draft state for the contribution form (photo + short audio, kept strictly in memory until submit).
let draftPhoto = '', draftAudio = '';
let memoRecorder = null, memoStream = null, memoChunks = [], memoTimer = null;

function stopMemoRecording() {
  clearTimeout(memoTimer); memoTimer = null;
  if (memoRecorder && memoRecorder.state !== 'inactive') { try { memoRecorder.stop(); } catch {} }
  memoRecorder = null;
  memoStream?.getTracks().forEach(t => t.stop());
  memoStream = null;
  memoChunks = [];
}

function resetMediaDraft() {
  stopMemoRecording();
  draftPhoto = '';
  draftAudio = '';
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem não suportado.'));
      img.onload = () => {
        const maxSide = 960;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        let quality = 0.8;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 560000 && quality > 0.35) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 590000) return reject(new Error('A imagem ficou grande demais. Tente outra foto.'));
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível preparar o áudio.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

function updateMediaPreview() {
  const photoWrap = $('#contrib-photo-wrap');
  const photoImg = $('#contrib-photo-preview');
  if (photoWrap && photoImg) {
    if (draftPhoto) { photoImg.src = draftPhoto; photoWrap.hidden = false; }
    else { photoImg.removeAttribute('src'); photoWrap.hidden = true; }
  }
  const audioWrap = $('#contrib-audio-wrap');
  const audioEl = $('#contrib-audio-preview');
  if (audioWrap && audioEl) {
    if (draftAudio) { audioEl.src = draftAudio; audioWrap.hidden = false; }
    else { audioEl.removeAttribute('src'); audioWrap.hidden = true; }
  }
}

contributionForm = () => {
  resetMediaDraft();
  return `<form id="family-form"><div class="form-grid">
    <label>Seu nome <span>*</span><input name="author" required maxlength="80" autocomplete="given-name" placeholder="Como a família chama você?"></label>
    <label>Seu vínculo<input name="relation" maxlength="80" placeholder="Ex.: filha, neta, genro, cuidador"></label>
    <label class="span-2">Título da lembrança<input name="title" maxlength="120" placeholder="Ex.: Almoço de domingo na casa da vó"></label>
    <label>Música que lembra esse momento<input name="song" maxlength="120" placeholder="Ex.: La Verginella"></label>
    <label>Ano aproximado<input name="year" inputmode="numeric" pattern="(18|19|20)[0-9]{2}" maxlength="4" placeholder="Ex.: 1972"></label>
    <label class="span-2">Artista ou versão<input name="artist" maxlength="120" placeholder="Se souber, conte aqui"></label>
    <label class="span-2">Que memória vem com esse momento? <span>*</span><textarea name="memory" required maxlength="1800" rows="4" placeholder="Onde era? Quem estava junto? Conte um detalhe carinhoso para puxar conversa."></textarea></label>
    <label class="span-2">Link do YouTube ou referência musical<input name="url" type="url" maxlength="600" placeholder="https://www.youtube.com/watch?v=…"><small>Opcional. Se for link do YouTube, quem organiza pode colocar na playlist com um toque.</small></label>
    <div class="span-2 media-uploader">
      <div class="media-uploader-title">Foto da lembrança (opcional)</div>
      <div class="media-controls">
        <label class="button secondary file-btn">${icon('plus')} Escolher foto<input type="file" id="contrib-photo-input" accept="image/*"></label>
        <small class="muted">Ajustada automaticamente para carregar rápido.</small>
      </div>
      <div class="media-preview" id="contrib-photo-wrap" hidden>
        <img id="contrib-photo-preview" alt="Pré-visualização da foto escolhida">
        <button type="button" class="text-button danger" data-action="clear-photo">Remover foto</button>
      </div>
    </div>
    <div class="span-2 media-uploader">
      <div class="media-uploader-title">Áudio curto ou recado de voz (opcional)</div>
      <div class="media-controls">
        <button type="button" class="button secondary" data-action="memo-rec-start">${icon('mic')} Gravar recado (até 25s)</button>
        <button type="button" class="button primary" data-action="memo-rec-stop" hidden>Parar gravação</button>
        <label class="button secondary file-btn">${icon('plus')} Enviar áudio<input type="file" id="contrib-audio-input" accept="audio/*"></label>
      </div>
      <small id="memo-rec-status" class="muted">Grave uma lembrança falada ou um recado carinhoso da família.</small>
      <div class="media-preview" id="contrib-audio-wrap" hidden>
        <audio id="contrib-audio-preview" controls></audio>
        <button type="button" class="text-button danger" data-action="clear-audio">Remover áudio</button>
      </div>
    </div>
  </div>
  <label class="consent"><input type="checkbox" name="consent" value="yes" required><span>Autorizo compartilhar este texto, foto e/ou áudio com quem organiza esta família (LGPD). Confirmo que tenho autorização da pessoa e do responsável legal quando aplicável, e que nada será enviado para treinamento de IA.</span></label>
  <p class="small muted">* Campos obrigatórios (preencha um título ou uma música). As memórias aparecem na linha do tempo da família.</p>
  <p class="form-error" id="family-error" role="alert"></p>
  <button class="button primary full" type="submit">${icon('heart')} Enviar minha memória</button></form>`;
};

const coreShell = shell;
shell = (content) => {
  const displayName = state.name || 'Dona Graciosa';
  const initial = displayName.trim().slice(0, 1).toUpperCase() || 'G';
  const profileSub = state.bio ? esc(state.bio) : (state.code ? `Código: ${esc(state.code)}` : 'Espaço da família');
  const topbarRight = state.code
    ? `<div class="topbar-controls"><button class="topbar-pill" data-action="toggle-text" aria-pressed="${state.textComfort}">${state.textComfort ? 'A Letra padrão' : 'A+ Letra maior'}</button><button class="topbar-pill accent" data-action="open-login">${icon('people')} Entrar com código</button></div>`
    : `<div class="topbar-controls"><button class="topbar-pill" data-action="toggle-text" aria-pressed="${state.textComfort}">${state.textComfort ? 'A Letra padrão' : 'A+ Letra maior'}</button><span class="demo-label">Demo · dados fictícios</span></div>`;
  return coreShell(content)
    .replace(
      /<div class="profile">[\s\S]*?<\/div><\/aside>/,
      `<button class="profile-btn" data-action="open-profile" aria-label="Editar perfil de ${esc(displayName)}"><div class="avatar">${esc(initial)}</div><div><strong>${esc(displayName)}</strong><small>${profileSub}</small></div></button></aside>`
    )
    .replace('<span class="demo-label">Demo · dados fictícios</span>', topbarRight);
};

const coreHome = home;
home = () => {
  const accessStrip = state.code ? `<section class="family-access-strip">
    <div><p class="eyebrow">ACESSO FÁCIL SEM SENHA</p><strong>Espaço de ${esc(state.name || 'Dona Graciosa')}</strong> <span class="family-code-badge" title="Código da família">${esc(state.code)}</span></div>
    <div class="access-strip-actions">
      <button class="button secondary" data-action="copy-code">${icon('copy')} Copiar código</button>
      <button class="button secondary" data-action="open-profile">Editar perfil</button>
      <button class="text-button" data-action="open-login">Trocar espaço</button>
    </div>
  </section>` : '';
  return accessStrip + coreHome().replace(
    '<div class="song-grid">',
    '<div class="playlist-shortcut"><div><h2>A trilha sonora dessa história</h2><p>Músicas favoritas escolhidas pela família, incluindo La Verginella, no player oficial do YouTube.</p></div><a href="#musicas" class="button primary">Abrir nossa playlist ' + icon('arrow') + '</a></div><div class="song-grid">'
  );
};

const photoTag = (src, author) => '<' + `img class="memory-photo" src="${esc(src)}" alt="Foto enviada por ${esc(author)}" loading="lazy">`;

const allMemories = () => [
  ...seeds,
  ...state.contributions.map(c => ({
    ...c,
    title: c.title || c.song || 'Lembrança da família',
    label: 'Da família',
    color: 'lilac',
    songId: c.song ? songs.find(s => s.name.toLowerCase() === c.song.toLowerCase())?.id : undefined,
  })),
].sort((a, b) => (a.year || '9999').localeCompare(b.year || '9999'));

timeline = () => {
  const all = allMemories();
  const list = all.filter(m => {
    if (state.filter === 'Todas') return true;
    if (state.filter === 'Da família') return !String(m.id).startsWith('seed');
    if (state.filter === 'Com foto') return !!m.photo;
    if (state.filter === 'Com áudio') return !!m.audio;
    return m.label === state.filter;
  });
  const filterButtons = ['Todas', 'Com foto', 'Com áudio', 'Infância', 'Família', 'Celebrações', 'Da família'];
  return `${sectionTitle('A HISTÓRIA CONTINUA', `Linha do tempo de ${esc(state.name || 'Dona Graciosa')}.`, 'Textos, fotos e áudios curtos da família para puxar conversa com calma.', `<button class="button primary" data-action="contribute">${icon('plus')} Adicionar memória</button>`)}
    <div class="info-strip">${icon('heart')}<p>Envie histórias, fotos e pequenos recados de voz antes da visita. Durante o encontro, siga o assunto que trouxer conforto.</p></div>
    <div class="filters" role="group" aria-label="Filtrar memórias">${filterButtons.map(f => `<button class="filter ${state.filter === f ? 'selected' : ''}" data-action="filter" data-id="${f}" aria-pressed="${state.filter === f}">${f}</button>`).join('')}</div>
    <div class="timeline">${list.length ? list.map(m => `<article class="memory">
      <div class="year">${esc(m.year || 'Sem data')}<span></span></div>
      <div class="memory-card">
        <div class="memory-top"><span class="memory-category ${m.color}">${esc(m.label)}</span><small>${String(m.id).startsWith('seed') ? 'Exemplo inicial' : `Enviada por ${esc(m.author)}${m.relation ? ' (' + esc(m.relation) + ')' : ''}`}</small></div>
        <h2>${esc(m.title)}</h2>
        <p>${esc(m.memory)}</p>
        ${(m.photo || m.audio) ? `<div class="memory-media">
          ${m.photo ? photoTag(m.photo, m.author) : ''}
          ${m.audio ? `<div class="memory-audio"><small>Áudio enviado por ${esc(m.author)}</small><audio controls preload="none" src="${esc(m.audio)}"></audio></div>` : ''}
        </div>` : ''}
        <div class="memory-bottom">
          <span>${m.song ? `${icon('music')} ${esc(m.song)}${m.artist ? ' · ' + esc(m.artist) : ''}` : `${icon('heart')} Lembrança da família`}</span>
          <div class="access-strip-actions">
            ${isYoutubeUrl(m.url) ? `<button class="text-button" data-action="contrib-to-playlist" data-id="${esc(String(m.id))}">${icon('plus')} Colocar na playlist</button>` : ''}
            <button class="text-button" data-action="visit-memory" data-id="${esc(String(m.id))}">Levar para a visita ${icon('arrow')}</button>
          </div>
        </div>
        <details><summary>Um caminho para o visitante</summary><div class="playbook"><strong>Compartilhe, em vez de perguntar.</strong><p>“Essa história ${m.year ? `de ${esc(m.year)} ` : ''}me fez pensar na nossa família. Gosto de ouvir sobre esses momentos.”</p><p>Espere sem completar a resposta. Se houver desconforto, mude de assunto ou faça uma pausa. Não corrija datas ou nomes.</p></div></details>
      </div>
    </article>`).join('') : '<div class="empty">Ainda não há memórias nesse filtro. Adicione uma foto, áudio ou história para começar.</div>'}</div>`;
};

const coreRender = render;
render = () => {
  // Preserve the official player across signal/note updates; do not restart a song.
  const frame = document.querySelector('#youtube-frame');
  if (frame) frame.remove();
  coreRender();
  if (state.route === 'musicas') {
    $('#main').innerHTML = playlistPage();
    document.title = 'Nossas músicas · Lembra Comigo';
  }
  const slot = document.querySelector('#youtube-slot');
  if (slot && frame && frame.dataset.video === state.youtube) slot.replaceWith(frame);
  else if (slot) slot.id = 'youtube-frame';
};

const coreVisit = visit;
visit = () => coreVisit()
  .replace('Um encontro com Dona Graciosa', `Um encontro com ${esc(state.name || 'Dona Graciosa')}`)
  .replace('<section class="player-panel">', `<section class="player-panel">${state.playlist.length ? `<div class="youtube-in-visit"><h2>A música que a família escolheu</h2><p class="small muted">O player tem seus próprios controles. Respeite pausas e o volume de hoje.</p>${playerMarkup()}<div class="track-list">${state.playlist.map(s => `<button class="track" data-action="youtube" data-id="${esc(s.video)}">${icon('play')}<span>${esc(s.title)}</span></button>`).join('')}</div><button class="text-button" data-action="youtube-stop">Fechar player</button></div><hr>` : ''}`);

const coreReports = reports;
reports = () => coreReports().replaceAll('Encontro com Dona Graciosa', `Encontro com ${esc(state.name || 'Dona Graciosa')}`);

function playerMarkup() {
  if (!state.youtube) return '<div class="youtube-placeholder">' + icon('music') + '<p>Escolha uma música abaixo para abrir o player oficial do YouTube.</p></div>';
  const song = state.playlist.find(s => s.video === state.youtube);
  if (!song) return '';
  return `<div class="youtube-box"><iframe id="youtube-slot" data-video="${esc(song.video)}" src="https://www.youtube-nocookie.com/embed/${esc(song.video)}?playsinline=1" title="Player do YouTube: ${esc(song.title)}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p class="small muted">Se este vídeo não permitir embed, <a href="https://www.youtube.com/watch?v=${esc(song.video)}" target="_blank" rel="noopener noreferrer">abra no YouTube</a>. Disponibilidade e anúncios dependem do YouTube.</p>`;
}

function playlistPage() {
  const displayName = esc(state.name || 'Dona Graciosa');
  return `${sectionTitle('AS CANÇÕES QUE NOS APROXIMAM', `Playlist de ${displayName}`, 'Cole links do YouTube com as músicas prediletas para ouvir juntos durante as visitas.', `<button class="button primary" data-action="identify">${icon('mic')} Que música é essa?</button>`)}
    <div class="playlist-layout"><section>
      <form id="quick-song-form" class="yt-quick-card">
        <h2>Adicionar música do YouTube</h2>
        <p>Tutor, cuidador, visitante ou familiar: basta colar o link do YouTube que buscamos o nome automaticamente.</p>
        <div class="yt-url-row">
          <input id="yt-quick-url" name="url" type="url" required maxlength="600" placeholder="Cole aqui o link do YouTube (youtube.com ou youtu.be)">
          <button type="button" class="button secondary" data-action="yt-lookup">Buscar título</button>
        </div>
        <p id="yt-quick-status" class="yt-status" role="status"></p>
        <div class="yt-meta-grid">
          <label class="field-label">Nome da música *<input id="yt-quick-title" name="title" required maxlength="120" placeholder="Ex.: La Verginella"></label>
          <label class="field-label">Artista ou versão<input id="yt-quick-artist" name="artist" maxlength="120" placeholder="Ex.: Família Paganini"></label>
        </div>
        <label class="field-label">História ou quem indicou (opcional)<input id="yt-quick-context" name="context" maxlength="1800" placeholder="Ex.: Tocava nas reuniões de domingo"></label>
        <p id="quick-song-error" class="form-error" role="alert"></p>
        <button class="button primary" type="submit">${icon('plus')} Adicionar à playlist</button>
      </form>
      <div class="playlist-player">${playerMarkup()}${state.youtube ? '<button class="text-button" data-action="youtube-stop">Fechar player</button>' : ''}</div>
      <div class="section-header"><h2>Nossas escolhas (${state.playlist.length})</h2><button class="text-button" data-action="song-new">${icon('plus')} Adicionar em janela</button></div>
      <div class="playlist-tracks">${state.playlist.map((s, i) => `<article class="playlist-track"><span class="track-number">${String(i + 1).padStart(2, '0')}</span><div><h3>${esc(s.title)}</h3><p>${esc(s.artist || 'Versão escolhida pela família')}</p>${s.context ? `<small>${esc(s.context)}</small>` : ''}</div><button class="button secondary" data-action="youtube" data-id="${esc(s.video)}" aria-label="Abrir player de ${esc(s.title)}">${icon('play')} Ouvir</button><button class="icon-button" data-action="song-remove" data-id="${esc(s.id)}" aria-label="Remover ${esc(s.title)}">${icon('close')}</button></article>`).join('') || '<div class="empty">A primeira música pode vir de uma história da família.</div>'}</div>
    </section>
    <aside>
      <section class="support-card guide"><p class="eyebrow">UM PEDACINHO QUE SURGIU</p><h2>Começou a cantar?</h2><p>Grave um trecho curto de canto ou cantarolar, sem interromper o encontro.</p><button class="button primary full" data-action="identify">${icon('mic')} Descobrir uma música</button><p class="small muted">${state.recognition ? 'Agente Hermes conectado. Envio só com sua autorização.' : 'Hermes ainda não conectado. O áudio fica neste aparelho; busque pelo que a família reconhece.'}</p></section>
      <section class="support-card"><h2>A família escolhe, sempre</h2><p>Qualquer familiar pode sugerir músicas pelo link da aba <strong>Nossa família</strong> ou colando o link aqui.</p><p class="small muted">Reproduzimos pelo player oficial do YouTube. Não baixamos, hospedamos ou removemos anúncios de músicas comerciais.</p></section>
    </aside></div>`;
}

const coreRefresh = refresh;
refresh = async () => {
  const result = await api(`/api/workspace/${state.owner}`);
  state.name = result.name || 'Dona Graciosa';
  state.bio = result.bio || '';
  state.code = result.code || '';
  state.share = result.share;
  state.contributions = result.contributions || [];
  state.playlist = result.playlist || [];
  // Legacy local reports stay local until the owner explicitly chooses to save.
  const local = storageGet(reportKey(), []);
  state.reports = [...(result.reports || []).map(r => ({ ...r, synced: true, insights: EntreNotasModel.evidenceHints(r.events) })),
    ...(Array.isArray(local) ? local : []).filter(r => !(result.reports || []).some(saved => saved.id === r.id))];
  const capabilities = await api('/api/capabilities').catch(() => ({ recognition: false, storage: 'sqlite' }));
  state.recognition = !!capabilities.recognition;
  state.storage = capabilities.storage || 'sqlite';
  render();
};

async function workspaceAction(action, fields = {}) {
  await api(`/api/workspace/${state.owner}/actions`, { action, ...fields });
}

family = () => {
  const displayName = esc(state.name || 'Dona Graciosa');
  const link = `${location.origin}/familia/${state.share}`;
  const storageLabel = state.storage === 'postgres' ? 'Banco permanente (Postgres/Supabase)' : 'SQLite local (configure DATABASE_URL para persistência permanente)';
  return `${sectionTitle('UMA REDE DE AFETO', 'Cada pessoa guarda um pedacinho.', `Reúna músicas do YouTube, fotos, áudios e histórias da vida de ${displayName}.`)}
    <section class="invite-card"><span class="icon-tile sage">${icon('people')}</span><div><h2>Convide a família para enviar memórias</h2><p>Envie este link pelo WhatsApp. Cada parente pode mandar textos, fotos, áudios curtos e músicas sem precisar de senha.</p><div class="share-row"><input aria-label="Link colaborativo da família" readonly value="${esc(link)}"><button class="button primary" data-action="copy">${icon('copy')} Copiar link</button></div><p class="small muted">O link de convite só permite enviar memórias; não expõe relatos privados de visita.</p></div></section>
    <section class="support-card access-card">
      <h2>Acesso fácil sem senha e perfil</h2>
      <p>Use o <strong>código da família</strong> ou salve o link direto no celular/tablet para abrir este espaço sem senha:</p>
      ${state.code ? `<p><span class="family-code-badge">${esc(state.code)}</span></p>` : ''}
      <button class="button primary" data-action="open-profile">Editar perfil de ${displayName}</button>
      <button class="button secondary" data-action="owner-link">${icon('link')} Link direto para salvar no aparelho</button>
      <button class="button secondary" data-action="open-login">Entrar em outro espaço</button>
      <button class="text-button" data-action="invite-rotate">Revogar e trocar convite da família</button>
      <p class="storage-pill">Armazenamento ativo: ${esc(storageLabel)}</p>
      <details><summary>Privacidade, LGPD e exclusão</summary><p>Não usamos dados, fotos ou vozes para treinar IA. Sem envio de áudio ao Hermes antes de autorização específica. Os convites só permitem contribuir; não abrem os relatos.</p><button class="text-button danger" data-action="workspace-delete">Excluir este espaço e seus dados</button></details>
    </section>
    <div class="section-header"><div><h2>O que a família trouxe (${state.contributions.length})</h2><p class="muted">As contribuições aparecem aqui e na linha do tempo.</p></div><div class="access-strip-actions"><button class="button primary" data-action="contribute">${icon('plus')} Enviar memória</button><button class="button secondary" data-action="refresh">Atualizar</button></div></div>
    <div class="family-grid">${state.contributions.map(c => `<article class="contribution-card">
      <div class="contributor"><span class="avatar small-avatar">${esc(c.author.slice(0, 1))}</span><div><strong>${esc(c.author)}</strong><small>${esc(c.relation || 'Família')}${c.year ? ' · ' + esc(c.year) : ''}</small></div></div>
      <h3>${c.song ? icon('music') : icon('heart')} ${esc(c.title || c.song)}</h3>
      ${c.song && c.title && c.song !== c.title ? `<p class="muted">Música: ${esc(c.song)}${c.artist ? ' · ' + esc(c.artist) : ''}</p>` : (c.artist ? `<p class="muted">${esc(c.artist)}</p>` : '')}
      <blockquote>${esc(c.memory)}</blockquote>
      ${c.photo ? photoTag(c.photo, c.author) : ''}
      ${c.audio ? `<div class="memory-audio"><small>Áudio enviado por ${esc(c.author)}</small><audio controls preload="none" src="${esc(c.audio)}"></audio></div>` : ''}
      <div class="contrib-actions">
        ${isYoutubeUrl(c.url) ? `<button class="text-button" data-action="contrib-to-playlist" data-id="${esc(String(c.id))}">${icon('plus')} Colocar na playlist</button>` : (c.url ? `<a class="text-button" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Abrir referência ${icon('arrow')}</a>` : '<span></span>')}
        <button class="text-button danger" data-action="contrib-delete" data-id="${esc(String(c.id))}">Remover</button>
      </div>
    </article>`).join('') || '<div class="empty wide">' + icon('people') + '<h3>A próxima memória pode vir de alguém da família.</h3><p>Copie o link acima ou experimente enviar uma contribuição.</p><button class="button secondary" data-action="contribute">Enviar primeira memória</button></div>'}</div>
    <div class="gentle-note">${icon('leaf')}<div><strong>Não precisa ter a música “certa”.</strong><p>Uma foto antiga, um recado de voz ou uma cantiga lembrada já abrem caminho para um bom encontro.</p></div></div>`;
};

function openLoginModal(tab = 'enter') {
  openModal('Entrar sem senha ou criar espaço', `
    <div class="login-tabs" role="tablist">
      <button type="button" class="login-tab ${tab === 'enter' ? 'active' : ''}" data-action="login-tab" data-id="enter">Entrar com código</button>
      <button type="button" class="login-tab ${tab === 'create' ? 'active' : ''}" data-action="login-tab" data-id="create">Criar novo espaço</button>
    </div>
    ${tab === 'enter' ? `<form id="login-form">
      <p>Digite o código da família para abrir as músicas, fotos e histórias neste aparelho, sem precisar de senha.</p>
      <label class="field-label">Código da família<input id="login-code" class="code-input" name="code" required maxlength="24" autocomplete="off" placeholder="EX.: GRACIOSA-2026"></label>
      <p id="login-error" class="form-error" role="alert"></p>
      <button class="button primary full" type="submit">${icon('arrow')} Entrar neste espaço</button>
    </form>` : `<form id="create-space-form">
      <p>Crie um espaço próprio para a pessoa querida, pronto para a próxima visita. Sem cadastro nem senha.</p>
      <label class="field-label">Nome da pessoa querida *<input name="name" required maxlength="80" placeholder="Ex.: Dona Graciosa"></label>
      <label class="field-label">Uma frase carinhosa (opcional)<input name="bio" maxlength="300" placeholder="Ex.: Avó querida · histórias e músicas da família"></label>
      <label class="field-label">Código fácil da família (opcional)<input class="code-input" name="code" maxlength="24" placeholder="Ex.: GRACIOSA-2026"></label>
      <p class="small muted">Se deixar em branco, criamos um código fácil automaticamente.</p>
      <p id="create-error" class="form-error" role="alert"></p>
      <button class="button primary full" type="submit">${icon('heart')} Criar espaço sem senha</button>
    </form>`}
  `);
}

function openProfileModal() {
  const directLink = `${location.origin}/#acesso=${state.owner}`;
  openModal('Perfil e acesso fácil', `
    <form id="profile-form">
      <label class="field-label">Nome da pessoa querida *<input name="name" required maxlength="80" value="${esc(state.name || 'Dona Graciosa')}"></label>
      <label class="field-label">Descrição curta<textarea name="bio" maxlength="300" rows="2" placeholder="Ex.: Avó materna · ama músicas italianas e histórias de família">${esc(state.bio || '')}</textarea></label>
      <label class="field-label">Código da família (sem senha)<input class="code-input" name="code" maxlength="24" value="${esc(state.code || '')}" placeholder="Ex.: GRACIOSA-2026"></label>
      <p id="profile-error" class="form-error" role="alert"></p>
      <button class="button primary full" type="submit">${icon('check')} Salvar alterações</button>
    </form>
    <hr>
    <label class="field-label">Link direto para salvar no celular/tablet<input id="owner-access" readonly value="${esc(directLink)}"></label>
    <button type="button" class="button secondary full" data-action="copy-owner-link">${icon('copy')} Copiar link direto</button>
  `);
}

const coreInitialize = initialize;
initialize = async () => {
  const access = location.hash.match(/^#acesso=([A-Za-z0-9_-]{32,64})$/);
  if (access) {
    // Verify before replacing the user's existing workspace.
    try {
      await api('/api/workspace/' + access[1]);
      storageSet('entre-notas-owner', access[1]);
      history.replaceState(null, '', location.pathname + '#inicio');
    } catch {
      history.replaceState(null, '', location.pathname);
      $('#app').innerHTML = '<main class="loading"><h1>Este acesso não está disponível.</h1><p>Peça um novo link ou use o código da família.</p><a class="button primary" href="/">Voltar</a></main>';
      return;
    }
  }
  const codeHash = location.hash.match(/^#codigo=([A-Za-z0-9_-]{4,24})$/);
  if (codeHash) {
    try {
      const login = await api('/api/login', { code: codeHash[1] });
      storageSet('entre-notas-owner', login.owner);
      history.replaceState(null, '', location.pathname + '#inicio');
    } catch {
      history.replaceState(null, '', location.pathname);
    }
  }
  await coreInitialize();
};

// Explicit consent to persist observations, separate from microphone consent.
const coreFinish = finishVisit;
finishVisit = async () => {
  const consent = !!document.querySelector('#save-consent')?.checked;
  await coreFinish();
  if (consent) await saveReport(state.report);
};
async function saveReport(report) {
  if (!report || report.example) return;
  try {
    await workspaceAction('report-save', { report, consent: true });
    state.report = { ...report, synced: true };
    state.reports = state.reports.map(r => r.id === report.id ? state.report : r);
    storageSet(reportKey(), storageGet(reportKey(), []).filter(r => r.id !== report.id));
    render(); toast('Relato salvo no espaço privado; disponível pelo seu acesso privado.');
  } catch (error) { toast('Relato preservado neste aparelho. Não sincronizou: ' + error.message); }
}
const coreReportDetail = reportDetail;
reportDetail = r => coreReportDetail(r)
  .replace('O relatório fica apenas neste navegador.', r.synced ? 'O relato está salvo no espaço privado e só abre com acesso de organização.' : 'Este relato fica neste aparelho. Você pode autorizar guardá-lo no espaço privado.')
  + (!r.synced && !r.example ? '<button class="button secondary" data-action="report-sync">Autorizar e guardar no espaço privado</button>' : '');

// No opaque browser speech service: the app never sends voices there.
recordSetup = () => {
  if (state.session.recording) { stopRecording().then(() => { render(); toast('Microfone desligado; áudio descartado.'); }); return; }
  openModal('Registrar com cuidado', `<p>Nesta base, o gravador capta o encontro em memória e descarta o áudio continuamente. O relato usa suas marcações e notas, não interpreta o áudio. O gancho para análise de visita pelo agente Hermes já está pronto (sem APIs pagas), aguardando conexão.</p><label class="checkbox"><input id="consent" type="checkbox"><span>Expliquei a gravação a todos, tenho autorização do responsável quando necessária e a pessoa visitada demonstra concordância. Vou interromper diante de recusa ou desconforto.</span></label><p class="form-error" id="record-error" role="alert"></p><button class="button primary full" data-action="record-start">${icon('mic')} Ativar gravador local</button><button class="text-button" data-action="close-modal">Continuar só com observações</button>`);
};
beginRecording = async button => {
  if (!$('#consent').checked) { $('#record-error').textContent = 'Confirme a autorização antes de gravar.'; return; }
  button.disabled = true;
  const session = state.session;
  try {
    stopMusic(); state.youtube = null;
    if (capture) discardCapture();
    const media = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!$('#modal').open || state.session !== session) { media.getTracks().forEach(t => t.stop()); return; }
    stream = media;
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = () => {}; // Raw visit audio never retained or uploaded.
    recorder.start(1000);
    session.recording = session.recorded = true;
    session.speechStatus = 'Gravador local ativo. Sem transcrição ou interpretação automática. Marque os sinais observados.';
    stream.getTracks().forEach(track => track.onended = () => stopRecording().then(render));
    closeModal(); render();
  } catch (error) {
    await stopRecording();
    if ($('#record-error')) $('#record-error').textContent = error.name === 'NotAllowedError' ? 'Microfone não autorizado. Continue com observações.' : 'Gravador indisponível neste navegador. Continue com observações.';
    button.disabled = false;
  }
};

function songForm(candidate = {}) {
  return `<form id="song-form"><label class="field-label">Nome da música<input name="title" required maxlength="120" value="${esc(candidate.title || '')}" placeholder="Qual música a família reconheceu?"></label><label class="field-label">Artista ou versão<input name="artist" maxlength="120" value="${esc(candidate.artist || '')}"></label><label class="field-label">Link do vídeo no YouTube<input name="url" type="url" required maxlength="600" value="${esc(candidate.url || '')}" placeholder="https://www.youtube.com/watch?v=…"></label><label class="field-label">Uma história que vem junto<textarea name="context" maxlength="1800" rows="3" placeholder="Onde tocava? Quem estava junto?">${esc(candidate.context || '')}</textarea></label><p class="small muted">Confirme o título, a versão e se ela faz sentido para esta pessoa. Nada será adicionado automaticamente.</p><p id="song-error" class="form-error" role="alert"></p><button class="button primary full" type="submit">${icon('check')} Confirmar na playlist</button></form>`;
}

// Short singing clips stay only in this tab, with a strict time and size bound.
let capture = null, captureStream = null, captureChunks = [], captureBlob = null;
let captureTimer = null, captureUrl = null, captureGeneration = 0;
let identificationController = null, candidates = [];

function discardCapture() {
  captureGeneration++;
  clearTimeout(captureTimer); captureTimer = null;
  if (capture) { capture.ondataavailable = null; capture.onstop = null; if (capture.state !== 'inactive') capture.stop(); capture = null; }
  captureStream?.getTracks().forEach(t => t.stop()); captureStream = null;
  captureChunks = []; captureBlob = null;
  if (captureUrl) URL.revokeObjectURL(captureUrl); captureUrl = null;
  identificationController?.abort(); identificationController = null;
}
function identifyDialog() {
  discardCapture();
  if (state.session?.recording) { toast('Pare a gravação da visita antes de gravar uma música.'); return; }
  openModal('Que música chegou por aí?', `<p>Um pedacinho já pode dar uma pista. Sem corrigir nem pedir para repetir se a pessoa não quiser.</p><label class="checkbox"><input id="sing-consent" type="checkbox"><span>Tenho a autorização das pessoas presentes e do responsável quando aplicável. A pessoa que canta concorda e está confortável.</span></label><div class="sing-recorder"><span class="icon-tile peach">${icon('mic')}</span><p id="sing-status" role="status">Até 15 segundos. O áudio não é salvo.</p><button class="button primary" data-action="sing-start">${icon('mic')} Gravar canto ou cantarolar</button><button class="button secondary" data-action="sing-stop" hidden>Parar gravação</button><audio id="sing-playback" controls hidden></audio></div><p class="small muted">${state.recognition ? 'Hermes está conectado. Você decide se quer enviar este trecho.' : 'Hermes ainda não conectado. Você pode ouvir o trecho neste aparelho e buscar pelo título, trecho ou lembrança da família.'}</p>${state.recognition ? '<label class="checkbox"><input id="send-consent" type="checkbox"><span>Autorizo enviar só este trecho ao agente Hermes para sugerir músicas, sem armazenamento nem treinamento.</span></label><button class="button secondary full" data-action="sing-identify">Buscar com Hermes e descartar áudio</button>' : ''}<div id="recognition-results"></div><hr><label class="field-label">Uma pista que a família reconhece<input id="song-query" maxlength="120" placeholder="Um título, artista ou trecho lembrado"></label><button class="text-button" data-action="song-search">Buscar na playlist ou no YouTube ${icon('arrow')}</button><div id="manual-results"></div><button class="text-button" data-action="sing-discard">Descartar trecho e fechar</button>`);
}
async function startSinging() {
  if (!$('#sing-consent')?.checked) { toast('Confirme a autorização antes de gravar.'); return; }
  discardCapture(); stopMusic(); state.youtube = null;
  document.querySelector('#youtube-frame')?.remove();
  const generation = captureGeneration;
  try {
    const media = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!$('#modal').open || generation !== captureGeneration) { media.getTracks().forEach(t => t.stop()); return; }
    captureStream = media;
    capture = new MediaRecorder(media);
    capture.ondataavailable = e => {
      if (e.data.size) captureChunks.push(e.data);
      if (captureChunks.reduce((sum, chunk) => sum + chunk.size, 0) > 2 * 1024 * 1024) { discardCapture(); toast('Trecho muito grande; grave menos tempo.'); }
    };
    capture.onstop = () => {
      if (generation !== captureGeneration) return;
      captureStream?.getTracks().forEach(t => t.stop()); captureStream = null;
      captureBlob = new Blob(captureChunks, { type: capture.mimeType }); captureChunks = []; capture = null;
      if (!captureBlob.size) { toast('Nenhum áudio capturado.'); return; }
      captureUrl = URL.createObjectURL(captureBlob);
      const playback = $('#sing-playback'); if (playback) { playback.src = captureUrl; playback.hidden = false; }
      if ($('#sing-status')) $('#sing-status').textContent = 'Trecho pronto. Confira ou descarte; ele sai da memória ao fechar.';
      document.querySelector('[data-action="sing-stop"]')?.setAttribute('hidden', '');
      const start = document.querySelector('[data-action="sing-start"]'); if (start) { start.hidden = false; start.disabled = false; }
    };
    capture.start(500);
    $('#sing-status').textContent = 'Gravando… pode parar quando quiser. Limite de 15 segundos.';
    document.querySelector('[data-action="sing-start"]').hidden = true;
    document.querySelector('[data-action="sing-stop"]').hidden = false;
    captureTimer = setTimeout(() => { if (capture?.state === 'recording') capture.stop(); }, 15000);
    media.getTracks().forEach(track => track.onended = () => { if (capture?.state === 'recording') capture.stop(); });
  } catch (error) { discardCapture(); toast(error.name === 'NotAllowedError' ? 'Microfone não autorizado. Use uma pista escrita.' : 'Não foi possível gravar aqui. Use uma pista escrita.'); }
}
async function identifySinging(button) {
  if (!captureBlob || capture) { toast('Grave e pare o trecho antes de buscar.'); return; }
  if (!$('#send-consent')?.checked) { toast('Autorize o envio específico ao Hermes.'); return; }
  const clip = captureBlob;
  const generation = captureGeneration;
  button.disabled = true;
  $('#recognition-results').innerHTML = '<p role="status">Buscando pistas com Hermes…</p>';
  identificationController = new AbortController();
  const controller = identificationController;
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(`/api/workspace/${state.owner}/identify`, { method: 'POST', headers: { 'Content-Type': clip.type, 'X-Audio-Consent': 'yes' }, body: clip, signal: controller.signal });
    const result = await response.json();
    if (generation !== captureGeneration) return;
    if (!response.ok) throw new Error(result.error || 'Não foi possível identificar.');
    candidates = result.candidates || [];
    if ($('#recognition-results')) $('#recognition-results').innerHTML = candidates.length ? `<h3>Alguma destas faz sentido?</h3><p class="small muted">São pistas, não certezas. Confirme com a família.</p>${candidates.map((c, i) => `<div class="candidate"><strong>${esc(c.title)}</strong><p>${esc(c.artist)}</p><small>${esc(c.evidence)}</small><button class="button secondary" data-action="candidate" data-id="${i}">É essa</button></div>`).join('')}` : '<p>Nenhuma pista confiável. Tudo bem; tente uma lembrança escrita, sem insistir no canto.</p>';
  } catch (error) { if (generation === captureGeneration && $('#recognition-results')) $('#recognition-results').textContent = error.name === 'AbortError' ? 'Busca interrompida. Use uma pista escrita.' : error.message; }
  finally { clearTimeout(timeout); if (generation === captureGeneration) { discardCapture(); if ($('#sing-playback')) { $('#sing-playback').removeAttribute('src'); $('#sing-playback').hidden = true; } button.disabled = false; if ($('#sing-status')) $('#sing-status').textContent = 'Áudio descartado. Nenhuma música entra sem confirmação.'; } }
}
function manualSearch() {
  const query = $('#song-query').value.trim();
  if (!query) { toast('Escreva uma pista primeiro.'); return; }
  const normalized = query.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const matches = state.playlist.filter(s => (s.title + ' ' + s.artist).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().includes(normalized));
  $('#manual-results').innerHTML = `${matches.length ? '<h3>Já está na playlist</h3>' + matches.map(s => `<p>${esc(s.title)} — ${esc(s.artist)}</p>`).join('') : '<p>Ainda não encontramos esse título na playlist.</p>'}<a class="button secondary" href="https://www.youtube.com/results?search_query=${encodeURIComponent(query + ' música')}" target="_blank" rel="noopener noreferrer">Procurar no YouTube ${icon('arrow')}</a><p class="small muted">Busca por texto, não reconhecimento do áudio. Confira a versão e cole o link ao voltar.</p><button class="button primary" data-action="manual-add">Já reconheci: adicionar música</button>`;
}

async function lookupYoutubeQuick() {
  const urlInput = $('#yt-quick-url');
  const status = $('#yt-quick-status');
  if (!urlInput) return;
  const url = urlInput.value.trim();
  if (!url) return;
  if (status) status.textContent = 'Buscando dados do vídeo no YouTube…';
  try {
    const info = await api('/api/youtube-info?url=' + encodeURIComponent(url));
    if (info.title && $('#yt-quick-title') && !$('#yt-quick-title').value.trim()) $('#yt-quick-title').value = info.title;
    if (info.artist && $('#yt-quick-artist') && !$('#yt-quick-artist').value.trim()) $('#yt-quick-artist').value = info.artist;
    if (status) status.textContent = info.title ? 'Título preenchido automaticamente. Confira e clique em adicionar.' : 'Link reconhecido! Escreva o nome da música abaixo.';
  } catch (error) {
    if (status) status.textContent = error.message;
  }
}

async function startMemoRecording() {
  stopMemoRecording();
  const status = $('#memo-rec-status');
  try {
    const media = await navigator.mediaDevices.getUserMedia({ audio: true });
    memoStream = media;
    const options = {};
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
      if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) options.mimeType = 'audio/webm;codecs=opus';
      else if (MediaRecorder.isTypeSupported('audio/mp4')) options.mimeType = 'audio/mp4';
    }
    options.audioBitsPerSecond = 32000;
    memoRecorder = new MediaRecorder(media, options);
    memoChunks = [];
    memoRecorder.ondataavailable = e => { if (e.data.size) memoChunks.push(e.data); };
    memoRecorder.onstop = async () => {
      const mime = memoRecorder?.mimeType || 'audio/webm';
      const chunks = memoChunks;
      memoStream?.getTracks().forEach(t => t.stop());
      memoStream = null; memoRecorder = null; memoChunks = [];
      clearTimeout(memoTimer); memoTimer = null;
      const startBtn = document.querySelector('[data-action="memo-rec-start"]');
      const stopBtn = document.querySelector('[data-action="memo-rec-stop"]');
      if (startBtn) startBtn.hidden = false;
      if (stopBtn) stopBtn.hidden = true;
      const blob = new Blob(chunks, { type: mime });
      if (!blob.size) { if (status) status.textContent = 'Nenhum áudio capturado.'; return; }
      if (blob.size > 540000) { if (status) status.textContent = 'Áudio muito longo. Tente gravar até 25 segundos.'; return; }
      draftAudio = await blobToDataUrl(blob);
      updateMediaPreview();
      if (status) status.textContent = 'Recado de voz pronto! Você pode ouvir abaixo antes de enviar.';
    };
    memoRecorder.start(500);
    if (status) status.textContent = 'Gravando recado… até 25 segundos. Clique em Parar quando terminar.';
    const startBtn = document.querySelector('[data-action="memo-rec-start"]');
    const stopBtn = document.querySelector('[data-action="memo-rec-stop"]');
    if (startBtn) startBtn.hidden = true;
    if (stopBtn) stopBtn.hidden = false;
    memoTimer = setTimeout(() => { if (memoRecorder?.state === 'recording') memoRecorder.stop(); }, 25000);
  } catch (error) {
    stopMemoRecording();
    if (status) status.textContent = error.name === 'NotAllowedError' ? 'Microfone não autorizado. Você pode enviar um arquivo de áudio.' : 'Não foi possível gravar neste navegador.';
  }
}

// Additive actions; capture before the original handler only for replaced actions.
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]'); if (!button) return;
  const action = button.dataset.action, id = button.dataset.id;
  const handled = new Set([
    'youtube', 'youtube-stop', 'identify', 'song-new', 'song-remove', 'song-remove-confirm',
    'sing-start', 'sing-stop', 'sing-identify', 'sing-discard', 'song-search', 'manual-add',
    'candidate', 'owner-link', 'invite-rotate', 'rotate-confirm', 'workspace-delete',
    'workspace-delete-confirm', 'report-sync', 'delete-confirm',
    'toggle-text', 'open-login', 'login-tab', 'open-profile', 'copy-code', 'copy-owner-link',
    'yt-lookup', 'contrib-to-playlist', 'contrib-delete', 'clear-photo', 'clear-audio',
    'memo-rec-start', 'memo-rec-stop',
  ]);
  if (action === 'finish') {
    event.stopImmediatePropagation();
    openModal('Encerrar este encontro?', '<p>O microfone será desligado e o áudio bruto descartado. O relato vem só das suas marcações e notas.</p><label class="checkbox"><input type="checkbox" id="save-consent"><span>Autorizo guardar as observações no espaço privado para continuar em outros aparelhos. Caso contrário, ficam só neste aparelho.</span></label><div class="modal-actions"><button class="button secondary" data-action="close-modal">Continuar visita</button><button class="button primary" data-action="finish-confirm">Encerrar e ver relato</button></div>');
    return;
  }
  if (!handled.has(action)) return;
  event.stopImmediatePropagation();
  try {
    if (action === 'toggle-text') {
      state.textComfort = !state.textComfort;
      storageSet('lembra-text-comfort', state.textComfort);
      document.documentElement?.classList?.toggle('text-comfort', state.textComfort);
      render();
    }
    else if (action === 'open-login') openLoginModal('enter');
    else if (action === 'login-tab') openLoginModal(id || 'enter');
    else if (action === 'open-profile') openProfileModal();
    else if (action === 'copy-code') {
      try { await navigator.clipboard.writeText(state.code); toast(`Código ${state.code} copiado!`); }
      catch { toast(`Código da família: ${state.code}`); }
    }
    else if (action === 'copy-owner-link') {
      const link = `${location.origin}/#acesso=${state.owner}`;
      try { await navigator.clipboard.writeText(link); toast('Link direto copiado! Salve nos favoritos do aparelho.'); }
      catch { const input = $('#owner-access'); input?.focus(); input?.select(); toast('Selecione e copie o link acima.'); }
    }
    else if (action === 'yt-lookup') await lookupYoutubeQuick();
    else if (action === 'clear-photo') { draftPhoto = ''; const inp = $('#contrib-photo-input'); if (inp) inp.value = ''; updateMediaPreview(); }
    else if (action === 'clear-audio') { stopMemoRecording(); draftAudio = ''; const inp = $('#contrib-audio-input'); if (inp) inp.value = ''; updateMediaPreview(); }
    else if (action === 'memo-rec-start') await startMemoRecording();
    else if (action === 'memo-rec-stop') { if (memoRecorder?.state === 'recording') memoRecorder.stop(); }
    else if (action === 'contrib-to-playlist') {
      const item = state.contributions.find(c => String(c.id) === String(id));
      if (!item || !item.url) return;
      await workspaceAction('song-add', { title: item.song || item.title || 'Música da família', artist: item.artist || `Sugerida por ${item.author}`, url: item.url, context: item.memory });
      await refresh(); toast('Música adicionada à playlist da família!');
    }
    else if (action === 'contrib-delete') {
      await workspaceAction('contribution-delete', { id: Number(id) || id });
      await refresh(); toast('Contribuição removida.');
    }
    else if (action === 'youtube') {
      if (capture || state.session?.recording) { toast('Pare a gravação antes de abrir o player.'); return; }
      stopMusic(); state.youtube = id;
      if (state.session) state.session.events.push({ at: elapsed(), text: 'Visitante abriu o player do YouTube: ' + (state.playlist.find(s => s.video === id)?.title || 'vídeo') + '; reprodução não verificada.', song: '' });
      render();
      const frame = document.querySelector('#youtube-frame');
      frame?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    else if (action === 'youtube-stop') { state.youtube = null; render(); }
    else if (action === 'identify') identifyDialog();
    else if (action === 'song-new') openModal('Uma música para ouvir juntos', songForm());
    else if (action === 'song-remove') openModal('Retirar esta música?', `<p>Ela sai da playlist deste espaço. As memórias e relatos continuam guardados.</p><button class="button primary" data-action="song-remove-confirm" data-id="${esc(id)}">Retirar da playlist</button>`);
    else if (action === 'song-remove-confirm') { await workspaceAction('song-delete', { id }); closeModal(); await refresh(); }
    else if (action === 'sing-start') await startSinging();
    else if (action === 'sing-stop') { clearTimeout(captureTimer); if (capture?.state === 'recording') capture.stop(); }
    else if (action === 'sing-identify') await identifySinging(button);
    else if (action === 'sing-discard') { discardCapture(); closeModal(); }
    else if (action === 'song-search') manualSearch();
    else if (action === 'manual-add') { const title = $('#song-query').value.trim(); discardCapture(); $('#modal').innerHTML = `<div class="modal-heading"><h2 id="modal-title">Confirmar uma música</h2><button class="icon-button" data-action="close-modal" aria-label="Fechar">${icon('close')}</button></div>${songForm({ title })}`; }
    else if (action === 'candidate') {
      const candidate = candidates[Number(id)]; if (!candidate) return;
      discardCapture();
      if (candidate.url && isYoutubeUrl(candidate.url)) {
        await workspaceAction('song-add', { ...candidate, context: 'Reconhecida com apoio do Hermes e confirmada pela família.' });
        closeModal(); await refresh(); toast('Música confirmada na playlist.');
      } else { $('#modal').innerHTML = `<div class="modal-heading"><h2 id="modal-title">Escolha a versão no YouTube</h2><button class="icon-button" data-action="close-modal" aria-label="Fechar">${icon('close')}</button></div>${songForm(candidate)}`; }
    }
    else if (action === 'owner-link') openModal('Acesso direto: salve no aparelho', `<p>Quem tiver este link ou o código <strong>${esc(state.code)}</strong> pode organizar músicas, editar o perfil e ver os relatos. Ele não é o convite de envio.</p><label class="field-label">Seu link direto<input id="owner-access" readonly value="${esc(location.origin + '/#acesso=' + state.owner)}"></label><button class="button primary full" data-action="copy-owner-link">${icon('copy')} Copiar link direto</button>`);
    else if (action === 'invite-rotate') openModal('Trocar o convite da família?', '<p>O convite antigo deixa de funcionar. As contribuições que já chegaram continuam guardadas.</p><button class="button primary" data-action="rotate-confirm">Revogar antigo e criar novo</button>');
    else if (action === 'rotate-confirm') { await workspaceAction('invite-rotate'); closeModal(); await refresh(); toast('Convite antigo revogado. Copie o novo link.'); }
    else if (action === 'workspace-delete') openModal('Excluir todo este espaço?', '<p>Playlist, memórias enviadas e relatos salvos serão removidos do servidor. Cópias baixadas e dados em outros aparelhos não podem ser apagados à distância.</p><button class="button primary" data-action="workspace-delete-confirm">Excluir definitivamente</button>');
    else if (action === 'workspace-delete-confirm') { await workspaceAction('workspace-delete'); localStorage.removeItem(reportKey()); localStorage.removeItem('entre-notas-owner'); location.replace('/'); }
    else if (action === 'report-sync') openModal('Guardar este relato?', '<p>As observações ficarão no servidor e serão acessíveis por quem tem o acesso de organização. Nenhum áudio ou transcrição é enviado.</p><button class="button primary" data-action="save-report-confirm">Autorizo guardar o relato</button>');
    else if (action === 'delete-confirm') {
      const report = state.reports.find(r => r.id === id);
      if (report?.synced) await workspaceAction('report-delete', { id });
      state.reports = state.reports.filter(r => r.id !== id); storageSet(reportKey(), storageGet(reportKey(), []).filter(r => r.id !== id)); closeModal(); render(); toast('Relato excluído.');
    }
  } catch (error) { toast(error.message || 'Não foi possível concluir. Tente novamente.'); }
}, true);

document.addEventListener('click', async event => {
  if (event.target.closest('[data-action="save-report-confirm"]')) { closeModal(); await saveReport(state.report); }
});

document.addEventListener('change', async event => {
  if (event.target.id === 'contrib-photo-input') {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      draftPhoto = await compressImage(file);
      updateMediaPreview();
    } catch (error) {
      draftPhoto = ''; event.target.value = '';
      if ($('#family-error')) $('#family-error').textContent = error.message;
    }
  }
  if (event.target.id === 'contrib-audio-input') {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 540000) {
      event.target.value = '';
      if ($('#family-error')) $('#family-error').textContent = 'Escolha um áudio curto de até 540 KB.';
      return;
    }
    try {
      draftAudio = await blobToDataUrl(file);
      updateMediaPreview();
    } catch (error) {
      draftAudio = ''; event.target.value = '';
      if ($('#family-error')) $('#family-error').textContent = error.message;
    }
  }
  if (event.target.id === 'yt-quick-url' && isYoutubeUrl(event.target.value)) {
    lookupYoutubeQuick();
  }
});

document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id === 'family-form') {
    event.preventDefault();
    event.stopImmediatePropagation();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true; button.textContent = 'Enviando…';
    const token = location.pathname.startsWith('/familia/') ? location.pathname.split('/')[2] : state.share;
    const payload = { ...Object.fromEntries(new FormData(form)), photo: draftPhoto, audio: draftAudio };
    try {
      await api(`/api/family/${encodeURIComponent(token)}/contributions`, payload);
      resetMediaDraft();
      const success = `<div class="success"><span class="icon-tile sage">${icon('check')}</span><h2>Sua memória agora faz parte dessa história.</h2><p>A família já pode encontrar sua contribuição na linha do tempo.<br>Obrigada por ajudar a criar novos encontros.</p><button class="button secondary" data-action="another">Enviar outra lembrança</button></div>`;
      if (location.pathname.startsWith('/familia/')) $('.family-form-card').innerHTML = success;
      else { closeModal(); await refresh(); toast('Memória recebida e guardada na linha do tempo.'); }
    } catch (error) {
      if ($('#family-error')) $('#family-error').textContent = error.message;
      button.disabled = false; button.innerHTML = icon('heart') + ' Enviar minha memória';
    }
    return;
  }
  if (form.id === 'song-form') {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try { await workspaceAction('song-add', Object.fromEntries(new FormData(form))); closeModal(); await refresh(); toast('Música confirmada. A família pode ouvir junta.'); }
    catch (error) { if ($('#song-error')) $('#song-error').textContent = error.message; button.disabled = false; }
  }
  if (form.id === 'quick-song-form') {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      await workspaceAction('song-add', Object.fromEntries(new FormData(form)));
      await refresh(); toast('Música adicionada à playlist!');
    } catch (error) {
      if ($('#quick-song-error')) $('#quick-song-error').textContent = error.message;
      button.disabled = false;
    }
  }
  if (form.id === 'login-form') {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const result = await api('/api/login', { code: $('#login-code').value });
      storageSet('entre-notas-owner', result.owner);
      state.owner = result.owner;
      closeModal(); await refresh(); toast(`Bem-vindo ao espaço de ${result.name}!`);
    } catch (error) {
      if ($('#login-error')) $('#login-error').textContent = error.message;
      button.disabled = false;
    }
  }
  if (form.id === 'create-space-form') {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const result = await api('/api/workspaces', Object.fromEntries(new FormData(form)));
      storageSet('entre-notas-owner', result.owner);
      state.owner = result.owner;
      closeModal(); await refresh(); toast(`Espaço criado! Código da família: ${result.code}`);
    } catch (error) {
      if ($('#create-error')) $('#create-error').textContent = error.message;
      button.disabled = false;
    }
  }
  if (form.id === 'profile-form') {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    try {
      await workspaceAction('profile-update', Object.fromEntries(new FormData(form)));
      closeModal(); await refresh(); toast('Perfil atualizado.');
    } catch (error) {
      if ($('#profile-error')) $('#profile-error').textContent = error.message;
      button.disabled = false;
    }
  }
}, true);

document.querySelector('#modal').addEventListener('close', () => { discardCapture(); resetMediaDraft(); });
window.addEventListener('pagehide', () => { discardCapture(); stopMemoRecording(); });
window.addEventListener('hashchange', () => { if (state.route !== 'visita' && state.route !== 'musicas') { state.youtube = null; document.querySelector('#youtube-frame')?.remove(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { discardCapture(); stopMemoRecording(); if (state.session?.recording) stopRecording().then(render); } });

initialize();
