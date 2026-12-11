'use strict';
const assert = require('node:assert/strict');
const d = require('../js/audio-dubs.js');
const h = 'abcd1234abcd';
const verse = (v) => ({v});
const ch = {n: 1, verses:[verse(1),verse(2)]};
const c = {voices:{ dub_es_419: {genesis:{1:h}}, dub_pt_br:{genesis:{1:'bad'}}, unknown:{genesis:{1:h}} }};
const valid = {h, format:'mp3', duration:11.2, v:{1:0.5,2:6}};
const fetchMeta = (value) => async () => ({ok:true,json:async()=>value});
(async () => {
  assert.deepEqual(d.available(c,'genesis',1), ['dub_es_419']);
  assert.deepEqual(d.available(c,'genesis',2), []);
  assert.deepEqual(d.available(c,null,1), []);
  assert.equal(d.indexed(c,'unknown','genesis',1), '');
  assert.equal(d.indexed(c,'dub_es_419','../genesis',1), '');
  for (const bad of [null, {...valid,v:{1:0.5}}, {...valid,v:{1:0.5,2:0.5}}, {...valid,v:{1:0.5,2:6,3:7}},
    {...valid,duration:6},{...valid,format:'opus'}, {...valid,h:'abcd0000abcd'}]) assert.equal(d.validate(bad,ch,h),false);
  assert(d.validate(valid,ch,h));
  const ok = await d.recording(c,'dub_es_419','genesis',ch,async()=>h,fetchMeta(valid));
  assert.equal(ok.url,'audio/dubs/dub_es_419/genesis/1.mp3');
  assert.equal(await d.recording(c,'dub_es_419','genesis',ch,async()=>'abcd0000abcd',()=>{throw Error('Unexpected fetch');}), null);
  assert.equal(await d.recording(c,'dub_es_419','genesis',ch,async()=>h,async()=>({ok:false})), null);
  console.log('Audio dub index, edition digest, times and paths passed.');
})().catch((err) => { console.error(err); process.exitCode=1; });
