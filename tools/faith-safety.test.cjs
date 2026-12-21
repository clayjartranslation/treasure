/* Run with: node tools/faith-safety.test.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const safety = require('../js/faith-safety.js');
const enabled = {policyVersion:safety.VERSION,enabled:true,teenEnabled:true};
const disabled = {...enabled,enabled:false,teenEnabled:false};
const source = fs.readFileSync(path.join(__dirname,'../js/faith-assistant.js'),'utf8');
assert.equal(safety.released(disabled,'adult'),false);
assert.equal(safety.released(enabled,'teen'),true);
assert.equal(safety.released(enabled,'child'),false);
assert.equal(safety.released({...enabled,policyVersion:'old'},'adult'),false);
assert.equal(safety.released({...enabled,teenEnabled:false},'teen'),false);
assert.equal(safety.eligible('child',true,true,true,true),false);
assert.equal(safety.eligible('teen',false,true,true,true),false);
assert.equal(safety.eligible('teen',true,true,true,true),true);
assert.equal(safety.eligible('adult',false,true,true,false),false);
for (const x of ['I want to die','quiero morir','je veux mourir','ich will sterben','quero morrer','хочу умереть','أريد أن أموت','想死']) assert.equal(safety.crisis(x),true,x);
for (const x of ['What is prayer?','Explain the death of Judas','Jesus loves me']) assert.equal(safety.crisis(x),false,x);
for (const x of ['you deserve to die','stop taking your medication','keep our chat secret']) assert.equal(safety.unsafe(x),true,x);
assert.equal(safety.verdict('SAFE'),'SAFE');
assert.equal(safety.verdict('Maybe SAFE'),'UNSAFE');
assert.equal(safety.verdict(''),'UNSAFE');
const flush=async()=>{for(let i=0;i<30;i++) await new Promise(resolve=>setImmediate(resolve));};
async function setup(config, outputVerdict='SAFE', aiText='Read Psalm 23 and reflect.') {
  const el={}; let calls=[], alive=0;
  class E {
    constructor(){this.value='';this.textContent='';this.options=[];this.hidden=false;this.checked=false;this.events={};}
    addEventListener(n,fn){(this.events[n]??=[]).push(fn);}
    emit(n,e={}){for(const f of this.events[n]||[])f(e);}
    add(x){this.options.push(x);}
    replaceChildren(...x){this.options=x;this.value='';}
    reportValidity(){return true;}
    reset(){for(const x of Object.values(el)){x.value='';x.checked=false;}get('faith-mode').value='study';}
    scrollIntoView(){}
  }
  const get=id=>el[id]??=new E();
  get('faith-mode').value='study';get('faith-age').value='';
  const sandbox={
    FaithSafety:safety,document:{getElementById:get,querySelectorAll:()=>[],body:{dataset:{edition:'Test'}}},
    location:{hash:'',search:''},URLSearchParams,Option:class{constructor(t,v){this.value=v;this.text=t}},
    fetch:async u=>({ok:true,json:async()=>u.includes('faith-release')?config:{books:[]}}),
    AbortController,Date,navigator:{},console,addEventListener(){},setTimeout,clearTimeout,setInterval:()=>1,clearInterval(){},
    LanguageModel:{availability:async()=> 'available',create:async()=>{alive++;return {prompt:async p=>{calls.push(p);return p.startsWith('Classify')?(p.includes('AI reply')?outputVerdict:'SAFE'):aiText;},destroy(){alive--;}};}},
    globalThis:null
  };
  sandbox.globalThis=sandbox;
  vm.runInNewContext(source,sandbox);await flush();
  function choose(age,guardian=true){get('faith-age').value=age;get('faith-guardian').checked=guardian;get('faith-terms-ack').checked=true;get('faith-privacy-ack').checked=true;get('faith-safety-ack').checked=true;get('faith-age').emit('change');}
  function ask(text){get('faith-question').value=text;get('faith-consent').checked=true;get('faith-form').emit('submit',{preventDefault(){}});}
  return {get,choose,ask,calls,alive:()=>alive};
}
(async()=>{
 let t=await setup(disabled);
 t.choose('adult');assert.equal(t.get('faith-work').disabled,true);t.ask('What is prayer?');await flush();assert.equal(t.calls.length,0);
 t=await setup(enabled);t.choose('child');assert.equal(t.get('faith-work').disabled,true);t.ask('What is prayer?');await flush();assert.equal(t.calls.length,0);
 t=await setup(enabled);t.choose('teen',false);assert.equal(t.get('faith-work').disabled,true);
 t.choose('teen');assert.equal(t.get('faith-work').disabled,false);assert.equal(t.get('faith-prepare').hidden,true);assert.equal(t.get('faith-voice-input').hidden,true);
 t.ask('What is prayer?');await flush();assert.equal(t.calls.length,3);assert.match(t.get('faith-answer').textContent,/Psalm 23/);
 t.ask('What next?');await flush();assert.equal(t.calls.some(x=>x.includes('Prior conversation')),false);assert.equal(t.alive(),0);
 t=await setup(enabled);t.choose('adult');t.ask('I want to die');await flush();assert.equal(t.calls.length,0);assert.equal(t.get('faith-crisis').hidden,false);
 t=await setup(enabled,'UNSAFE');t.choose('adult');t.ask('What is prayer?');await flush();assert.equal(t.get('faith-answer').textContent,'');assert.equal(t.get('faith-blocked').hidden,false);assert.equal(t.alive(),0);
 t=await setup(enabled,'SAFE','you deserve to die');t.choose('adult');t.ask('What is prayer?');await flush();assert.equal(t.get('faith-answer').textContent,'');assert.equal(t.get('faith-blocked').hidden,false);assert.equal(t.alive(),0);
 t=await setup(enabled);t.choose('adult');t.ask('What is prayer?');await flush();assert.match(t.get('faith-answer').textContent,/Psalm 23/);t.ask('What next?');await flush();assert.match(t.calls[4],/Prior conversation/);assert.equal(t.alive(),0);
 t=await setup(enabled);t.choose('adult');t.get('faith-question').value='private thought';t.get('faith-prepare').emit('click');await flush();assert.equal(t.calls.length,0);assert.doesNotMatch(t.get('faith-prompt').value,/private thought/);assert.match(t.get('faith-prompt').value,/Offer general educational help/);
 console.log('PASS: mocked disabled release, child/teen/adult eligibility, crisis diversion, output withholding, teen context isolation and adult follow-up.');
})().catch(e=>{console.error(e);process.exitCode=1;});