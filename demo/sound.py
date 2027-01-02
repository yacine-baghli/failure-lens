"""An original score built from motor harmonics, contact sounds and muted keys.

Cinematic timing follows the saved MuJoCo trajectories. The two field clips
are muted. Foley and narration are studio audio, not field recordings.
"""
import json
import re
import subprocess
from pathlib import Path
import numpy as np
import soundfile as sf
from imageio_ffmpeg import get_ffmpeg_exe
from editions import RUN as ROOT, FPS, INSPECT_CLICK, GRADE_REVEAL

RATE=48000
CUES=json.loads((ROOT/'timing.json').read_text())
T={c['key']:c['start']/FPS for c in CUES}
L=sum(c['frames'] for c in CUES)/FPS
PI=np.pi
rng=np.random.default_rng(71228)
ff=get_ffmpeg_exe()
track=np.zeros((round(L*RATE),2),dtype=np.float32)
events=[]


def times(duration):
    return np.arange(round(duration*RATE))/RATE


def put(at,x,level=1,pan=0,room=.105):
    left=round(at*RATE)
    count=min(len(x),len(track)-left)
    if count<=0:return
    spread=np.array([np.sqrt(1-pan),np.sqrt(1+pan)])
    track[left:left+count]+=level*x[:count,None]*spread[None,:]
    if room:
        put(at+.038,x,level*room,-pan*.68,0)
        put(at+.073,x,level*room*.63,-.42,0)
        put(at+.091,x,level*room*.52,.37,0)


def resonance(at,notes,level,pan=0,tau=.075,noise=0,rate=1):
    t=times(min(4,tau*7))
    body=0
    for k,pitch in enumerate(notes):
        body=body+np.sin(2*PI*pitch*rate*t+rng.uniform(-.09,.09))*np.exp(-t*(1+.42*k)/tau)/(1+.64*k)
    click=rng.normal(0,1,len(t))*noise*np.exp(-t/.0022)
    body*=1-np.exp(-t/.00055)
    put(at,body+click,level,pan)


def servo(at,duration,level=.026,pan=-.12):
    t=times(duration)
    u=t/duration
    speed=16*u**2*(1-u)**2
    envelope=speed**.63
    f=81+110*speed+1.1*np.sin(t*53)+.65*np.sin(t*99.4)
    phase=np.cumsum(f)*2*PI/RATE
    signal=sum(np.sin(m*phase+np.sin(phase/2)*.05)*amp for m,amp in
               [(1,.34),(2,.53),(3,.125),(5,.18),(6.03,.055),(10,.047)])
    n=rng.normal(0,1,len(t))
    rub=np.convolve(n,np.hanning(23)/7,mode='same')
    put(at,envelope*(signal+.17*rub),level,pan)


def open_jaws(at,pan=.3,power=1.):
    events.append(('release',at))
    resonance(at,[883,1476,2436,4821],.037*power,pan,.032,.7)
    servo(at-.015,.265,.026*power,pan)
    resonance(at+.176,[635,1271,2978],.021*power,pan,.041,.51)


def impact(at,pan=.25,power=1.):
    events.append(('contact',at))
    resonance(at,[146,255,408,691,1654,2909],.090*power,pan,.095,.52)
    resonance(at+.035,[248,622,794],.030*power,pan,.04,.26)
    resonance(at+.072,[240,927,2048],.012*power,pan,.039,.38)


def pointer(key,delay):
    at=T[key]+delay
    events.append(('pointer',at))
    resonance(at,[680,1340,2710],.018,0,.021,.42)
    resonance(at+.059,[546,2560,4300],.032,.075,.017,.68)


def pitch(at,key,length,level,pan=0):
    f=440*2**((key-69)/12)
    t=times(length)
    note=sum(np.sin(2*PI*f*t*h)*w for h,w in [(1,.8),(1.004,.18),(2.003,.19),(3.0,.04),(5.02,.031)])
    env=np.minimum(1,t/.014)*(1-t/length)**2.5
    put(at,note*env,level,pan,.16)


def where(shot,real):
    values=json.loads((Path('.work/cinema')/(shot+'-1920-40')/'projection.json').read_text())
    return T[shot]+next(i for i,p in enumerate(values) if p['t']>=real)/FPS


