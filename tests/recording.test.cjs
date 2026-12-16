const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../public/extensions.js'),'utf8');
const recording=source.slice(source.indexOf('beginRecording = async button =>'),source.indexOf('function songForm('));
function harness(consent,{closed=false,denied=false}={}) {
  let requests=0;
  const track={stopped:false,stop(){this.stopped=true;}};
  const session={};
  const elements={'#consent':{checked:consent},'#modal':{open:!closed},'#record-error':{textContent:''}};
  class Recorder {state='inactive';start(){this.state='recording';}}
  const context={navigator:{mediaDevices:{async getUserMedia(){requests++;if(denied)throw {name:'NotAllowedError'};return {getTracks:()=>[track]};}}},
    MediaRecorder:Recorder,state:{session},$:s=>elements[s],stopMusic(){},capture:null,
    discardCapture(){},closeModal(){elements['#modal'].open=false;},render(){},
    async stopRecording(){track.stop();},toast(){}};
  vm.createContext(context);
  vm.runInContext('let recorder,stream;let beginRecording;'+recording+';globalThis.begin=beginRecording;',context);
  return {context,track,session,elements,requests:()=>requests};
}
test('visit microphone requires consent and never starts a speech service',async()=>{
  const app=harness(false);await app.context.begin({});assert.equal(app.requests(),0);
  assert.doesNotMatch(recording,/SpeechRecognition|fetch\(/);
});
test('consented local visit captures and discards chunks without retaining audio',async()=>{
  const app=harness(true);await app.context.begin({});assert.equal(app.requests(),1);
  assert.equal(app.session.recording,true);assert.equal(app.session.recorded,true);
  assert.match(recording,/ondataavailable = \(\) => \{\}/);
});
test('closing the dialog during permission acquisition stops the late stream',async()=>{
  const app=harness(true,{closed:true});await app.context.begin({});assert.equal(app.track.stopped,true);
  assert.equal(app.session.recording,undefined);
});
test('permission denial preserves the observation-only path',async()=>{
  const app=harness(true,{denied:true});const button={};await app.context.begin(button);
  assert.match(app.elements['#record-error'].textContent,/Continue com observações/);
  assert.equal(button.disabled,false);
});
