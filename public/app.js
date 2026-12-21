'use strict';

const $ = (selector) => document.querySelector(selector);
const esc = (text = '') => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons = {
  home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  music:'M9 18V5l12-2v13M9 8l12-2M9 18c0 3-6 4-6 1s6-4 6-1Zm12-2c0 3-6 4-6 1s6-4 6-1Z',
  heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
  people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  report:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Zm0 0v6h6M8 13h8M8 17h5',
  arrow:'M5 12h14m-6-6 6 6-6 6',
  play:'m9 5 11 7-11 7Z', pause:'M8 5v14M16 5v14',
  mic:'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8',
  check:'m5 12 4 4L19 6', plus:'M12 5v14M5 12h14', close:'m6 6 12 12M6 18 18 6',
  leaf:'M20 4C6 2 2 12 8 17s14-2 12-13ZM5 21l11-12',
  copy:'M8 8h12v13H8ZM4 16H2V2h13v2', clock:'M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  back:'m14 6-6 6 6 6', link:'m10 13 4-4M8 16l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m2 1 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',
};
const icon = (name, cls='') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name] || icons.heart}"/></svg>`;
const songs = [
  {id:'ciranda',name:'Ciranda, cirandinha',tag:'Rodas de infância',color:'sage',description:'Uma roda, muitas histórias.',notes:[67,67,69,67,64,67,65,65,64,62,62,64,65,69,67,67,65,64,62,60], prompt:'“Eu gostava de brincar de roda. Vou cantarolar um pedacinho com você.”'},
  {id:'peixe',name:'Peixe vivo',tag:'Encontros em família',color:'peach',description:'Para ouvir bem pertinho.',notes:[60,64,67,67,69,67,65,64,62,62,65,69,69,71,69,67,65,64,67,72,72,71,69,67,65,64,62,60],prompt:'“Essa melodia me lembra os encontros de domingo. Gosto de estar aqui com você.”'},
  {id:'alecrim',name:'Alecrim dourado',tag:'Quintal e natureza',color:'sand',description:'Um convite para ir devagar.',notes:[67,64,65,67,67,67,69,67,65,64,62,64,65,65,65,67,65,64,62,60],prompt:'“O cheiro de alecrim me lembra um quintal. Podemos só ouvir um pouquinho.”'},
  {id:'balao',name:'Cai, cai, balão',tag:'Festas de São João',color:'lilac',description:'Um pedacinho de festa junina.',notes:[67,64,64,65,62,62,60,62,64,65,67,67,67,67,64,64,65,62,62,60,64,67,67,60],prompt:'“Eu lembro das bandeirinhas de São João. Que bom dividir essa música com você.”'},
];
const seeds = [
  {id:'seed1',year:'1958',title:'O quintal da casa de infância',memory:'Graciosa brincava de roda com as irmãs, perto da mangueira. O cheiro de bolo vinha da cozinha.',author:'Helena',relation:'irmã',song:'Ciranda, cirandinha',color:'sage',songId:'ciranda',label:'Infância'},
  {id:'seed2',year:'1972',title:'Os domingos com Antônio',memory:'Depois do almoço em família, Antônio pegava o violão. Graciosa acompanhava baixinho, sentada na varanda.',author:'Marina',relation:'filha',song:'Peixe vivo',color:'peach',songId:'peixe',label:'Família'},
  {id:'seed3',year:'1986',title:'São João no sítio',memory:'Bandeirinhas no terreiro, milho na panela e todos os primos reunidos. Graciosa ajudava a preparar a festa.',author:'Marina',relation:'filha',song:'Cai, cai, balão',color:'sand',songId:'balao',label:'Celebrações'},
];
const signals = ['Acompanhou a melodia','Trouxe uma lembrança','Continuou a conversa','Preferiu uma pausa'];
let state = {route:'inicio',owner:'',share:'',contributions:[],session:null,selected:'ciranda',playing:false,focus:false,report:null,reports:[],filter:'Todas'};
let audio = null, outputGain = null, activeNodes = [], playbackGeneration = 0, recorder = null, stream = null, speech = null, clockTimer = null, toastTimer;

