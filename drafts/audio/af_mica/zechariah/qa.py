import json,re,difflib,subprocess
from faster_whisper import WhisperModel
m=WhisperModel('base.en',device='cpu',compute_type='int8')
d='/tmp/out/drafts/audio/af_mica/zechariah'
def norm(t): return re.findall(r"[a-z0-9']+",re.sub(r'\{\w\}','',t).lower().replace('’',"'").replace('-',' '))
res=[]
for ch in json.load(open('/tmp/treasure/data/books/zechariah.json'))['chapters']:
  n=ch['n'];side=json.load(open(f'{d}/{n}.json'))
  dur=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'{d}/{n}.mp3']))
  s=list(side['v'].values()); mono=all(a<b for a,b in zip(s,s[1:])) and s[-1]<dur and abs(dur-side['duration'])<.2 and len(s)==len(ch['verses'])
  pcm=__import__('numpy').frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',f'{d}/{n}.mp3','-f','f32le','-ar','16000','-ac','1','-']),dtype='float32').copy()
  segs,_=m.transcribe(pcm,beam_size=1,word_timestamps=True)
  words=[w for g in segs for w in g.words]
  a=norm(' '.join(v['text'] for v in ch['verses'])); b=norm(' '.join(w.word for w in words))
  r=difflib.SequenceMatcher(None,a,b,autojunk=False)
  match=sum(x.size for x in r.get_matching_blocks())/len(a)
  diffs=[(' '.join(a[i:j]),' '.join(b[k:l])) for t,i,j,k,l in r.get_opcodes() if t!='equal']
  res.append({'chapter':n,'timing_ok':mono,'word_match':round(match,3),'diffs':diffs})
  print(n,mono,round(match,3),diffs,flush=True)
json.dump(res,open(d+'/qa-speech-check.json','w'),ensure_ascii=False,indent=1)
