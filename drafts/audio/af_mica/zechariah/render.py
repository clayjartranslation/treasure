import sys,json,re,numpy as np,hashlib,subprocess,os
sys.path.insert(0,'/tmp/treasure/tools/audio-pronunciation'); import pronunciation as P
from kokoro_onnx import Kokoro
approved={"Zechariah":"zˌɛkəɹˈaɪə","Zerubbabel":"zəɹˈʌbəbəl","Iddo":"ˈɪdoʊ","Bashan":"bˈeɪʃæn"}
proposed={"Berechiah":"bˌɛɹəkˈaɪə","Geba":"ɡˈiːbə","Jehozadak":"dʒəhˈɑːzədæk","Regem-melech":"ɹˈiːɡəm mˈiːlɛk","Zephaniah":"zˌɛfənˈaɪə",
"Tobijah":"toʊbˈaɪdʒə","Jedaiah":"dʒədˈeɪə","Helem":"hˈiːlɛm","Hadrach":"hˈeɪdɹæk","Hamath":"hˈeɪmæθ","Negev":"nˈɛɡɛv","Azal":"ˈeɪzæl","Hadad-rimmon":"hˈeɪdæd ɹˈɪmən","Shimei":"ʃˈɪmiaɪ","Sharezer":"ʃəɹˈiːzɚ"}
P.IPA.update(approved); P.IPA.update(proposed)
P.RX=re.compile(r"\b("+"|".join(re.escape(k) for k in sorted(P.IPA,key=len,reverse=True))+r")([’']s)?\b")
z=zipfile=__import__('zipfile').ZipFile('af_mica.pt'); st=np.frombuffer(z.read([x for x in z.namelist() if x.endswith('data/0')][0]),dtype='<f4').reshape(-1,1,256)
e=Kokoro('kokoro-v1.0.int8.onnx','mica.npz')
out='/tmp/out/drafts/audio/af_mica/zechariah'; os.makedirs(out,exist_ok=True)
msha=hashlib.sha256(open('kokoro-v1.0.int8.onnx','rb').read()).hexdigest()
for ch in json.load(open('/tmp/treasure/data/books/zechariah.json'))['chapters']:
  n=ch['n']; parts=[]; times={}; pos=0; texts=[]
  for v in ch['verses']:
    t=re.sub(r'\{[A-Za-z]+\}','',v['text']).strip()
    if not t: continue
    texts.append(t); pcm,r=P.speak(e,t,st,1.0); assert r==24000 and len(pcm) and np.isfinite(pcm).all()
    times[str(v['v'])]=round(pos/r,3); gap=np.zeros(int(.18*r),np.float32); parts+=[pcm,gap]; pos+=len(pcm)+len(gap)
  a=np.clip(np.concatenate(parts),-.99,.99).astype('<f4')
  subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','24000','-ac','1','-i','-','-c:a','libmp3lame','-b:a','64k',f'{out}/{n}.mp3'],input=a.tobytes(),check=True)
  src='\n'.join(v['text'] for v in ch['verses'])+('\n'+ch['title'] if ch.get('title') else '')
  json.dump({'h':hashlib.sha256(src.encode()).hexdigest()[:12],'v':times,'duration':round(len(a)/24000,3),'model_sha256':msha,
    'voice_sha256':'3f7ecf859dddcc64e3d04bb4c5d0d99751c991bcd864a3019abbeaf6ba68c6a3','pronunciation_sha256':P.digest(texts)},open(f'{out}/{n}.json','w'),separators=(',',':'))
  print(n,len(times),round(len(a)/24000,1),flush=True)
json.dump({'engine':'kokoro-onnx 0.6.1','voice':'af_mica','speed':1.0,'approved_by_jose':approved,'proposed_needs_listening':proposed},open(out+'/pronunciations.json','w'),ensure_ascii=False,indent=1)
print('DONE')
