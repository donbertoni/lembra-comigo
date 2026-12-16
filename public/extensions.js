// The contributor explicitly authorizes sharing with the private organizer.
const coreContributionForm = contributionForm;
contributionForm = () => coreContributionForm().replace('<p class="form-error"', '<label class="consent"><input type="checkbox" name="consent" value="yes" required><span>Autorizo compartilhar este relato com quem organiza esta família. Tenho autorização da pessoa e do responsável legal, quando aplicável. Não será enviado para treinamento de IA.</span></label><p class="form-error"');

'use strict';

// Features depend only on api(), state and the existing accessible app shell.
// Providers do not run in the browser and have no access to the family timeline.
state.playlist = [];
state.recognition = false;
state.youtube = null;
navItems.splice(1, 0, ['musicas', 'music', 'Nossas músicas']);

const coreHome = home;
home = () => coreHome().replace('<div class="song-grid">', '<div class="playlist-shortcut"><div><h2>A trilha sonora dessa história</h2><p>Músicas escolhidas a muitas mãos, no player oficial do YouTube.</p></div><a href="#musicas" class="button primary">Abrir nossa playlist '+icon('arrow')+'</a></div><div class="song-grid">');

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
  else if (slot) slot.id='youtube-frame';
};

const coreVisit = visit;
visit = () => coreVisit().replace('<section class="player-panel">', `<section class="player-panel">${state.playlist.length ? `<div class="youtube-in-visit"><h2>A música que a família escolheu</h2><p class="small muted">O player tem seus próprios controles. Respeite pausas e o volume de hoje.</p>${playerMarkup()}<div class="track-list">${state.playlist.map(s=>`<button class="track" data-action="youtube" data-id="${esc(s.video)}">${icon('play')}<span>${esc(s.title)}</span></button>`).join('')}</div><button class="text-button" data-action="youtube-stop">Fechar player</button></div><hr>` : ''}`);

function playerMarkup() {
  if (!state.youtube) return '<div class="youtube-placeholder">'+icon('music')+'<p>Escolha uma música. Nenhuma conexão com o YouTube antes disso.</p></div>';
  const song = state.playlist.find(s=>s.video === state.youtube);
  if (!song) return '';
  return `<div class="youtube-box"><iframe id="youtube-slot" data-video="${esc(song.video)}" src="https://www.youtube-nocookie.com/embed/${esc(song.video)}?playsinline=1" title="Player do YouTube: ${esc(song.title)}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p class="small muted">Se este vídeo não permitir embed, <a href="https://www.youtube.com/watch?v=${esc(song.video)}" target="_blank" rel="noopener noreferrer">abra no YouTube</a>. Disponibilidade e anúncios dependem do YouTube.</p>`;
}

function playlistPage() {
  return `${sectionTitle('AS CANÇÕES QUE NOS APROXIMAM','A música encontra um caminho.','Uma playlist da família. Ouçam juntos, sem pedir para acertar letras ou nomes.',`<button class="button primary" data-action="identify">${icon('mic')} Que música é essa?</button>`)}
    <div class="playlist-layout"><section><div class="playlist-player">${playerMarkup()}${state.youtube ? '<button class="text-button" data-action="youtube-stop">Fechar player</button>' : ''}</div><div class="section-header"><h2>Nossas escolhas</h2><button class="text-button" data-action="song-new">${icon('plus')} Adicionar música</button></div>
    <div class="playlist-tracks">${state.playlist.map((s,i)=>`<article class="playlist-track"><span class="track-number">${String(i+1).padStart(2,'0')}</span><div><h3>${esc(s.title)}</h3><p>${esc(s.artist || 'Versão escolhida pela família')}</p>${s.context?`<small>${esc(s.context)}</small>`:''}</div><button class="button secondary" data-action="youtube" data-id="${esc(s.video)}" aria-label="Abrir player de ${esc(s.title)}">${icon('play')} Ouvir</button><button class="icon-button" data-action="song-remove" data-id="${esc(s.id)}" aria-label="Remover ${esc(s.title)}">${icon('close')}</button></article>`).join('') || '<div class="empty">A primeira música pode vir de uma história da família.</div>'}</div></section>
    <aside><section class="support-card guide"><p class="eyebrow">UM PEDACINHO QUE SURGIU</p><h2>Começou a cantar?</h2><p>Grave um trecho curto de canto ou cantarolar, sem interromper o encontro.</p><button class="button primary full" data-action="identify">${icon('mic')} Descobrir uma música</button><p class="small muted">${state.recognition?'Agente Hermes conectado. Envio só com sua autorização.':'Hermes ainda não conectado. O áudio fica neste aparelho; busque pelo que a família reconhece.'}</p></section>
    <section class="support-card"><h2>A família escolhe, sempre</h2><p>Uma sugestão só entra na playlist depois da sua confirmação.</p><p class="small muted">Reproduzimos pelo player oficial. Não baixamos, hospedamos ou removemos anúncios de músicas comerciais. O repertório inicial é fictício e pode ser removido.</p></section></aside></div>`;
}

