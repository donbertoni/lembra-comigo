const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const root = path.join(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lembra-html-'));
const file = path.join(temp, 'demo.html');
const result = spawnSync('python3', ['-c', 'from build_standalone import build;import sys;build(sys.argv[1])', file], {cwd:root,encoding:'utf8'});
assert.equal(result.status, 0, result.stderr);
const html = fs.readFileSync(file, 'utf8');
fs.rmSync(temp, {recursive:true});
const source = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n').replace(/initialize\(\);\s*$/, '');

function harness() {
  const values = new Map();
  const elements = new Map();
  const context = {
    Intl,Date,URL,JSON,console,crypto:{randomUUID},
    location:{pathname:'/exports/lembra-comigo.html',origin:'null',hash:''},
    localStorage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},
    document:{addEventListener(){},querySelector(selector){
      if(selector==='#youtube-frame'||selector==='#youtube-slot')return null;
      if (!elements.has(selector)) elements.set(selector,{innerHTML:'',addEventListener(){},classList:{add(){},remove(){}}});
      return elements.get(selector);
    }},
    setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},
    addEventListener(){},fetch(){throw new Error('No network permitted in the HTML export.');},
  };
  context.window=context;
  vm.createContext(context);
  vm.runInContext(source,context);
  return {context,values,elements,eval:s=>vm.runInContext(s,context)};
}

test('HTML embeds all essential assets and has no remote script/style dependency', () => {
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]*(?:src|href)=["'](?!data:)[^"']+["']/i);
  assert.doesNotMatch(html, /url\(["']?\/(?:fonts|icon|logo)/);
  assert.match(html, /data:font\/ttf;base64,/);
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /Dona Graciosa/);
  assert.doesNotMatch(html, /Lúcia/);
  assert.match(html, /SIL OPEN FONT LICENSE/);
});

test('standalone starts without a server and makes local-only collaboration explicit', async () => {
  const app=harness();
  await app.context.initialize();
  assert.match(app.elements.get('#app').innerHTML,/Dona Graciosa/);
  assert.match(app.elements.get('#app').innerHTML,/Não sincroniza com familiares/);
  const family=app.context.family();
  assert.match(family,/Memórias neste arquivo/);
  assert.doesNotMatch(family,/Copiar link|null\/familia|Copie o link acima/);
  assert.equal(app.eval('state.owner'),'standalone-graciosa');
});

test('local memories survive reinitialization, join the timeline and reject unsafe links', async () => {
  const app=harness();
  await app.context.initialize();
  const endpoint='/api/family/local-only-not-a-shareable-token/contributions';
  const contribution={author:'Helena',relation:'irmã',song:'Peixe vivo',artist:'',year:'1972',memory:'Domingos com Graciosa na varanda.',url:'',consent:true};
  await assert.rejects(app.context.api(endpoint,{...contribution,url:'javascript:alert(1)'}),/http ou https/);
  await app.context.api(endpoint,contribution);
  await app.context.initialize();
  assert.equal(app.eval('state.contributions.length'),1);
  assert.match(app.context.timeline(),/Domingos com Graciosa na varanda/);
  assert.ok(app.values.has('lembra-comigo-html-contributions'));
  assert.ok(!app.values.has('entre-notas-owner'));
});

test('standalone report preserves concrete observations', async () => {
  const app=harness();
  const report=app.context.buildReport({started:Date.now()-10000,events:[{at:2,text:'Graciosa falou de Helena e da mangueira.',song:'Peixe vivo'}],played:['Peixe vivo'],transcript:''});
  assert.match(report.insights.join(' '),/Graciosa falou de Helena e da mangueira/);
  assert.equal(report.recorded,false);
});

test('notes and reports never attribute an unplayed or paused selected melody', () => {
  const app=harness();
  app.eval("state.session={started:Date.now()-1000,events:[],played:[],draft:'Falou do quintal.'};state.selected='ciranda';state.playing=false");
  assert.equal(app.context.addNote(),true);
  assert.equal(app.eval('state.session.events[0].song'),'');
  app.eval('state.playing=true');
  assert.equal(app.eval('observedSong()'),'Ciranda, cirandinha');
  app.eval('state.playing=false;state.paused=true');
  assert.equal(app.eval('observedSong()'),'');
  const report=app.context.buildReport(app.eval('state.session'));
  const markup=app.context.reportDetail(report);
  assert.match(markup,/Falou do quintal/);
  assert.match(markup,/Sem contexto musical verificado/);
  assert.doesNotMatch(markup,/Durante Ciranda/);
});
