'use strict';
const assert=require('node:assert/strict');
const mark=require('../data/books/mark.json');
const catalog=require('../data/books.json');
const plan=require('../data/bible-in-a-year.json');
const {expandItem,speechPortion,portionScripture}=require('../js/bible-in-a-year.js');
assert.deepEqual(catalog.books.find(x=>x.id==='mark').translated,Array.from({length:16},(_,i)=>i+1));
const read=[];
for(const day of plan.days) for(const item of day.nt.filter(x=>x.book==='mark')){
 for(const seg of expandItem(item,mark)){
  const speech=speechPortion(mark,seg);
  assert.equal(speech.length,seg.verseCount);
  assert.equal(speech[0].v,seg.startV);
  assert.equal(speech.at(-1).v,seg.endV);
  read.push(...speech.map(v=>[seg.ch,v.v]));
 }
}
assert.deepEqual(read,mark.chapters.flatMap(c=>c.verses.map(v=>[c.n,v.v])));
for(const [n,v] of [[7,16],[9,44],[9,46],[11,26],[15,28]]) assert(!read.some(x=>x[0]===n&&x[1]===v));
for(const c of mark.chapters){
 const rendered=portionScripture(mark,c.n,c.verses[0].v,c.verses.at(-1).v);
 const numbers=Array.from(rendered.matchAll(/class="verse" id="biay-v(\d+)"/g),m=>+m[1]);
 assert.deepEqual(numbers,c.verses.map(v=>v.v));
}
assert.match(portionScripture(mark,16,10,20),/Longer Ending of Mark/);
assert.match(speechPortion(mark,{ch:16,startV:10,endV:20})[0].text,/^The Longer Ending of Mark/);
assert(!/Longer Ending of Mark/.test(portionScripture(mark,16,1,7)));
assert(!/Longer Ending of Mark/.test(speechPortion(mark,{ch:16,startV:1,endV:8})[0].text));
assert.equal(mark.chapters[15].mainTextEndsAt,8);
assert.match(mark.chapters[15].subheads['9'],/Longer Ending/);
console.log('All Mark readings and paragraph verses match canonical numbering; the Longer Ending is marked in the reader, plan and device narration.');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const exportBuilder=fs.readFileSync(path.join(__dirname,'build-downloads.js'),'utf8');
const snippet=exportBuilder.slice(exportBuilder.indexOf('function chapterParagraphs('),exportBuilder.indexOf('function loadBooks('));
const paragraphs=vm.runInNewContext(snippet+';chapterParagraphs');
for(const ch of mark.chapters){
 const groups=Array.from(paragraphs(ch), g=>Array.from(g, v=>v.v));
 assert.deepEqual(groups.map(g=>g[0]), ch.paras.map(p=>ch.verses[p-1].v));
 assert.deepEqual(groups.flat(),ch.verses.map(v=>v.v));
}
console.log('Download-builder paragraph grouping preserves canonical gaps; Mark 16:9 remains a labeled heading.');
