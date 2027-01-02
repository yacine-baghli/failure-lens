"""Verify the published cup example and prepare the two unaltered wrist streams."""
import hashlib
import json
import re
import shutil
from pathlib import Path
from PIL import Image
import numpy as np
from imageio_ffmpeg import read_frames
from sample import CACHE, REVISION, download
from helm import BASE, MODELS, read

FIELD = Path('public/field')
FIELD.mkdir(exist_ok=True)
download('metadata.jsonl',CACHE/'metadata.jsonl')
rows=(CACHE/'metadata.jsonl').read_text().splitlines()
metadata=[]
preview=Image.new('RGB',(576,192))
probes=[[212,184,224,201],[379,190,403,201]]
coverage=[]
for i,n in enumerate([1725,1998]):
    row=json.loads(rows[n])
    file=row['file_name']
    original=CACHE/f'{n}.mp4'
    download(file,original)
    grades=[]
    for model in MODELS:
        item,=[inst for inst in read('robo_arena',model,'instances')
          if inst['input']['multimedia_content']['media_objects'][-1]['location'].endswith('/'+file.split('/')[-1])]
        assert item['input']['multimedia_content']['media_objects'][0]['text'].split('Task: ')[-1].strip()==row['task']
        assert int(item['references'][0]['output']['text'])==row['reward']
        answer,=[p['predicted_text'] for p in read('robo_arena',model,'display_predictions') if p['instance_id']==item['id']]
        value=int(re.findall(r'ANSWER\s*:\s*\**([1-5])\b',answer,re.I)[-1])
        assert value==5
        grades.append(dict(model=model,instance=item['id'],grade=value))
    target=FIELD/f'{n}.mp4'
    shutil.copyfile(original,target)
    frames=read_frames(str(original))
    info=next(frames)
    fractions=[]
    assert info['size']==(512,288) and info['fps']==10
    for j,frame in enumerate(frames):
        pixels=np.frombuffer(frame,dtype=np.uint8).reshape(288,512,3)
        fractions.append([float(round((pixels[y:b,x:a].max(axis=2)<70).mean(),5)) for x,y,a,b in probes])
    coverage.append(fractions)
    present=np.array([min(r)>.75 for r in fractions])
    transitions=np.flatnonzero(np.diff(np.r_[False,present,False].astype(int)))
    intervals=transitions.reshape((-1,2)).tolist()
    assert j+1==round(info['fps']*info['duration'])
    final=Image.frombytes('RGB',info['size'],frame)
    final.save(FIELD/f'{n}.webp',quality=94)
    preview.paste(final.crop((104,90,392,282)),(288*i,0))
    metadata.append(dict(index=n,task=row['task'],file=file,seconds=info['duration'],hz=info['fps'],
        sha256=hashlib.sha256(original.read_bytes()).hexdigest(),reference=row['reward'],scores=grades,intervals=intervals))
preview.save(FIELD/'pair.webp',quality=86)
assert metadata[0]['task']==metadata[1]['task'] and [c['reference'] for c in metadata]==[4,5]
Path('src/field.json').write_text(json.dumps(dict(revision=REVISION,helm=BASE,clips=metadata,probes=probes),indent=2)+'\n')
(FIELD/'traces.json').write_text(json.dumps(coverage,separators=(',',':'))+'\n')
print('Verified both wrist views',[(c['index'],c['seconds']) for c in metadata])