async function api(path, body) {
  const response = await fetch(path, body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Não foi possível concluir. Tente novamente.');
  return result;
}
function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),4500); }
function storageGet(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function storageSet(key, value) { try { localStorage.setItem(key,JSON.stringify(value)); } catch { toast('O navegador não conseguiu guardar os dados. Não feche esta página.'); } }
const reportKey = () => 'entre-notas-reports-' + state.owner;
const currentSong = () => songs.find(s=>s.id===state.selected) || songs[0];
const observedSong = () => state.playing ? currentSong().name : '';
const elapsed = () => state.session ? Math.floor((Date.now()-state.session.started)/1000) : 0;
const duration = n => `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
const memories = () => [...seeds, ...state.contributions.map(c=>({...c,title:c.song,label:'Da família',color:'lilac',songId:songs.find(s=>s.name.toLowerCase()===c.song.toLowerCase())?.id}))].sort((a,b)=>(a.year || '9999').localeCompare(b.year || '9999'));
const sectionTitle = (eyebrow,title,subtitle,extra='') => `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="muted">${subtitle}</p></div>${extra}</div>`;
const navItems = [['inicio','home','Nosso espaço','Início'],['memorias','heart','Linha do tempo','Memórias'],['familia','people','Nossa família','Família'],['relatorios','report','Depois da visita','Relatos']];
const brand = (href='#inicio', extra='') => `<a class="brand ${extra}" href="${href}" aria-label="Lembra Comigo — início"><img class="brand-wordmark" src="/logo-light.png" width="1645" height="288" alt="Lembra Comigo"><img class="brand-symbol" src="/icon.svg" width="44" height="44" alt=""></a>`;

function shell(content) {
  return `<aside class="sidebar">${brand()}<div class="sidebar-label">UM ESPAÇO PARA CONECTAR</div><nav aria-label="Principal">${navItems.map(([id,i,label,shortLabel])=>`<a href="#${id}" class="nav-item ${state.route===id?'active':''}" ${state.route===id?'aria-current="page"':''} aria-label="${label}">${icon(i)}<span class="nav-label-full">${label}</span><span class="nav-label-short">${shortLabel||label}</span>${id==='familia'&&state.contributions.length?`<span class="nav-count">${state.contributions.length}</span>`:''}</a>`).join('')}</nav><div class="side-note">${icon('leaf')}<p>Não é sobre lembrar tudo.<br><strong>É sobre sentir-se junto.</strong></p></div><div class="profile"><div class="avatar">G</div><div><strong>Dona Graciosa</strong><small>Família de demonstração</small></div></div></aside><div class="main-wrap"><header class="topbar"><span class="topbar-message">${icon('leaf')} Cada encontro tem seu tempo</span>${brand('#inicio','mobile-brand')}<span class="demo-label">Demo · dados fictícios</span></header><main id="main" tabindex="-1">${content}</main><footer>Feito para aproximar, não para avaliar. <a href="https://app.devin.ai/sessions/00194b655203485bb28b978f7d77497a" target="_blank" rel="noopener noreferrer">Pedir uma mudança ${icon('arrow')}</a></footer></div>`;
}
function artwork() {
  return `<svg class="hero-art" viewBox="0 0 350 270" role="img" aria-label="Ilustração de um disco de vinil, folhas e duas notas musicais"><path d="M24 224h308" class="art-line"/><ellipse cx="186" cy="235" rx="119" ry="9" class="art-shadow"/><rect x="51" y="45" width="195" height="185" rx="10" class="art-sleeve"/><path d="M69 64h96M69 70h69" class="art-line"/><circle cx="210" cy="142" r="93" class="art-record"/><circle cx="210" cy="142" r="80" class="art-groove"/><circle cx="210" cy="142" r="68" class="art-groove"/><circle cx="210" cy="142" r="56" class="art-groove"/><circle cx="210" cy="142" r="33" class="art-label"/><circle cx="210" cy="142" r="6" class="art-record"/><path d="M212 137v15m0-18 10-3v17m-10 3c-9-4-10 7-3 5m13-9c-9-4-10 7-3 5" class="art-note"/><path d="M52 224C49 180 58 156 35 123m15 62C19 178 17 161 20 154c23 2 34 17 30 31Zm-3-28c24-8 31-23 25-35-21 7-29 22-25 35ZM38 130c-25-7-26-23-22-33 21 4 26 19 22 33Z" class="art-plant"/><path d="m295 44 9-3v22m-9-18v21m0-3c-10-5-12 8-3 6m12-9c-10-5-12 8-3 6M90 110v23m0-23 12 4m-12 16c-12-5-15 11-4 9" class="art-float"/></svg>`;
}
function home() {
  const date = new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long'}).format(new Date());
  return `${sectionTitle(esc(date),'Um tempo para estar junto.','Olá, que bom ter você por aqui. Como vai ser o encontro de hoje?')}<section class="hero"><div class="hero-copy"><p class="eyebrow">MÚSICA, MEMÓRIA E PRESENÇA</p><h2>Algumas conexões<br>não precisam<br>de palavras.</h2><p>Uma melodia conhecida. Uma história de família.<br>Um convite para estar perto, sem cobrar lembranças.</p><button class="button primary" data-action="start">${icon('play')} ${state.session?'Voltar à visita':'Começar uma visita'} ${icon('arrow')}</button><small>Em dupla · sem testes, sem acertos ou erros</small></div>${artwork()}</section><div class="section-header"><div><h2>Um encontro, no seu ritmo</h2><p class="muted">Pequenos caminhos para criar proximidade.</p></div><span class="handwritten">O importante é a presença.</span></div><div class="path-grid"><a href="#memorias" class="path-card"><span class="icon-tile peach">${icon('heart')}</span><h3>Uma vida de histórias</h3><p>Pessoas, lugares e momentos que ajudam a começar uma conversa.</p><span>Explorar linha do tempo ${icon('arrow')}</span></a><a href="#familia" class="path-card"><span class="icon-tile sage">${icon('people')}</span><h3>Memórias feitas a muitas mãos</h3><p>Convide a família a trazer músicas e histórias que só ela conhece.</p><span>Reunir a família ${icon('arrow')}</span></a><a href="#relatorios" class="path-card"><span class="icon-tile sand">${icon('report')}</span><h3>Levar o encontro adiante</h3><p>Guarde o que aconteceu e encontre pistas para a próxima visita.</p><span>Ver registros da visita ${icon('arrow')}</span></a></div><div class="section-header"><div><h2>Uma melodia para começar</h2><p class="muted">Cantigas brasileiras, só com a melodia. Ouçam juntos.</p></div><button class="text-button" data-action="start">Ver repertório ${icon('arrow')}</button></div><div class="song-grid">${songs.slice(0,3).map(songCard).join('')}</div><div class="gentle-note">${icon('leaf')}<div><strong>Não precisa perguntar “você se lembra?”.</strong><p>Conte uma lembrança sua. Convide, espere e acompanhe o que vier — inclusive o silêncio.</p></div></div>`;
}
function songCard(song) { return `<button class="song-card ${song.color}" data-action="preview" data-id="${song.id}" aria-label="Ouvir ${song.name}"><span class="mini-record">${icon('music')}</span><span class="song-copy"><small>${song.tag}</small><strong>${song.name}</strong><span>Melodia instrumental · tradicional</span></span><span class="round-play">${icon(state.playing&&state.selected===song.id?'pause':'play')}</span></button>`; }
function timeline() {
  const list = memories().filter(m=>state.filter==='Todas'||(state.filter==='Da família'? !String(m.id).startsWith('seed'):m.label===state.filter));
  return `${sectionTitle('A HISTÓRIA CONTINUA','Uma vida, muitos encontros.','Não é uma prova de memória. É um jeito de encontrar assuntos que aproximam.',`<button class="button primary" data-action="contribute">${icon('plus')} Adicionar memória</button>`)}<div class="info-strip">${icon('heart')}<p>Conheça a história antes da visita. Durante o encontro, siga o caminho que fizer sentido.</p></div><div class="filters" role="group" aria-label="Filtrar memórias">${['Todas','Infância','Família','Celebrações','Da família'].map(f=>`<button class="filter ${state.filter===f?'selected':''}" data-action="filter" data-id="${f}" aria-pressed="${state.filter===f}">${f}</button>`).join('')}</div><div class="timeline">${list.length?list.map(m=>`<article class="memory"><div class="year">${esc(m.year || 'Sem data')}<span></span></div><div class="memory-card"><div class="memory-top"><span class="memory-category ${m.color}">${esc(m.label)}</span><small>${String(m.id).startsWith('seed')?'Exemplo fictício':`Enviada por ${esc(m.author)}`}</small></div><h2>${esc(m.title)}</h2><p>${esc(m.memory)}</p><div class="memory-bottom"><span>${icon('music')} ${esc(m.song)}</span><button class="text-button" data-action="visit-memory" data-id="${esc(String(m.id))}">Levar memória para a visita ${icon('arrow')}</button></div><details><summary>Um caminho para o visitante</summary><div class="playbook"><strong>Compartilhe, em vez de perguntar.</strong><p>“Essa história ${m.year?`de ${esc(m.year)} `:''}me fez pensar na nossa família. Gosto de ouvir sobre esses momentos.”</p><p>Espere sem completar a resposta. Se houver desconforto, mude de assunto ou faça uma pausa. Não corrija datas ou nomes.</p></div></details></div></article>`).join(''):'<div class="empty">Ainda não há memórias aqui. Convide alguém da família para começar.</div>'}</div>`;
}
function family() {
  const link = `${location.origin}/familia/${state.share}`;
  return `${sectionTitle('UMA REDE DE AFETO','Cada pessoa guarda um pedacinho.','Reúna as músicas e histórias que fazem parte da vida de Dona Graciosa.')}<section class="invite-card"><span class="icon-tile sage">${icon('people')}</span><div><h2>Convide a família para essa história</h2><p>Envie o link. Cada pessoa pode sugerir uma música e contar uma memória, sem cadastro no produto.</p><div class="share-row"><input aria-label="Link colaborativo da família" readonly value="${esc(link)}"><button class="button primary" data-action="copy">${icon('copy')} Copiar link</button></div><p class="small muted">Nesta hospedagem, o familiar também precisa ter acesso ao Devin App. O link não expõe gravações ou relatórios. Não envie dados reais nesta demo.</p></div></section><div class="section-header"><div><h2>O que a família trouxe</h2><p class="muted">As contribuições aparecem aqui e na linha do tempo.</p></div><button class="button secondary" data-action="refresh">Atualizar</button></div><div class="family-grid">${state.contributions.map(c=>`<article class="contribution-card"><div class="contributor"><span class="avatar small-avatar">${esc(c.author.slice(0,1))}</span><div><strong>${esc(c.author)}</strong><small>${esc(c.relation || 'Família')}${c.year?' · '+esc(c.year):''}</small></div></div><h3>${icon('music')} ${esc(c.song)}</h3>${c.artist?`<p class="muted">${esc(c.artist)}</p>`:''}<blockquote>${esc(c.memory)}</blockquote>${c.url?`<a class="text-button" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Abrir referência musical ${icon('arrow')}</a>`:''}</article>`).join('') || '<div class="empty wide">'+icon('people')+'<h3>A próxima memória pode vir de alguém da família.</h3><p>Copie o link acima ou experimente enviar uma contribuição.</p><button class="button secondary" data-action="contribute">Experimentar o formulário</button></div>'}</div><div class="gentle-note">${icon('leaf')}<div><strong>Não precisa ter a música “certa”.</strong><p>Vale uma festa, um lugar, uma pessoa ou um costume. O contexto também ajuda a criar conexão.</p></div></div>`;
}
function memoryContext() {
  const memory=memories().find(item=>String(item.id)===String(state.session?.memoryId));
  if(!memory)return '';
  return `<section class="support-card"><p class="eyebrow">UMA HISTÓRIA PARA LEVAR JUNTO</p><h2>${esc(memory.title)}</h2><blockquote>${esc(memory.memory)}</blockquote><p class="small muted">Revise se este tema faz sentido hoje. Você pode só compartilhar uma lembrança sua e acolher o silêncio, sem pedir nomes ou datas.</p>${!memory.songId?'<p class="small muted">A música sugerida ainda não está entre as melodias tocáveis da demo. A história pode acompanhar a conversa, sem reprodução automática.</p>':''}${memory.url?`<a class="text-button" href="${esc(memory.url)}" target="_blank" rel="noopener noreferrer">Abrir referência musical ${icon('arrow')}</a>`:''}</section>`;
}
function preparation() {
  const previous=state.reports[0];
  if(!previous)return '';
  const hint=EntreNotasModel.evidenceHints(previous.events)[0];
  return `<section class="support-card"><p class="eyebrow">UMA PISTA DO ENCONTRO ANTERIOR</p><h2>Um começo possível, não uma expectativa</h2><p class="small muted">${esc(hint)}</p>${previous.songs.length?`<p class="small muted">Vocês ouviram: ${previous.songs.map(esc).join(' · ')}.</p>`:''}${previous.pause?'<p class="small muted">Houve uma pausa registrada. Ofereça intervalos e respeite a vontade de continuar ou não.</p>':''}</section>`;
}
function visit() {
  if (!state.session) return `<div class="empty"><h1>Um encontro no seu ritmo.</h1><p>Prepare um lugar tranquilo e um volume confortável.</p><button class="button primary" data-action="start">Começar visita</button></div>`;
  const song = currentSong(), session = state.session;
  return `<div class="visit-head"><div><p class="eyebrow">AGORA, SÓ VOCÊS</p><h1>Um encontro com Dona Graciosa</h1><p class="muted">Sem pressa para falar. Sem obrigação de lembrar.</p></div><div class="visit-actions"><button class="button secondary" data-action="focus">${state.focus?'Mostrar apoio':'Modo presença'}</button><button class="text-button" data-action="finish">Encerrar visita ${icon('arrow')}</button></div></div><div class="visit-layout ${state.focus?'presence':''}"><section class="player-panel"><span class="eyebrow">UMA MELODIA PARA COMPARTILHAR</span><div class="large-record ${state.playing?'spinning':''}"><div class="record-center">${icon('music')}</div></div><h2>${song.name}</h2><p>Cantiga tradicional brasileira · sem letra</p><div class="player-actions"><button class="button secondary" data-action="previous" aria-label="Melodia anterior">${icon('back')}</button><button class="button primary large" data-action="play">${icon(state.playing?'pause':'play')} ${state.playing?'Pausar melodia':state.paused?'Retomar melodia':'Ouvir juntos'}</button><button class="button secondary" data-action="next" aria-label="Próxima melodia">${icon('arrow')}</button></div><label class="volume">Volume confortável <input type="range" id="volume" min="0" max="60" value="${session.volume}" aria-label="Volume da melodia"></label><p class="player-footnote">Uma melodia sintetizada, não uma gravação comercial.<br>Se não fizer sentido hoje, tudo bem mudar ou pausar.</p><div class="track-list">${songs.map(s=>`<button class="track ${s.id===state.selected?'selected':''}" data-action="select-song" data-id="${s.id}" aria-pressed="${s.id===state.selected}">${icon('music')}<span>${s.name}</span>${s.id===state.selected?icon('check'):''}</button>`).join('')}</div></section><aside class="visit-support">${memoryContext()}${preparation()}<section class="support-card guide"><p class="eyebrow">SÓ PARA QUEM ACOMPANHA</p><h2>Um convite, não uma pergunta</h2><blockquote>${song.prompt}</blockquote><details><summary>Pequenos gestos que ajudam</summary><ul><li>Fique na altura do olhar e use um volume baixo.</li><li>Ofereça uma ideia por vez. Deixe tempo para a resposta.</li><li>Não peça para acertar nomes, datas ou letras.</li><li>Acompanhe o que surgir. Se houver desconforto, pare.</li></ul></details></section><section class="support-card"><div class="section-header compact"><h2>O que aconteceu?</h2><span class="subtle">Só fatos observados</span></div><div class="signal-grid">${signals.map((s,i)=>`<button class="signal" data-action="signal" data-id="${i}">${icon(i===3?'pause':i===0?'music':i===1?'heart':'people')}${s}<span>${session.events.filter(e=>e.signal===s).length||'+'}</span></button>`).join('')}</div><label class="field-label" for="visit-note">Uma frase, pessoa ou assunto que apareceu</label><textarea id="visit-note" rows="2" maxlength="1200" placeholder="Ex.: falou da irmã Helena e da casa com mangueira.">${esc(session.draft||'')}</textarea><button class="text-button" data-action="note">${icon('plus')} Guardar observação</button><p class="small muted" id="note-count">${session.events.length} ${session.events.length===1?'registro guardado':'registros guardados'} neste encontro</p></section><section class="support-card recording-card ${session.recording?'is-recording':''}"><div class="recording-title">${icon('mic')}<h2>${session.recording?'Microfone ativo':'Registrar a conversa'}</h2></div><p>${session.recording?'Áudio bruto descartado em memória. Você pode parar a qualquer momento.':'Opcional, com consentimento. O áudio bruto não é salvo. Você também pode usar só observações.'}</p><button class="button secondary full" data-action="record">${session.recording?icon('pause')+' Parar gravação':icon('mic')+' Configurar gravação'}</button><p class="small muted" id="speech-status">${esc(session.speechStatus || 'Relatório demonstrativo por evidências, sem análise de emoção.')}</p></section></aside></div>`;
}
function buildReport(session, example=false) {
  const events = session.events.map(e=>({...e}));
  const pause = events.filter(e=>e.signal===signals[3]);
  const insights = EntreNotasModel.evidenceHints(events);
  return {id:crypto.randomUUID(),date:new Date().toISOString(),seconds:Math.floor((Date.now()-session.started)/1000),events,transcript:session.transcript || '',songs:[...new Set(session.played)],recorded:!!session.recorded,example,insights,pause:pause.length>0};
}
function reportDetail(report) {
  return `<div class="report-detail"><button class="text-button" data-action="report-back">${icon('back')} Todos os registros</button><div class="section-header"><div><p class="eyebrow">${report.example?'EXEMPLO FICTÍCIO · NÃO É UMA VISITA REAL':'UM REGISTRO PARA CONTINUAR O VÍNCULO'}</p><h2>O que este encontro nos deixou</h2><p class="muted">${new Date(report.date).toLocaleDateString('pt-BR')} · ${duration(report.seconds)} de encontro</p></div><button class="button secondary" data-action="download">${icon('report')} Baixar relato</button></div><div class="info-strip">${icon('check')}<p>${report.recorded?'O áudio bruto foi descartado.':'Encontro registrado sem gravação de áudio.'} Este relato usa apenas evidências registradas, não interpreta emoções ou faz avaliação clínica.</p></div><div class="report-grid"><section class="support-card"><h3>Sinais observados no encontro</h3><p class="small muted">Marcações e anotações de quem acompanhou. Não são conclusões automáticas sobre a pessoa.</p>${report.events.length?`<ol class="evidence-list">${report.events.map(e=>`<li><time>${duration(e.at)}</time><div><strong>${esc(e.signal || 'Observação do visitante')}</strong>${e.text?`<p>${esc(e.text)}</p>`:''}<small>${e.song?`Durante ${esc(e.song)}`:'Sem contexto musical verificado.'}</small></div></li>`).join('')}</ol>`:'<p class="empty-inline">Nenhuma observação registrada. Não é possível concluir o que funcionou.</p>'}</section><section class="support-card"><h3>Pistas para o próximo encontro</h3><ul class="next-steps">${report.insights.map(t=>`<li>${esc(t)}</li>`).join('')}${report.pause?'<li>Houve uma pausa registrada. Ofereça intervalos e deixe a pessoa decidir se quer continuar.</li>':''}</ul><div class="music-summary">${icon('music')}<div><strong>Melodias que passaram por aqui</strong><p>${report.songs.length?report.songs.map(esc).join(' · '):'Nenhuma melodia reproduzida.'}</p></div></div></section></div>${report.transcript?`<section class="support-card transcript"><h3>Trechos transcritos pelo navegador</h3><p class="small muted">Podem conter erros. Falantes não identificados; não é possível atribuir estas frases à pessoa visitada. Revise antes de compartilhar.</p><blockquote>${esc(report.transcript)}</blockquote></section>`:''}<p class="small muted">Demo baseada em regras, sem IA generativa. O relatório fica apenas neste navegador. Use “Excluir” para removê-lo.</p></div>`;
}
function reports() {
  return `${sectionTitle('DEPOIS DA VISITA','O encontro continua no cuidado.','Um relato do que aconteceu. Pistas, não julgamentos, para estar perto de novo.')}${state.report?reportDetail(state.report):`<div class="reports-list">${state.reports.length?state.reports.map(r=>`<article class="report-row"><span class="icon-tile sage">${icon('report')}</span><div><h2>Encontro com Dona Graciosa</h2><p class="muted">${new Date(r.date).toLocaleDateString('pt-BR')} · ${duration(r.seconds)} · ${r.events.length} observações</p></div><button class="button secondary" data-action="report-open" data-id="${r.id}">Abrir relato ${icon('arrow')}</button><button class="text-button danger" data-action="report-delete" data-id="${r.id}">Excluir</button></article>`).join(''):`<section class="empty"><span class="icon-tile sage">${icon('report')}</span><h2>Cada encontro pode deixar uma pista.</h2><p>Ao encerrar uma visita, suas observações se transformam em um relato.<br>Você não precisa gravar para registrar o que aconteceu.</p><button class="button primary" data-action="start">Começar uma visita ${icon('arrow')}</button></section>`}</div><div class="example-link"><span class="muted">Quer conhecer o formato antes de começar?</span><button class="text-button" data-action="example">Ver um relato fictício ${icon('arrow')}</button></div>`}`;
}
function render() {
  if (location.pathname.startsWith('/familia/')) return;
  const routes={inicio:home,memorias:timeline,familia:family,relatorios:reports,visita:visit};
  $('#app').innerHTML=shell((routes[state.route]||home)());
  document.title=`${state.route==='visita'?'Em visita':state.route==='memorias'?'Linha do tempo':state.route==='familia'?'Nossa família':state.route==='relatorios'?'Depois da visita':'Nosso espaço'} · Lembra Comigo`;
}
function navigate(route) { if(location.hash===`#${route}`) { state.route=route;render(); } else location.hash=route; }
function openModal(title,body) { $('#modal').innerHTML=`<div class="modal-heading"><h2 id="modal-title">${title}</h2><button class="icon-button" data-action="close-modal" aria-label="Fechar">${icon('close')}</button></div>${body}`; $('#modal').showModal(); }
function closeModal() { $('#modal').close(); }
function startVisit(songId) {
  if(!state.session) { stopMusic();state.session={started:Date.now(),events:[],played:[],transcript:'',volume:30,recording:false,recorded:false,draft:''}; }
  if(songId) {stopMusic();state.selected=songId;}
  navigate('visita');
  if(!clockTimer) clockTimer=setInterval(()=>{if($('#visit-clock')) $('#visit-clock').textContent=duration(elapsed());},1000);
}
function stopMusic() {
  playbackGeneration++;activeNodes.forEach(n=>{try{n.stop();}catch{}});activeNodes=[];state.playing=false;state.paused=false;
  if(outputGain){outputGain.disconnect();outputGain=null;}
}
async function playMusic() {
  if(state.playing){await audio.suspend();state.playing=false;state.paused=true;render();return;}
  if(state.paused){await audio.resume();state.playing=true;state.paused=false;render();return;}
  const song=currentSong();
  const generation=++playbackGeneration;
  try {
    audio ||= new (window.AudioContext||window.webkitAudioContext)();
    await audio.resume();
    if(generation!==playbackGeneration)return;
    outputGain=audio.createGain();outputGain.gain.value=(state.session?.volume??30)/100;outputGain.connect(audio.destination);
    const notes=[...song.notes,...song.notes,...song.notes];
    const base=audio.currentTime+.05;
    notes.forEach((note,i)=>{
      const oscillator=audio.createOscillator(), gain=audio.createGain(), start=base+i*.5;
      oscillator.type='sine'; oscillator.frequency.value=440*2**((note-69)/12);
      const length=i===notes.length-1?1.2:.48;
      gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.22,start+.03);gain.gain.exponentialRampToValueAtTime(.0001,start+length);
      oscillator.connect(gain);gain.connect(outputGain);oscillator.start(start);oscillator.stop(start+length+.02);activeNodes.push(oscillator);
      if(i===notes.length-1)oscillator.onended=()=>{if(generation!==playbackGeneration)return;state.playing=false;state.paused=false;activeNodes=[];outputGain?.disconnect();outputGain=null;render();};
    });
    state.playing=true;if(state.session) state.session.played.push(song.name);render();
  } catch { toast('O áudio não está disponível neste navegador. Você pode cantarolar ou seguir com as memórias.'); }
}
let recordSetup, beginRecording; // Implemented by extensions.js without browser speech services.
async function stopRecording() {
  if(state.session) {state.session.recording=false;state.session.speechStatus='Microfone desligado. Áudio bruto descartado.';}
  if(speech){speech.onend=null;speech.onerror=null;speech.onresult=null;try{speech.stop();}catch{}speech=null;}
  if(recorder&&recorder.state!=='inactive') {const instance=recorder;await new Promise(resolve=>{instance.onstop=resolve;instance.stop();});}
  if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}recorder=null;
}
function addNote() {
  const text=($('#visit-note')?.value||state.session.draft||'').trim();
  if(!text) {toast('Escreva uma observação antes de guardar.');return false;}
  state.session.events.push({at:elapsed(),text,song:observedSong()});state.session.draft='';return true;
}
async function finishVisit() {
  if(!state.session)return;
  if(state.session.draft?.trim())addNote();
  stopMusic();await stopRecording();clearInterval(clockTimer);clockTimer=null;
  const report=buildReport(state.session);state.reports.unshift(report);state.reports=state.reports.slice(0,30);storageSet(reportKey(),state.reports);
  state.session=null;state.report=report;state.focus=false;navigate('relatorios');toast('Encontro encerrado. O relato está pronto; nenhum áudio foi guardado.');
}
function contributionForm() {
  return `<form id="family-form"><div class="form-grid"><label>Seu nome <span>*</span><input name="author" required maxlength="80" autocomplete="given-name" placeholder="Como a família chama você?"></label><label>Seu vínculo<input name="relation" maxlength="80" placeholder="Ex.: filha, irmã, neto"></label><label class="span-2">Uma música que faz parte dessa história <span>*</span><input name="song" required maxlength="120" placeholder="Ex.: Peixe vivo"></label><label>Artista ou versão<input name="artist" maxlength="120" placeholder="Se souber, conte aqui"></label><label>Ano aproximado<input name="year" inputmode="numeric" pattern="(18|19|20)[0-9]{2}" maxlength="4" placeholder="Ex.: 1972"></label><label class="span-2">Que memória vem com essa música? <span>*</span><textarea name="memory" required maxlength="1800" rows="4" placeholder="Onde tocava? Quem estava junto? Conte um detalhe que ajude a começar uma conversa."></textarea></label><label class="span-2">Link da música, se tiver<input name="url" type="url" maxlength="600" placeholder="https://…"><small>É só uma referência. Não precisamos de arquivo ou gravação.</small></label></div><p class="small muted">* Campos obrigatórios. Sua contribuição ficará visível para quem organiza esta família. Use apenas exemplos fictícios na demo.</p><p class="form-error" id="family-error" role="alert"></p><button class="button primary full" type="submit">${icon('heart')} Enviar minha contribuição</button></form>`;
}
async function familyPage() {
  const token=location.pathname.split('/')[2];
  $('#app').innerHTML=`<div class="family-page">${brand('/')}<main id="main"><p>Encontrando esta família…</p></main></div>`;
  try {
    const result=await api(`/api/family/${encodeURIComponent(token)}`);
    $('#main').innerHTML=`<div class="family-intro"><span class="icon-tile sage">${icon('people')}</span><p class="eyebrow">UM CONVITE DA FAMÍLIA</p><h1>Qual música faz você lembrar<br>de ${esc(result.name)}?</h1><p>Uma festa, um almoço de domingo, uma história de vocês.<br>O que você guarda pode se tornar um novo momento de conexão.</p></div><section class="family-form-card">${contributionForm()}</section><p class="family-page-footer">Sem cadastro no produto. Uma contribuição de cada vez, uma família mais perto.<br>Demo com dados fictícios · o acesso segue as permissões desta hospedagem.</p>`;
  } catch(error) { $('#main').innerHTML=`<div class="empty"><h1>Não encontramos este convite.</h1><p>${esc(error.message)} Confira se o link foi copiado inteiro ou peça para a pessoa da família enviar o convite novamente.</p><a class="button secondary" href="/">Voltar ao início</a></div>`; }
}
async function submitFamily(form) {
  const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent='Enviando…';
  const token=location.pathname.startsWith('/familia/')?location.pathname.split('/')[2]:state.share;
  try {
    await api(`/api/family/${encodeURIComponent(token)}/contributions`,Object.fromEntries(new FormData(form)));
    const success=`<div class="success"><span class="icon-tile sage">${icon('check')}</span><h2>Sua memória agora faz parte dessa história.</h2><p>A família já pode encontrar sua contribuição na linha do tempo.<br>Obrigada por ajudar a criar novos encontros.</p><button class="button secondary" data-action="another">Enviar outra lembrança</button></div>`;
    if(location.pathname.startsWith('/familia/'))$('.family-form-card').innerHTML=success;
    else {closeModal();await refresh();toast('Contribuição recebida e guardada para a família.');}
  } catch(error) {$('#family-error').textContent=error.message;button.disabled=false;button.innerHTML=icon('heart')+' Enviar minha contribuição';}
}
async function refresh() { const result=await api(`/api/workspace/${state.owner}`);state.share=result.share;state.contributions=result.contributions;render(); }
function downloadReport() {
  const r=state.report;
  const text=`LEMBRA COMIGO — ${r.example?'EXEMPLO FICTÍCIO':'RELATO DO ENCONTRO'}\n${new Date(r.date).toLocaleString('pt-BR')} · ${duration(r.seconds)}\n\nSINAIS OBSERVADOS\n${r.events.map(e=>`${duration(e.at)} — ${e.signal || 'Observação'}${e.text?': '+e.text:''}${e.song?' (durante '+e.song+')':' (sem contexto musical verificado)'}`).join('\n') || 'Nenhum sinal registrado.'}\n\nPISTAS PARA O PRÓXIMO ENCONTRO\n${r.insights.join('\n')}\n${r.pause?'Houve uma pausa registrada. Ofereça intervalos.':''}\n\nMELODIAS OUVIDAS\n${r.songs.join(', ')||'Nenhuma.'}\n\n${r.transcript?'TRANSCRIÇÃO DO NAVEGADOR (PODE CONTER ERROS; FALANTES NÃO IDENTIFICADOS)\n'+r.transcript+'\n\n':''}Relatório demonstrativo baseado em regras, não em IA generativa. Não interpreta emoções nem constitui avaliação clínica. Áudio bruto não armazenado.`;
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='lembra-comigo-relato.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  const action=button.dataset.action,id=button.dataset.id;
  try {
    if(action==='start')startVisit();
    else if(action==='visit-song')startVisit(id);
    else if(action==='visit-memory'){const memory=memories().find(item=>String(item.id)===id);if(memory){stopMusic();startVisit(memory.songId);state.session.memoryId=String(memory.id);render();}}
    else if(action==='preview'){if(state.selected!==id)stopMusic();state.selected=id;await playMusic();}
    else if(action==='play')await playMusic();
    else if(action==='select-song'){stopMusic();state.selected=id;render();}
    else if(action==='previous'||action==='next'){stopMusic();state.selected=songs[(songs.findIndex(s=>s.id===state.selected)+(action==='next'?1:songs.length-1))%songs.length].id;render();}
    else if(action==='focus'){state.focus=!state.focus;render();}
    else if(action==='signal'){state.session.events.push({at:elapsed(),signal:signals[Number(id)],song:observedSong()});render();toast('Sinal registrado: '+signals[Number(id)]+'.');}
    else if(action==='note'){if(addNote()){render();toast('Observação guardada.');}}
    else if(action==='record')recordSetup();
    else if(action==='record-start')await beginRecording(button);
    else if(action==='finish')openModal('Encerrar este encontro?',`<p>Suas marcações e notas formarão um relato. Se o microfone estiver ativo, ele será desligado e o áudio bruto descartado.</p><div class="modal-actions"><button class="button secondary" data-action="close-modal">Continuar visita</button><button class="button primary" data-action="finish-confirm">Encerrar e ver relato</button></div>`);
    else if(action==='finish-confirm'){closeModal();await finishVisit();}
    else if(action==='close-modal')closeModal();
    else if(action==='filter'){state.filter=id;render();}
    else if(action==='contribute')openModal('Uma lembrança para compartilhar',contributionForm());
    else if(action==='copy') {const text=`${location.origin}/familia/${state.share}`;try{await navigator.clipboard.writeText(text);toast('Link copiado. Compartilhe com familiares que têm acesso à demo.');}catch{const input=$('.share-row input');input.focus();input.select();toast('Selecione e copie o link acima.');}}
    else if(action==='refresh'){await refresh();toast('Contribuições atualizadas.');}
    else if(action==='another')$('.family-form-card').innerHTML=contributionForm();
    else if(action==='example'){state.report=buildReport({started:Date.now()-720000,events:[{at:64,signal:signals[0],song:'Peixe vivo'},{at:180,text:'Falou de Helena e do quintal com mangueira.',song:'Ciranda, cirandinha'},{at:490,signal:signals[3],song:'Ciranda, cirandinha'}],played:['Peixe vivo','Ciranda, cirandinha'],transcript:''},true);render();}
    else if(action==='report-open'){state.report=state.reports.find(r=>r.id===id);render();}
    else if(action==='report-back'){state.report=null;render();}
    else if(action==='report-delete')openModal('Excluir este relato?',`<p>${state.reports.find(r=>r.id===id)?.synced?'O relato será removido do espaço privado e deste navegador; os outros aparelhos deixarão de vê-lo após atualizar.':'O texto será removido somente deste navegador.'} Esta ação não remove arquivos que você já tenha baixado.</p><div class="modal-actions"><button class="button secondary" data-action="close-modal">Cancelar</button><button class="button primary" data-action="delete-confirm" data-id="${esc(id)}">Excluir relato</button></div>`);
    else if(action==='delete-confirm'){state.reports=state.reports.filter(r=>r.id!==id);storageSet(reportKey(),state.reports);closeModal();render();toast('Relato excluído deste navegador.');}
    else if(action==='download')downloadReport();
  } catch(error) {toast(error.message||'Não foi possível concluir. Tente novamente.');}
});
document.addEventListener('submit',e=>{if(e.target.id==='family-form'){e.preventDefault();submitFamily(e.target);}});
document.addEventListener('input',e=>{if(e.target.id==='visit-note'&&state.session)state.session.draft=e.target.value;if(e.target.id==='volume'&&state.session){state.session.volume=Number(e.target.value);if(outputGain)outputGain.gain.setTargetAtTime(state.session.volume/100,audio.currentTime,.08);}});
window.addEventListener('hashchange',()=>{if(location.pathname.startsWith('/familia/'))return;stopMusic();state.route=location.hash.slice(1)||'inicio';render();window.scrollTo(0,0);$('#main')?.focus({preventScroll:true});});
window.addEventListener('beforeunload',e=>{if(state.session){e.preventDefault();e.returnValue='';}});
window.addEventListener('pagehide',()=>{stopMusic();if(speech)try{speech.abort();}catch{}if(stream)stream.getTracks().forEach(t=>t.stop());});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(state.playing||state.paused)){stopMusic();render();}if(!document.hidden&&state.route==='familia'&&state.owner)refresh().catch(()=>{});});

async function initialize() {
  if(location.pathname.startsWith('/familia/'))return familyPage();
  try {
    state.owner=storageGet('entre-notas-owner','');
    if(!state.owner){const result=await api('/api/workspaces',{});state.owner=result.owner;storageSet('entre-notas-owner',state.owner);}
    state.reports=storageGet(reportKey(),[]);if(!Array.isArray(state.reports))state.reports=[];
    state.route=location.hash.slice(1)||'inicio';await refresh();
  } catch(error) {$('#app').innerHTML=`<main class="loading"><img src="/icon.svg" width="52" height="52" alt=""><h1>Não conseguimos abrir este espaço.</h1><p>${esc(error.message)}</p><p>Recarregue para tentar novamente. Se a demo foi reiniciada, limpe os dados deste site para criar um novo espaço fictício.</p></main>`;}
}
// extensions.js installs the persistent workspace and audio boundary, then boots.