const coreRefresh = refresh;
refresh = async () => {
  const result = await api(`/api/workspace/${state.owner}`);
  state.share = result.share;
  state.contributions = result.contributions;
  state.playlist = result.playlist || [];
  // Legacy local reports stay local until the owner explicitly chooses to save.
  const local = storageGet(reportKey(), []);
  state.reports = [...(result.reports || []).map(r=>({...r, synced:true, insights:EntreNotasModel.evidenceHints(r.events)})),
    ...(Array.isArray(local)?local:[]).filter(r=>!(result.reports||[]).some(saved=>saved.id===r.id))];
  const capabilities = await api('/api/capabilities').catch(()=>({recognition:false}));
  state.recognition = capabilities.recognition;
  render();
};

async function workspaceAction(action, fields={}) {
  await api(`/api/workspace/${state.owner}/actions`, {action, ...fields});
}

const coreFamily = family;
family = () => coreFamily().replace('<div class="section-header">', `<section class="support-card access-card"><h2>Seu espaço em outro aparelho</h2><p>Este link privado abre a playlist, as memórias e os relatos salvos. Guarde-o só com quem organiza as visitas.</p><button class="button secondary" data-action="owner-link">${icon('link')} Mostrar acesso privado</button><button class="text-button" data-action="invite-rotate">Revogar e trocar convite da família</button><details><summary>Privacidade e exclusão</summary><p>Não usamos dados para treinar IA. Sem envio de áudio ao Hermes antes de autorização específica. Os convites só permitem contribuir; não abrem os relatos.</p><button class="text-button danger" data-action="workspace-delete">Excluir este espaço e seus dados</button></details></section><div class="section-header">`);