def performance():
    # Softly pitched, alternating, damped mechanical notes. The score drops
    # back during the wrist footage and the last few seconds of the landing.
    sections=[
        ('lab',[38,45,50,52,57],.014),('inspect',[36,43,50,55,59],.012),
        ('naive',[35,42,47,50,54],.016),('grades',[33,40,45,48,52],.010),
        ('uncertain',[35,42,47,52,54],.012),('gemini',[38,45,50,52,57],.015),
        ('short',[36,43,50,54,55],.012),('fixed',[35,42,50,52,57],.016),
        ('wins',[38,45,50,52,57],.014),('lag',[36,43,50,55,59],.015),
        ('late',[35,42,47,52,54],.010),('train',[33,40,47,52,55],.015),
        ('fresh',[38,45,50,52,57],.015),('repair',[35,42,47,52,54],.014),
        ('reject',[33,40,45,48,52],.010),('revise',[38,45,50,52,57],.019),
        ('export',[36,43,50,55,59],.011),
        ('outro',[38,45,50,54,57],.018)]
    timeline=[('hero',[38,45,50,52,57],.009),*sections]
    ends={'hero':'lab','naive':'air','fixed':'landing'}
    for idx,(name,notes,amp) in enumerate(timeline):
        at=T[name]
        end=T[ends[name]] if name in ends else T[timeline[idx+1][0]] if idx+1<len(timeline) else L-.55
        beat=.3125
        for j,n in enumerate([0,None,2,1,None,4,None,3,0,1,2,None,4,None,3,1,0,None,2,1,None,4,None,3]):
            if at+j*beat>end-.39:break
            if n is None:continue
            pitch(at+j*beat,notes[n],2.2 if n==0 else 1.04,amp*(1.32 if n==0 else .64),-.33 if j%3==0 else .28)
    # Motion direction and contacts are tied to the same data as the edit.
    servo(T['hero']+.16,3.16,.044,-.32)
    for k in range(12):
        resonance(T['hero']+3.51+k*.064,[1550-33*k,2220],.006,-.1,.012,.15)
    servo(T['lab']+.39,1.91)
    servo(T['air']+.77,1.41,.011,.38)
    servo(T['landing']+.08,4.79,.033,.2)
    for shot,run in [('air','open'),('landing','baseline')]:
        trial=json.loads(Path(f'.work/lab/{run}.json').read_text())['pair'][1]
        open_jaws(where(shot,trial['openedAt']))
        if trial['touchedAt']:
            impact(where(shot,trial['touchedAt']),.22,1.5)
    for name,start,span,trialtime,frames,rec in [
        ('lab',4/FPS,1.6,0,83,'baseline'),('lag',1.94,.914,.686,53,'lag'),('train',1.21,1.385,.215,71,'retrain')]:
        tr=json.loads(Path(f'.work/lab/{rec}.json').read_text())['pair'][1]
        def at(value):return T[name]+start+(value-trialtime)*(frames-1)/span/FPS
        open_jaws(at(tr['openedAt']),.23,.66)
        impact(at(tr['touchedAt']),.26,.55)
    for name,at in [('lab',T['inspect']-T['lab']-2/FPS),('inspect',INSPECT_CLICK),('naive',1.89),('gemini',1.58),('short',1.16),('fixed',.61),
                    ('fixed',4.395),('lag',1.94),('train',1.21),
                    ('repair',1.89),('repair',5.39),('reject',5.94),('revise',3.68),('export',1.39)]:
        pointer(name,at)
    pitch(T['revise']+3.82,62,.82,.016,-.22)
    pitch(T['revise']+3.97,69,1.14,.014,.23)
    for j in range(5):
        resonance(T['uncertain']+.32+j*.72,[910,1830],.013,.43,.022,.4)
    resonance(T['grades']+GRADE_REVEAL,[145,368,942],.05,-.22,.18,.08)
    pitch(T['landing']+6.48,66,1.2,.023,-.43)
    pitch(T['landing']+6.68,69,1.49,.018,.24)
    for j,n in enumerate([62,66,69,74]):
        pitch(T['outro']+.26+j*.26,n,3.5-j*.28,.014,-.55+.3*j)
    # The mug follows the closed grasp. There is no impact or release.
    # Let the motor go quiet when the cup stops moving. Three sparse
    # phrases leave a gap before we cut to the workcell.
    servo(.02,5.37,.028,-.075)
    for at,notes in [(.085,[50,57,64]),(3.78,[47,57,62]),(6.98,[45,52,59])]:
        for k,note in enumerate(notes):
            pitch(at+k*.23,note,3.44-k*.26,.017 if not k else .010,.19*k-.20)
    pitch(8.98,64,1.42,.007,.21)
    track[-RATE:]*=np.linspace(1,0,RATE)[:,None]
    sf.write(ROOT/'machines.wav',track,RATE,subtype='PCM_24')
    print('Sync',[(k,round(t,3)) for k,t in sorted(events,key=lambda x:x[1])])


def master():
    vox=ROOT/'narration.wav'
    bed=ROOT/'machines.wav'
    premix=ROOT/'premix.wav'
    subprocess.run([ff,'-y','-v','error','-i',str(vox),'-i',str(bed),'-filter_complex',
        '[0:a]aresample=48000,highpass=f=82,acompressor=threshold=0.14:ratio=2.2:attack=8:release=121:makeup=1.18,pan=stereo|c0=c0|c1=c0[voice];[1:a]highpass=f=46[fx];[voice][fx]amix=inputs=2:normalize=0:duration=first',
        '-c:a','pcm_f32le',str(premix)],check=True)
    normal='loudnorm=I=-16:TP=-1.7:LRA=8'
    measure=subprocess.run([ff,'-hide_banner','-nostats','-i',str(premix),'-af',normal+':print_format=json','-f','null','-'],capture_output=True,check=True)
    log=json.loads(re.search(r'\{\s+"input_i".*?\}',measure.stderr.decode(),re.DOTALL)[0])
    print('Pre-mix',log)
    args=''.join(f':measured_{name}='+log['input_'+name] for name in ('i','tp','lra','thresh'))
    subprocess.run([ff,'-y','-v','error','-i',str(premix),'-af',normal+args+':offset='+log['target_offset']+':linear=true:print_format=summary,aresample=48000',
        '-ar','48000','-c:a','pcm_s24le',str(ROOT/'mix.wav')],check=True)
    info=sf.info(ROOT/'mix.wav')
    assert abs(info.frames-len(track))<RATE*.02


if __name__=='__main__':
    performance()
    master()
