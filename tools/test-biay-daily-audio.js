'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {webcrypto,createHash}=require('node:crypto');
const src=fs.readFileSync(path.join(__dirname,'../js/bible-in-a-year.js'),'utf8');
const book={id:'genesis',name:'Genesis',chapters:[{n:1,verses:[
  {v:1,text:'First words{AB}.'},{v:2,text:'Second words.'},{v:3,text:'Third words.'}]}]};
const h=createHash('sha256').update(book.chapters[0].verses.map(x=>x.text).join('\n')).digest('hex').slice(0,12);
const day={date:'01-01',ot:[{book:'genesis',ch:1,v:1,verses:2,label:'Genesis 1:1–2'},{book:'genesis',ch:1,v:3,verses:1,label:'Genesis 1:3'}],ps:[],pr:[],nt:[],ex:[]};
const plan={days:[day,...Array.from({length:364},()=>({...day,date:'01-02'}))]};
const cat={books:[{id:'genesis',name:'Genesis',translated:[1]}]};
function fixture(match){
 class E{
  constructor(){this.hidden=false;this.listeners={};this.attrs={};this.classList={toggle(){},add(){},remove(){}};this.readyState=1;this.paused=true;}
  getAttribute(k){return this.attrs[k];}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
  addEventListener(k,f){(this.listeners[k]??=[]).push(f);}
  fire(k){for(const f of this.listeners[k]||[])f({target:this});}
  pause(){this.paused=true;}
  play(){this.paused=false;return Promise.resolve();}
  querySelector(){return null;}
  querySelectorAll(){return [];}
  focus(){}
 }
 const nodes=Object.fromEntries('biay biayPlayerBar biayNow biayToggle biayNote biayScripture biayAudio biayPlayDay biayPrev biayNext biayStop biaySettingsBtn biaySettings biayNarration biaySettingsDone biayNarrationSelected biay-v1 biay-v2 biay-v3'.split(' ').map(x=>[x,new E()]));
 nodes.biay.setAttribute('data-site','ctb');
 const said=[], requests=[];
 const ctx={document:{getElementById:k=>nodes[k],body:new E(),querySelectorAll:()=>[],querySelector:()=>null}, navigator:{},location:{search:'?d=01-01'},URLSearchParams,Date,crypto:webcrypto,TextEncoder,Uint8Array,console,setInterval:()=>1,clearInterval(){},
   localStorage:{getItem:k=>k==='ctb-biay-narration'?'am_michael':null,setItem(){}},
   SpeechSynthesisUtterance:function(t){this.text=t;},speechSynthesis:{speak:u=>said.push(u),cancel(){}},
   fetch:async url=>{requests.push(url);let data;
    if(url==='data/bible-in-a-year.json')data=plan;
    else if(url==='data/books.json')data=cat;
    else if(url==='data/books/genesis.json')data=book;
    else if(url==='audio/recordings/index.json'&&match)data={voices:{am_oak:{genesis:{1:h}}}};
    else if(url==='audio/recordings/am_oak/genesis/1.json'&&match)data={h,v:{1:0,2:3,3:6},duration:9};
    return {ok:!!data,json:async()=>data};
   }};
 ctx.window=ctx;vm.runInNewContext(src,ctx);
 return {nodes,said,requests};
}
const flush=()=>new Promise(r=>setTimeout(r,45));
(async()=>{
 const a=fixture(false);await flush();
 assert.equal(a.said.length,0,'do not autoplay');
 a.nodes.biayPlayDay.fire('click');await flush();
 assert.equal(a.said[0].text,'First words.');
 a.said[0].onend();assert.equal(a.said[1].text,'Second words.');
 a.said[1].onend();await flush();assert.equal(a.said[2].text,'Third words.');
 a.said[2].onend();assert.match(a.nodes.biayNow.textContent,/End of today/);
 a.nodes.biayPlayDay.fire('click');await flush();
 const stale=a.said.at(-1).onend;a.nodes.biayStop.fire('click');const count=a.said.length;stale();assert.equal(a.said.length,count);
 const b=fixture(true);await flush();b.nodes.biayPlayDay.fire('click');await flush();
 assert.match(b.nodes.biayAudio.src,/audio\/recordings\/am_oak\/genesis\/1\.mp3/);
 assert.equal(b.said.length,0);
 console.log('PASS Bible in a Year: no autoplay, accurate device fallback and continuation, stop cancellation, matching Oak MP3.');
})().catch(e=>{console.error(e);process.exitCode=1;});