const coreInitialize = initialize;
initialize = async () => {
  const access = location.hash.match(/^#acesso=([A-Za-z0-9_-]{32,64})$/);
  if (access) {
    // Verify before replacing the user's existing workspace.
    try {
      await api('/api/workspace/'+access[1]);
      storageSet('entre-notas-owner', access[1]);
      history.replaceState(null, '', location.pathname+'#inicio');
    } catch {
      history.replaceState(null, '', location.pathname);
      $('#app').innerHTML='<main class="loading"><h1>Este acesso não está disponível.</h1><p>Peça um novo link à pessoa que organiza as visitas.</p><a href="/">Voltar</a></main>';
      return;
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
    await workspaceAction('report-save', {report, consent:true});
    state.report = {...report, synced:true};
    state.reports = state.reports.map(r=>r.id === report.id ? state.report : r);
    storageSet(reportKey(), storageGet(reportKey(), []).filter(r=>r.id!==report.id));
    render(); toast('Relato salvo no espaço privado; disponível pelo seu acesso privado.');
  } catch(error) { toast('Relato preservado neste aparelho. Não sincronizou: '+error.message); }
}
const coreReportDetail = reportDetail;
reportDetail = r => coreReportDetail(r)
  .replace('O relatório fica apenas neste navegador.', r.synced?'O relato está salvo no espaço privado e só abre com acesso de organização.':'Este relato fica neste aparelho. Você pode autorizar guardá-lo no espaço privado.')
  + (!r.synced && !r.example?'<button class="button secondary" data-action="report-sync">Autorizar e guardar no espaço privado</button>':'');

// No opaque browser speech service: the app never sends voices there.
recordSetup = () => {
  if (state.session.recording) { stopRecording().then(()=>{render();toast('Microfone desligado; áudio descartado.');}); return; }
  openModal('Registrar com cuidado', `<p>Nesta base, o gravador capta o encontro em memória e descarta o áudio continuamente. O relato usa suas marcações e notas, não interpreta o áudio. A análise de visita pelo Hermes ainda não está conectada.</p><label class="checkbox"><input id="consent" type="checkbox"><span>Expliquei a gravação a todos, tenho autorização do responsável quando necessária e a pessoa visitada demonstra concordância. Vou interromper diante de recusa ou desconforto.</span></label><p class="form-error" id="record-error" role="alert"></p><button class="button primary full" data-action="record-start">${icon('mic')} Ativar gravador local</button><button class="text-button" data-action="close-modal">Continuar só com observações</button>`);
};
beginRecording = async button => {
  if (!$('#consent').checked) { $('#record-error').textContent='Confirme a autorização antes de gravar.'; return; }
  button.disabled = true;
  const session = state.session;
  try {
    stopMusic(); state.youtube = null;
    if (capture) discardCapture();
    const media = await navigator.mediaDevices.getUserMedia({audio:true});
    if (!$('#modal').open || state.session !== session) { media.getTracks().forEach(t=>t.stop()); return; }
    stream=media;
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = () => {}; // Raw visit audio never retained or uploaded.
    recorder.start(1000);
    session.recording = session.recorded = true;
    session.speechStatus = 'Gravador local ativo. Sem transcrição ou interpretação automática. Marque os sinais observados.';
    stream.getTracks().forEach(track=>track.onended=()=>stopRecording().then(render));
    closeModal(); render();
  } catch(error) {
    await stopRecording();
    if ($('#record-error')) $('#record-error').textContent=error.name==='NotAllowedError'?'Microfone não autorizado. Continue com observações.':'Gravador indisponível neste navegador. Continue com observações.';
    button.disabled=false;
  }
};

function songForm(candidate={}) {
  return `<form id="song-form"><label class="field-label">Nome da música<input name="title" required maxlength="120" value="${esc(candidate.title||'')}" placeholder="Qual música a família reconheceu?"></label><label class="field-label">Artista ou versão<input name="artist" maxlength="120" value="${esc(candidate.artist||'')}"></label><label class="field-label">Link do vídeo no YouTube<input name="url" type="url" required maxlength="600" value="${esc(candidate.url||'')}" placeholder="https://www.youtube.com/watch?v=…"></label><label class="field-label">Uma história que vem junto<textarea name="context" maxlength="1800" rows="3" placeholder="Onde tocava? Quem estava junto?">${esc(candidate.context||'')}</textarea></label><p class="small muted">Confirme o título, a versão e se ela faz sentido para esta pessoa. Nada será adicionado automaticamente.</p><p id="song-error" class="form-error" role="alert"></p><button class="button primary full" type="submit">${icon('check')} Confirmar na playlist</button></form>`;
}

// Short singing clips stay only in this tab, with a strict time and size bound.
let capture = null, captureStream = null, captureChunks = [], captureBlob = null;
let captureTimer = null, captureUrl = null, captureGeneration = 0;
let identificationController = null, candidates = [];

function discardCapture() {
  captureGeneration++;
  clearTimeout(captureTimer); captureTimer=null;
  if (capture) { capture.ondataavailable=null;capture.onstop=null;if(capture.state!=='inactive')capture.stop();capture=null; }
  captureStream?.getTracks().forEach(t=>t.stop());captureStream=null;
  captureChunks=[];captureBlob=null;
  if (captureUrl) URL.revokeObjectURL(captureUrl);captureUrl=null;
  identificationController?.abort();identificationController=null;
}
function identifyDialog() {
  discardCapture();
  if(state.session?.recording) {toast('Pare a gravação da visita antes de gravar uma música.');return;}
  openModal('Que música chegou por aí?', `<p>Um pedacinho já pode dar uma pista. Sem corrigir nem pedir para repetir se a pessoa não quiser.</p><label class="checkbox"><input id="sing-consent" type="checkbox"><span>Tenho a autorização das pessoas presentes e do responsável quando aplicável. A pessoa que canta concorda e está confortável.</span></label><div class="sing-recorder"><span class="icon-tile peach">${icon('mic')}</span><p id="sing-status" role="status">Até 15 segundos. O áudio não é salvo.</p><button class="button primary" data-action="sing-start">${icon('mic')} Gravar canto ou cantarolar</button><button class="button secondary" data-action="sing-stop" hidden>Parar gravação</button><audio id="sing-playback" controls hidden></audio></div><p class="small muted">${state.recognition?'Hermes está conectado. Você decide se quer enviar este trecho.':'Hermes ainda não conectado. Você pode ouvir o trecho neste aparelho e buscar pelo título, trecho ou lembrança da família.'}</p>${state.recognition?'<label class="checkbox"><input id="send-consent" type="checkbox"><span>Autorizo enviar só este trecho ao agente Hermes para sugerir músicas, sem armazenamento nem treinamento.</span></label><button class="button secondary full" data-action="sing-identify">Buscar com Hermes e descartar áudio</button>':''}<div id="recognition-results"></div><hr><label class="field-label">Uma pista que a família reconhece<input id="song-query" maxlength="120" placeholder="Um título, artista ou trecho lembrado"></label><button class="text-button" data-action="song-search">Buscar na playlist ou no YouTube ${icon('arrow')}</button><div id="manual-results"></div><button class="text-button" data-action="sing-discard">Descartar trecho e fechar</button>`);
}
async function startSinging() {
  if (!$('#sing-consent')?.checked) {toast('Confirme a autorização antes de gravar.');return;}
  discardCapture();stopMusic();state.youtube=null;
  document.querySelector('#youtube-frame')?.remove();
  const generation=captureGeneration;
  try {
    const media = await navigator.mediaDevices.getUserMedia({audio:true});
    if (!$('#modal').open || generation!==captureGeneration) {media.getTracks().forEach(t=>t.stop());return;}
    captureStream=media;
    capture=new MediaRecorder(media);
    capture.ondataavailable=e=>{
      if(e.data.size)captureChunks.push(e.data);
      if(captureChunks.reduce((sum,chunk)=>sum+chunk.size,0)>2*1024*1024){discardCapture();toast('Trecho muito grande; grave menos tempo.');}
    };
    capture.onstop=()=>{
      if(generation!==captureGeneration)return;
      captureStream?.getTracks().forEach(t=>t.stop());captureStream=null;
      captureBlob=new Blob(captureChunks,{type:capture.mimeType});captureChunks=[];capture=null;
      if(!captureBlob.size){toast('Nenhum áudio capturado.');return;}
      captureUrl=URL.createObjectURL(captureBlob);
      const playback=$('#sing-playback');if(playback){playback.src=captureUrl;playback.hidden=false;}
      if($('#sing-status'))$('#sing-status').textContent='Trecho pronto. Confira ou descarte; ele sai da memória ao fechar.';
      document.querySelector('[data-action="sing-stop"]')?.setAttribute('hidden','');
      const start=document.querySelector('[data-action="sing-start"]');if(start){start.hidden=false;start.disabled=false;}
    };
    capture.start(500);
    $('#sing-status').textContent='Gravando… pode parar quando quiser. Limite de 15 segundos.';
    document.querySelector('[data-action="sing-start"]').hidden=true;
    document.querySelector('[data-action="sing-stop"]').hidden=false;
    captureTimer=setTimeout(()=>{if(capture?.state==='recording')capture.stop();},15000);
    media.getTracks().forEach(track=>track.onended=()=>{if(capture?.state==='recording')capture.stop();});
  } catch(error) {discardCapture();toast(error.name==='NotAllowedError'?'Microfone não autorizado. Use uma pista escrita.':'Não foi possível gravar aqui. Use uma pista escrita.');}
}
async function identifySinging(button) {
  if(!captureBlob || capture){toast('Grave e pare o trecho antes de buscar.');return;}
  if(!$('#send-consent')?.checked){toast('Autorize o envio específico ao Hermes.');return;}
  const clip=captureBlob;
  const generation=captureGeneration;
  button.disabled=true;
  $('#recognition-results').innerHTML='<p role="status">Buscando pistas com Hermes…</p>';
  identificationController=new AbortController();
  const controller=identificationController;
  const timeout=setTimeout(()=>controller.abort(),30000);
  try {
    const response=await fetch(`/api/workspace/${state.owner}/identify`,{method:'POST',headers:{'Content-Type':clip.type,'X-Audio-Consent':'yes'},body:clip,signal:controller.signal});
    const result=await response.json();
    if(generation!==captureGeneration)return;
    if(!response.ok)throw new Error(result.error || 'Não foi possível identificar.');
    candidates=result.candidates||[];
    if($('#recognition-results'))$('#recognition-results').innerHTML=candidates.length?`<h3>Alguma destas faz sentido?</h3><p class="small muted">São pistas, não certezas. Confirme com a família.</p>${candidates.map((c,i)=>`<div class="candidate"><strong>${esc(c.title)}</strong><p>${esc(c.artist)}</p><small>${esc(c.evidence)}</small><button class="button secondary" data-action="candidate" data-id="${i}">É essa</button></div>`).join('')}`:'<p>Nenhuma pista confiável. Tudo bem; tente uma lembrança escrita, sem insistir no canto.</p>';
  } catch(error) {if(generation===captureGeneration && $('#recognition-results'))$('#recognition-results').textContent=error.name==='AbortError'?'Busca interrompida. Use uma pista escrita.':error.message;}
  finally {clearTimeout(timeout);if(generation===captureGeneration){discardCapture();if($('#sing-playback')){$('#sing-playback').removeAttribute('src');$('#sing-playback').hidden=true;}button.disabled=false;if($('#sing-status'))$('#sing-status').textContent='Áudio descartado. Nenhuma música entra sem confirmação.';}}
}
function manualSearch() {
  const query=$('#song-query').value.trim();
  if(!query){toast('Escreva uma pista primeiro.');return;}
  const normalized=query.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const matches=state.playlist.filter(s=>(s.title+' '+s.artist).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().includes(normalized));
  $('#manual-results').innerHTML=`${matches.length?'<h3>Já está na playlist</h3>'+matches.map(s=>`<p>${esc(s.title)} — ${esc(s.artist)}</p>`).join(''):'<p>Ainda não encontramos esse título na playlist.</p>'}<a class="button secondary" href="https://www.youtube.com/results?search_query=${encodeURIComponent(query+' música')}" target="_blank" rel="noopener noreferrer">Procurar no YouTube ${icon('arrow')}</a><p class="small muted">Busca por texto, não reconhecimento do áudio. Confira a versão e cole o link ao voltar.</p><button class="button primary" data-action="manual-add">Já reconheci: adicionar música</button>`;
}

// Additive actions; capture before the original handler only for replaced actions.
document.addEventListener('click', async event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  const action=button.dataset.action,id=button.dataset.id;
  const handled=new Set(['youtube','youtube-stop','identify','song-new','song-remove','song-remove-confirm','sing-start','sing-stop','sing-identify','sing-discard','song-search','manual-add','candidate','owner-link','invite-rotate','rotate-confirm','workspace-delete','workspace-delete-confirm','report-sync','delete-confirm']);
  if(action==='finish') {
    event.stopImmediatePropagation();
    openModal('Encerrar este encontro?', '<p>O microfone será desligado e o áudio bruto descartado. O relato vem só das suas marcações e notas.</p><label class="checkbox"><input type="checkbox" id="save-consent"><span>Autorizo guardar as observações no espaço privado para continuar em outros aparelhos. Caso contrário, ficam só neste aparelho.</span></label><div class="modal-actions"><button class="button secondary" data-action="close-modal">Continuar visita</button><button class="button primary" data-action="finish-confirm">Encerrar e ver relato</button></div>');
    return;
  }
  if(!handled.has(action))return;
  event.stopImmediatePropagation();
  try {
    if(action==='youtube') {
      if(capture || state.session?.recording){toast('Pare a gravação antes de abrir o player.');return;}
      stopMusic();state.youtube=id;
      if(state.session)state.session.events.push({at:elapsed(),text:'Visitante abriu o player do YouTube: '+(state.playlist.find(s=>s.video===id)?.title||'vídeo')+'; reprodução não verificada.',song:''});
      render();
      const frame=document.querySelector('#youtube-frame');
      frame?.scrollIntoView({behavior:'smooth',block:'center'});
    }
    else if(action==='youtube-stop'){state.youtube=null;render();}
    else if(action==='identify')identifyDialog();
    else if(action==='song-new')openModal('Uma música para ouvir juntos',songForm());
    else if(action==='song-remove')openModal('Retirar esta música?',`<p>Ela sai da playlist deste espaço. As memórias e relatos continuam guardados.</p><button class="button primary" data-action="song-remove-confirm" data-id="${esc(id)}">Retirar da playlist</button>`);
    else if(action==='song-remove-confirm'){await workspaceAction('song-delete',{id});closeModal();await refresh();}
    else if(action==='sing-start')await startSinging();
    else if(action==='sing-stop'){clearTimeout(captureTimer);if(capture?.state==='recording')capture.stop();}
    else if(action==='sing-identify')await identifySinging(button);
    else if(action==='sing-discard'){discardCapture();closeModal();}
    else if(action==='song-search')manualSearch();
    else if(action==='manual-add'){const title=$('#song-query').value.trim();discardCapture();$('#modal').innerHTML=`<div class="modal-heading"><h2 id="modal-title">Confirmar uma música</h2><button class="icon-button" data-action="close-modal" aria-label="Fechar">${icon('close')}</button></div>${songForm({title})}`;}
    else if(action==='candidate'){
      const candidate=candidates[Number(id)];if(!candidate)return;
      discardCapture();
      // Single-tap confirmation when Hermes supplies a valid YouTube link.
      if(candidate.url && /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(candidate.url)){
        await workspaceAction('song-add',{...candidate,context:'Reconhecida com apoio do Hermes e confirmada pela família.'});
        closeModal();await refresh();toast('Música confirmada na playlist.');
      } else {$('#modal').innerHTML=`<div class="modal-heading"><h2 id="modal-title">Escolha a versão no YouTube</h2><button class="icon-button" data-action="close-modal" aria-label="Fechar">${icon('close')}</button></div>${songForm(candidate)}`;}
    }
    else if(action==='owner-link')openModal('Acesso privado: guarde com cuidado',`<p>Quem tiver este link pode organizar músicas, ler relatos e excluir dados. Ele não é o convite para contribuir.</p><label class="field-label">Seu link privado<input id="owner-access" readonly value="${esc(location.origin+'/#acesso='+state.owner)}"></label><p class="small muted">Copie e abra no outro aparelho. Nesta hospedagem, é necessário acesso ao Devin App.</p>`);
    else if(action==='invite-rotate')openModal('Trocar o convite da família?', '<p>O convite antigo deixa de funcionar. As contribuições que já chegaram continuam guardadas.</p><button class="button primary" data-action="rotate-confirm">Revogar antigo e criar novo</button>');
    else if(action==='rotate-confirm'){await workspaceAction('invite-rotate');closeModal();await refresh();toast('Convite antigo revogado. Copie o novo link.');}
    else if(action==='workspace-delete')openModal('Excluir todo este espaço?', '<p>Playlist, memórias enviadas e relatos salvos serão removidos do servidor. Cópias baixadas e dados em outros aparelhos não podem ser apagados à distância.</p><button class="button primary" data-action="workspace-delete-confirm">Excluir definitivamente</button>');
    else if(action==='workspace-delete-confirm'){await workspaceAction('workspace-delete');localStorage.removeItem(reportKey());localStorage.removeItem('entre-notas-owner');location.replace('/');}
    else if(action==='report-sync')openModal('Guardar este relato?', '<p>As observações ficarão no servidor e serão acessíveis por quem tem o link privado de organização. Nenhum áudio ou transcrição é enviado.</p><button class="button primary" data-action="save-report-confirm">Autorizo guardar o relato</button>');
    else if(action==='delete-confirm'){
      const report=state.reports.find(r=>r.id===id);
      if(report?.synced)await workspaceAction('report-delete',{id});
      state.reports=state.reports.filter(r=>r.id!==id);storageSet(reportKey(), storageGet(reportKey(),[]).filter(r=>r.id!==id));closeModal();render();toast('Relato excluído.');
    }
  } catch(error){toast(error.message || 'Não foi possível concluir. Tente novamente.');}
}, true);
document.addEventListener('click',async event=>{
  if(event.target.closest('[data-action="save-report-confirm"]')){closeModal();await saveReport(state.report);}
});
document.addEventListener('submit',async event=>{
  if(event.target.id!=='song-form')return;
  event.preventDefault();
  const button=event.target.querySelector('button[type="submit"]');button.disabled=true;
  try {await workspaceAction('song-add',Object.fromEntries(new FormData(event.target)));closeModal();await refresh();toast('Música confirmada. A família pode ouvir junta.');}
  catch(error){if($('#song-error'))$('#song-error').textContent=error.message;button.disabled=false;}
});
document.querySelector('#modal').addEventListener('close',discardCapture);
window.addEventListener('pagehide',discardCapture);
window.addEventListener('hashchange',()=>{if(state.route!=='visita'&&state.route!=='musicas'){state.youtube=null;document.querySelector('#youtube-frame')?.remove();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){discardCapture();if(state.session?.recording)stopRecording().then(render);}});

initialize();
