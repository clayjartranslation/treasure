'use strict';
const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'devotional.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'js/devotional.js'), 'utf8');
const ids = [...html.matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"[^>]*>/g)].map(m=>[m[2],m[1],/\bhidden(?=\s|>)/.test(m[0])]);
function controls(options = {}) {
  class Node {
    constructor(tag, hidden = false) { this.tagName=tag; this.hidden=hidden; this.children=[]; this.l={}; this._value=''; this.calls=[]; this.textContent=''; }
    replaceChildren() { this.children=[]; }
    appendChild(e) { this.children.push(e); return e; }
    set value(v) { this._value=v; }
    get value() { return this._value || (this.tagName==='select' ? this.children[0]?.value || '' : ''); }
    setAttribute(k,v) { this[k]=v; }
    addEventListener(k,v) { (this.l[k]??=[]).push(v); }
    dispatch(k) { for (const f of this.l[k]||[]) f({target:this}); }
    play() { this.calls.push('play'); return options.rejectMedia ? Promise.reject(Error('blocked')) : Promise.resolve(); }
    pause() { this.calls.push('pause'); }
  }
  const nodes=Object.fromEntries(ids.map(([i,t,h])=>[i,new Node(t,h)]));
  const ui={ getElementById:k=>nodes[k], createElement:t=>new Node(t), createTextNode:text=>({textContent:text}) };
  const a={date:'12-10',title:'Today’s title',reference:'Psalm 1:1',text:'Selected verse{ab}.',reflection:'First short reflection.\n\n'+('Second part, naturally word-wrapped. ').repeat(17),prayer:'Amen.',book:'psalms',chapter:1,verse:1};
  const b={...a,date:'01-01',title:'Archive entry',reference:'Genesis 1:1',text:'A different verse{Z}.',reflection:'Archive reflection.',prayer:'Archive prayer.'};
  const date=options.archive?'01-01':'12-10';
  const expected=options.archive?b:a;
  const seq=[expected.title,expected.reference,expected.text.replace(/\{[A-Za-z]+\}/g,''),...expected.reflection.split(/\n\n+/).map(t=>t.trim()),'Prayer',expected.prayer];
  const hash=createHash('sha256').update(seq.join('\n')).digest('hex');
  const spoken=[]; const eventRoot=new Node('window'); const requested=[];
  const ctx = vm.createContext({
    document:ui, location:{search:'?d='+date}, URLSearchParams, TextEncoder,
    crypto:webcrypto, Date, Uint8Array, console,
    fetch:async url=>{
      requested.push(url);
      if (url==='data/devotionals.json') return {ok:true,json:async()=>({entries:[a,b]})};
      if (options.catalog==='absent') return {ok:false,status:404};
      if (url==='audio/recordings/devotionals/index.json') return {ok:true,json:async()=>({voices:{
        am_oak:{[date]:options.catalog==='valid'?hash:'stale'}, af_mica:{[date]:options.catalog==='valid'?hash:'stale'}
      }})};
      throw Error('unexpected fetch '+url);
    },
    addEventListener:eventRoot.addEventListener.bind(eventRoot)
  });
  if (options.device!==false) {
    ctx.speechSynthesis={ cancel(){ this.canceled=true; }, speak:u=>spoken.push(u), getVoices:()=>[{lang:'en-US',localService:true}] };
    ctx.SpeechSynthesisUtterance=function(text){this.text=text;};
  }
  ctx.window=ctx;
  vm.runInContext(js,ctx);
  return {nodes,spoken,requested,seq,hash,eventRoot};
}
async function flush() { await new Promise(r=>setTimeout(r,40)); }
(async()=>{
  const a=controls({catalog:'absent'}); await flush();
  assert.equal(a.nodes.entry.hidden,false);
  assert.equal(a.nodes.devoListen.hidden,false);
  assert.equal(a.nodes.devoVoiceWrap.hidden,true);
  assert.equal(a.spoken.length,0,'no autoplay');
  a.nodes.devoListen.dispatch('click');
  let i=0; while (i<a.spoken.length) a.spoken[i++].onend();
  assert.ok(a.spoken.every(u=>u.text.length<=170));
  assert.equal(a.spoken.map(u=>u.text).join(' '),a.seq.join(' '));
  assert.equal(a.nodes.devoAudioStatus.textContent,'Devotional finished.');
  a.nodes.devoListen.dispatch('click');
  const old=a.spoken.at(-1);
  a.nodes.devoListen.dispatch('click');
  const stopped=a.spoken.length;
  old.onend(); assert.equal(a.spoken.length,stopped,'stale onend after stop does not restart');
  a.nodes.devoListen.dispatch('click'); a.spoken.at(-1).onerror();
  assert.match(a.nodes.devoAudioStatus.textContent,/stopped/);

  const c=controls({archive:true,catalog:'valid',rejectMedia:true}); await flush();
  assert.equal(c.nodes.entryTitle.textContent,'Archive entry');
  assert.deepEqual(c.nodes.devoVoice.children.map(x=>x.value),['device','am_oak','af_mica']);
  c.nodes.devoVoice.value='af_mica'; c.nodes.devoVoice.dispatch('change');
  c.nodes.devoListen.dispatch('click'); await flush();
  assert.equal(c.nodes.devoRecording.src,'audio/recordings/devotionals/af_mica/01-01.mp3?h='+c.hash);
  assert.match(c.nodes.devoAudioStatus.textContent,/Recording could not play/);
  assert.equal(c.spoken.length,0,'recording failure is labeled, does not masquerade as device voice');
  c.nodes.devoVoice.value='device'; c.nodes.devoVoice.dispatch('change');
  c.nodes.devoListen.dispatch('click'); assert.equal(c.spoken[0].text,'Archive entry');
  c.eventRoot.dispatch('pagehide'); assert.equal(c.nodes.devoListen.textContent,'Listen to devotional');

  const b=controls({device:false,catalog:'stale'}); await flush();
  assert.equal(b.nodes.devoListen.hidden,true);
  assert.equal(b.nodes.devoVoiceWrap.hidden,true);
  assert.match(b.nodes.devoAudioStatus.textContent,/not supported/);

  const d=controls({device:false,catalog:'valid'}); await flush();
  assert.equal(d.nodes.devoListen.hidden,false);
  d.nodes.devoVoice.value='am_oak';
  d.nodes.devoListen.dispatch('click');
  assert.equal(d.nodes.devoRecording.src,'audio/recordings/devotionals/am_oak/12-10.mp3?h='+d.hash);
  d.nodes.devoRecording.dispatch('ended'); assert.equal(d.nodes.devoAudioStatus.textContent,'Devotional finished.');
  console.log('PASS devotional entry-point simulation: user-initiated automatic speech, exact content, archive, stop/errors, hash-verified optional Oak/Mica, unsupported browser.');
})().catch(e=>{console.error(e);process.exitCode=1;});
