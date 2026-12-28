const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync(process.argv[2] || 'js/app.js','utf8');
const start = src.includes('  function indexedLocalVoice(') ? src.indexOf('  function indexedLocalVoice(') : src.indexOf('  function narrVoice()');
const pick = src.slice(start,src.indexOf('  function fillNarr()'));
const ctx = vm.createContext({
  recIndex:{voices:{am_oak:true,af_mica:true,af_heart:true,am_michael:true}},
  customRecordings:[{origin:'local',voices:{am_oak:{genesis:{'1':'0123456789ab'}},af_mica:{genesis:{'1':'0123456789ab'}}}}],
  readerCtx:{id:'genesis',ch:{n:1}},settings:{narr:''},isDub(){return false;}
});
assert.equal(vm.runInContext(pick+'\nnarrVoice()',ctx),'am_oak','default on a covered chapter must be an approved same-site MP3');
ctx.recIndex.voices.drama_cast=true;
ctx.settings.narr='drama_cast'; assert.equal(vm.runInContext('narrVoice()',ctx),'am_oak');
ctx.settings.narr='af_mica'; assert.equal(vm.runInContext('narrVoice()',ctx),'af_mica');
ctx.settings.narr='device'; assert.equal(vm.runInContext('narrVoice()',ctx),'');
ctx.settings.narr='am_michael'; assert.equal(vm.runInContext('narrVoice()',ctx),'am_michael');
ctx.settings.narr=''; ctx.readerCtx.ch.n=51; assert.equal(vm.runInContext('narrVoice()',ctx),'af_heart');
console.log('Default locally published recording, explicit choice, and uncovered chapter passed.');
const locate=src.slice(src.indexOf('  let pendingLocalIndex'),src.indexOf('  function fillNarr()'));
assert(locate.includes('loadRecIndex()'),'same-site index has its own independent initialization');
const localIndex = {voices:{am_oak:{genesis:{'1':'0123456789ab'}}}};
const sandbox=vm.createContext({
  LOCAL_REC_BASE:'local/', REC_BASE:'remote/', LOCAL_REC_VOICES:['am_oak','af_mica'],
  recIndex:null, customRecordings:[], fillNarr(){}, readerCtx:{id:'genesis',ch:{n:1}}, settings:{narr:''},window:{},
  fetch(url){return url==='local/index.json' ? Promise.resolve({ok:true,json:()=>Promise.resolve(localIndex)}) : new Promise(()=>{});}
});
(async () => {
  const got=await Promise.race([
    vm.runInContext(locate+'\nrecIndexP.then(()=>narrVoice())',sandbox),
    new Promise((_,reject)=>setTimeout(()=>reject(new Error('local index was gated by the external host')),500))
  ]);
  assert.equal(got,'am_oak');
  console.log('Same-site audio is ready even if the external host never responds.');
})().catch(e=>{console.error(e);process.exitCode=1;});

const biay=require('../js/bible-in-a-year.js');
for (const old of ['drama','drama_cast','drama_m','drama_f',null]) {
  assert(biay.treasureNarrationChoices(old).every(v=>!/^drama(?:_|$)/.test(v)));
}
assert.deepEqual(biay.treasureNarrationChoices('af_heart'),['af_mica','af_heart']);
assert.deepEqual(biay.treasureNarrationChoices('am_michael'),['am_oak','am_michael']);
assert(!fs.readFileSync('bible-in-a-year.html','utf8').includes('value="drama"'));
console.log('Dramatized selections migrate to solo voices; both solo options remain available.');
