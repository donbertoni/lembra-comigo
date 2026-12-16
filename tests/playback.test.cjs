const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../public/app.js'), 'utf8');
const player = source.slice(source.indexOf('function stopMusic() {'), source.indexOf('let recordSetup,'));

function harness() {
  class AudioContext {
    currentTime = 0;
    destination = {};
    suspended = false;
    oscillators = [];
    async resume() { this.suspended = false; }
    async suspend() { this.suspended = true; }
    createGain() { return {gain: {value: 0, setValueAtTime(){}, linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){}}, connect(){}, disconnect(){}}; }
    createOscillator() {
      const oscillator = {frequency:{value:0}, connect(){}, start(){}, stop(){ this.stops++; }, stops:0};
      this.oscillators.push(oscillator);
      return oscillator;
    }
  }
  const context = {window:{AudioContext}, render(){}, toast(message){throw new Error(message);}, currentSong:()=>({name:'Peixe vivo', notes:[60,62,64]}), state:{session:{volume:30,played:[]},playing:false,paused:false}};
  vm.createContext(context);
  vm.runInContext('let audio=null,outputGain=null,activeNodes=[],playbackGeneration=0;'+player+';globalThis.audioContext=()=>audio;', context);
  return context;
}

test('pausa e retomada preservam os mesmos nós musicais', async () => {
  const app = harness();
  await app.playMusic();
  const audio = app.audioContext();
  assert.equal(audio.oscillators.length, 9);
  assert.equal(app.state.playing, true);
  await app.playMusic();
  assert.equal(audio.suspended, true);
  assert.equal(app.state.paused, true);
  assert.ok(audio.oscillators.every(node=>node.stops===1));
  await app.playMusic();
  assert.equal(audio.suspended, false);
  assert.equal(app.state.playing, true);
  assert.equal(audio.oscillators.length, 9);
  assert.equal(app.state.session.played.length, 1);
  app.stopMusic();
  assert.ok(audio.oscillators.every(node=>node.stops===2));
  assert.equal(app.state.paused, false);
});

test('encerrar antes de o contexto retomar impede reprodução atrasada', async () => {
  const app = harness();
  const pending = app.playMusic();
  app.stopMusic();
  await pending;
  assert.equal(app.state.playing, false);
  assert.equal(app.audioContext().oscillators.length, 0);
});
