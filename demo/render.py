"""Photographed geometry, real screen captures and wrist footage. No generated UI.
Run with --review for the contact sheet, --cover for artwork, or no arguments to encode.
"""
import argparse
import json
import math
import subprocess
from functools import lru_cache
from pathlib import Path

from imageio_ffmpeg import get_ffmpeg_exe, read_frames
import numpy as np
from PIL import Image, ImageDraw
import qrcode
from editions import (RUN, FPS, WORK, EXTENDED, OUTPUT, INSPECT_CLICK,
                      GRADE_REVEAL, INTRO_FRAMES)
from subtitles import cues
from lettering import font, subtitle, WHITE, W

ROOT=WORK
SHOTS=ROOT/'screen'
CINEMA=Path('.work/cinema')
PUB=Path('public')
H=1080
SIZE=(W,H)
URL='yacine-baghli.github.io/failure-lens/'
INK='#131714'
PAPER='#f6f6f2'
DIM='#d0d5cd'
ORANGE='#ff6436'
MINT='#76e9be'
LINE='#b7beb6'
TIMING=json.loads((RUN/'timing.json').read_text())
TOTAL=sum(s['frames'] for s in TIMING)
CUTS={q['key']:q for q in TIMING}
RECTS=json.loads((SHOTS/'rects.json').read_text())
LIVE=json.loads((SHOTS/'live.json').read_text()) if (SHOTS/'live.json').exists() else None
FIELD=json.loads(Path('src/field.json').read_text())
REPEATS=json.loads((PUB/'study/repetitions.json').read_text())
LAB={k:json.loads(Path(f'.work/lab/{k}.json').read_text()) for k in ('baseline','open','lag','retrain')}
CHECKS=(ROOT/'repair.log').read_text().splitlines()
assert CHECKS[-1]=='672/672 matched'
LATE=json.loads(Path('.work/repair/board.json').read_text())['pairs']['0-2032-900']
PREVIEW=False

def label(im,x,y,msg,size=34,color=WHITE,weight=550,mono=False,align='l',maxw=None):
    pen=ImageDraw.Draw(im)
    f=font(size,weight,mono)
    for i,row in enumerate(msg.split('\n')):
        width=pen.textlength(row,font=f)
        if maxw:
            assert width<=maxw,(msg,width,maxw)
        left=x-{'r':width,'m':width/2,'l':0}[align]
        assert left>=-2 and left+width<=W+1 and 0<=y+size*(1+i*1.13)<=H+8,(msg,left,width)
        pen.text((round(x),round(y+i*size*1.13)),row,fill=color,font=f,anchor=align+'t')


def clamp(t):
    return min(1,max(0,t))


def fade(t):
    u=clamp(t)
    return u*u*(3-2*u)


def mix(a,b,t):
    return a+(b-a)*clamp(t)


def curve(t,keys):
    if t<=keys[0][0]:return keys[0][1:]
    for a,b in zip(keys,keys[1:]):
        if t<=b[0]:
            return tuple(mix(x,y,fade((t-a[0])/(b[0]-a[0]))) for x,y in zip(a[1:],b[1:]))
    return keys[-1][1:]


def draw_over(im,alpha,func,*args):
    if alpha<=0:return
    if alpha>=1:
        func(im,*args)
        return
    layer=im.copy()
    func(layer,*args)
    im.paste(Image.blend(im,layer,alpha))


def mark(im,x,y,s=52,dark=False):
    d=ImageDraw.Draw(im)
    c=INK if dark else WHITE
    def r(a,b,w,h,color=c):
        d.rectangle((x+s*a/32,y+s*b/32,x+s*(a+w)/32,y+s*(b+h)/32),fill=color)
    r(1,3,13,5);r(1,3,6,19);r(18,3,13,5);r(25,3,6,19)
    r(10,13,12,12,ORANGE);r(5,28,22,2)


def wordmark(im,x,y,sz=44,dark=False):
    mark(im,x,y,round(1.35*sz),dark)
    label(im,x+round(1.65*sz),y+round(.22*sz),'Failure Lens',sz,INK if dark else WHITE,665)


@lru_cache(maxsize=12)
def shade_mask(side,start,end,strength):
    v=np.linspace(0,1,W)
    x=v if side=='right' else v[::-1]
    u=np.clip((x-start)/(end-start),0,1)
    a=u**2*(3-2*u)*strength
    return Image.fromarray(np.broadcast_to((a*255).astype('uint8'),(H,W)))


def shade(im,side,start=.43,end=.87,strength=.86):
    im.paste((10,15,14),(0,0,W,H),shade_mask(side,start,end,strength))


def eyebrow(im,x,y,words,color=WHITE,accent=ORANGE):
    ImageDraw.Draw(im).rectangle((x,y+2,x+16,y+18),fill=accent)
    label(im,x+35,y,words,25,color,550,True)


@lru_cache(maxsize=8)
def projection(shot):
    directory=CINEMA/f'{shot}-1920-40'
    if not (directory/'projection.json').is_file() and PREVIEW:
        directory=CINEMA/f'proof-{shot}-832-17'
    return json.loads((directory/'projection.json').read_text())


def picture(shot,i):
    samples=48 if shot=='cup' else 40
    proof='960-16' if shot=='cup' else '832-17'
    fp=CINEMA/f'{shot}-1920-{samples}'/f'{i:04}.png'
    if not fp.exists() and PREVIEW:
        fp=min((CINEMA/f'proof-{shot}-{proof}').glob('*.png'),key=lambda f:abs(int(f.stem)-i))
    with Image.open(fp) as source:
        im=source.convert('RGB')
    return im if im.size==SIZE else im.resize(SIZE,Image.Resampling.LANCZOS)


def bracket(im,p,mm,u=1):
    # Two ticks project the same x/y point onto the bottom of the cube
    # and the floor of the tray. The number uses the lowest rotated corner.
    ex=p['edge'][0]*W
    y0=round(p['edge'][1]*H)
    y1=round(p['floor'][1]*H)
    x=round(ex+116)
    pen=ImageDraw.Draw(im)
    for y in [y0,y1]:
        pen.line((ex+12,y,x+18,y),fill=INK,width=3)
    pen.line((x,y0,x,round(mix(y0,y1,u))),fill=INK,width=3)
    for sign,y in [(1,y0),(-1,y1)]:
        pen.polygon([(x,y),(x-8,y+15*sign),(x+8,y+15*sign)],fill=INK)
    ty=(y0+y1)//2-30
    txt=f'{mm} mm'
    w=pen.textlength(txt,font=font(33,580,True))
    pen.rounded_rectangle((x+19,ty,x+w+51,ty+60),radius=5,fill=INK)
    label(im,x+35,ty+15,txt,33,WHITE,580,True)


def ticks(im,x,y,results,portion,w=514):
    for i,placed in enumerate(results):
        b=clamp(portion*len(results)-i)
        l=x+round(i*w/len(results))
        r=x+round((i+1)*w/len(results))-4
        ImageDraw.Draw(im).rectangle((l,y,r,y+30),fill=('#4e524e' if not b else MINT if placed else ORANGE))


def intro(i):
    im=picture('hero',i)
    p=projection('hero')[i]
    sec=i/FPS
    shade(im,'right',.486,.80,.87)
    wordmark(im,1250,65,43)
    # Only the mean final reward is displayed here, never an invented
    # reward for the screen frame currently in view.
    x=1250
    rec=LAB['baseline']
    score=rec['results'][0]
    def points(dest):
        eyebrow(dest,x,276,'SIMULATION   /   MEAN REWARD')
        label(dest,x-10,334,f"{score['mean']:.3f}",165,WHITE,580,False,maxw=618)
    draw_over(im,fade((sec-.38)/.44),points)
    if sec>3.28:
        def count(dest):
            ImageDraw.Draw(dest).line((x,533,1813,533),fill='#868e88',width=2)
            label(dest,x,586,f"{score['wins']} / 48",101,ORANGE,580)
            label(dest,x,700,'cubes placed',48,WHITE,500)
            ticks(dest,x,807,[q[0]['result']=='placed' for q in rec['heldOut']],(sec-3.5)/.86,566)
        draw_over(im,fade((sec-3.28)/.36),count)
    if sec>4.11:
        mm=round(1000*(rec['pair'][0]['samples'][-1]['height_m']-.009))
        draw_over(im,fade((sec-4.11)/.25),bracket,p,mm,fade((sec-4.11)/.4))
    return im


def airborne(i):
    im=picture('air',i)
    p=projection('air')[i]
    shade(im,'right',.48,.79,.87)
    rec=LAB['open']
    trial=rec['pair'][1]
    sec=i/FPS
    x=1230
    label(im,1820,74,'SIMULATION     /     B',24,DIM,520,True,'r')
    eyebrow(im,x,268,'TIME LEFT')
    left=round(1000*(1.6-p['t']))
    for k,ch in enumerate(str(left).rjust(3)):
        if ch!=' ':
            label(im,x+42+k*89,329,ch,142,WHITE if left else ORANGE,570,False,'m')
    label(im,x+300,363,'ms',93,WHITE if left else ORANGE,520)
    ImageDraw.Draw(im).line((x,507,1814,507),fill='#868e88',width=2)
    if p['t']>=trial['openedAt']:
        label(im,x,570,'Gripper open',50,WHITE,545)
    if sec>2.6:
        draw_over(im,fade((sec-2.6)/.43),label,x,660,f"Mean reward   {rec['results'][1]['mean']:.3f}",38,WHITE,520,True)
    if p['t']>=1.6:
        mm=round((trial['samples'][-1]['height_m']-.009)*1000)
        draw_over(im,fade((sec-3.14)/.19),bracket,p,mm)
    return im

def landing(i):
    im=picture('landing',i)
    p=projection('landing')[i]
    trial=LAB['baseline']['pair'][1]
    t=p['t']
    shade(im,'left',.49,.815,.89)
    x=107
    label(im,x,74,'SIMULATION     /     B',24,DIM,520,True)
    released=t>=trial['openedAt']
    landed=t>=trial['touchedAt']
    base=1.6-trial['restedFor']
    settled=t>=base
    elapsed=round(1e3*max(0,t-base))
    eyebrow(im,x,302,'RELEASE  +  SETTLE',accent=MINT if elapsed>=500 else ORANGE)
    label(im,x-5,371,'In hand' if not released else 'In flight' if not landed else ('At rest' if settled else 'Contact'),99,WHITE,610)
    if released:
        label(im,x,528,f"Released at {round(trial['openedAt']*1e3)} ms",40,DIM,490)
    if settled:
        width=501
        pen=ImageDraw.Draw(im)
        c=MINT if elapsed>=500 else WHITE
        pen.rectangle((x,650,x+width,660),fill='#7a817f')
        pen.rectangle((x,650,x+min(1,elapsed/700)*width,660),fill=c)
        stop=x+round(500/700*width)
        pen.line((stop,633,stop,677),fill=WHITE,width=3)
        label(im,x,709,f'{elapsed} ms',53,c,590)
        label(im,stop,722,'500 ms goal',28,DIM,510,True)
    return im


@lru_cache
def qr(size):
    code=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M,box_size=1,border=4)
    code.add_data('https://'+URL)
    code.make(fit=True)
    qr=code.make_image(fill_color='black',back_color='white').convert('RGB')
    w=round(size/qr.width)*qr.width
    return qr.resize((w,w),Image.Resampling.NEAREST)


def finish(i):
    im=picture('outro',i)
    shade(im,'left',.436,.765,.93)
    wordmark(im,102,274,86)
    def link(layer):
        code=qr(229)
        layer.paste(code,(112,496))
        x=152+code.width
        label(layer,x,559,'Try the lab',52,WHITE,560)
        label(layer,112,791,URL,32,WHITE,540)
    draw_over(im,fade((i-6)/10),link)
    return im


@lru_cache(maxsize=2)
def final_six(index):
    clip=FIELD['clips'][index]
    generator=read_frames(str(PUB/'field'/f"{clip['index']}.mp4"),pix_fmt='rgb24')
    meta=next(generator)
    assert meta['size']==(512,288) and abs(meta['fps']-10)<.01
    pictures=[]
    for data in generator:
        pictures.append(Image.frombytes('RGB',(512,288),data))
    assert len(pictures)==round(clip['seconds']*10)
    return pictures[-60:]


def titlebar(im,cx,y,letter):
    pen=ImageDraw.Draw(im)
    pen.rectangle((cx,y,cx+57,y+57),fill=INK)
    label(im,cx+28,y+10,letter,38,WHITE,620,True,'m')


def wrist(i,grades=False):
    im=Image.new('RGB',SIZE,INK)
    sec=i/FPS
    eyebrow(im,78,47,'ROBOARENA    /    WRIST CAMERAS')
    label(im,78,98,'Which gripper lets go?',66,WHITE,565)
    idx=59 if grades else min(59,int(i*10/FPS))
    n=864
    for k,x in enumerate((78,978)):
        y=199
        c=FIELD['clips'][k]
        snap=final_six(k)[idx].resize((n,486),Image.Resampling.LANCZOS)
        im.paste(snap,(x,y))
        titlebar(im,x+21,y+20,'AB'[k])
        if grades and sec>GRADE_REVEAL:
            def highlight(layer):
                pen=ImageDraw.Draw(layer)
                accent=ORANGE if k==0 else MINT
                for l,t,r,b in FIELD['probes']:
                    u,v=l*n/512+x,t*n/512+y
                    w,h=(r-l)*n/512,(b-t)*n/512
                    pen.rectangle((u-3,v-3,u+w+3,v+h+3),outline=INK,width=8)
                    pen.rectangle((u-3,v-3,u+w+3,v+h+3),outline=accent,width=4)
            draw_over(im,fade((sec-GRADE_REVEAL)/.26),highlight)
        if not grades:
            label(im,x,731,f"{c['seconds']-6+idx/10:04.1f} s",33,DIM,540,True)
            ImageDraw.Draw(im).rectangle((x,806,x+n,810),fill='#555d57')
            ImageDraw.Draw(im).rectangle((x,806,x+round(n*(i+1)/144),810),fill=ORANGE)
        else:
            def scores(layer):
                title='Gemini 3 Pro + Flash'
                label(layer,x,726,title,39,WHITE,510)
                label(layer,x+n,721,f"{c['scores'][0]['grade']}/5     {c['scores'][1]['grade']}/5",42,WHITE,555,True,'r')
            draw_over(im,fade((sec-.2)/.31),scores)
            def human(layer):
                accent=ORANGE if k==0 else MINT
                label(layer,x,800,'Human review',39,WHITE,510)
                label(layer,x+n,793,'Near miss   4/5' if not k else 'Complete   5/5',45,accent,605,False,'r')
            draw_over(im,fade((sec-GRADE_REVEAL)/.30),human)
    label(im,78,895,'Wrist footage    Lee et al.   /   RoboReward   /   CC BY 4.0',22,DIM,475)
    if grades:
        label(im,W-78,895,'Gemini 3 Preview grades    Stanford HELM   /   RoboRewardBench v0.0.1',22,DIM,475,False,'r')
    else:
        label(im,W-78,895,'Last 6 seconds   /   Endings aligned',22,DIM,475,False,'r')
    return im


def uncertain(i):
    im=Image.new('RGB',SIZE,INK)
    sec=i/FPS
    eyebrow(im,78,47,'FIELD TEST    /    B')
    label(im,78,98,'Are the jaws open?',66,WHITE,565)
    photo=Image.open(PUB/'field'/'1998.webp').convert('RGB')
    im.paste(photo.resize((1056,594),Image.Resampling.LANCZOS),(78,199))
    titlebar(im,99,219,'B')
    x=1212
    label(im,x,209,'Gemini Nano',51,WHITE,555)
    label(im,x,297,'Same frame, five requests',34,DIM,475)
    for k,run in enumerate(REPEATS):
        observed=json.loads(run['receipts'][5]['raw'])
        verdict=observed['jaws'].capitalize()
        y=393+k*84
        def request(layer):
            ImageDraw.Draw(layer).line((x,y-19,1841,y-19),fill='#58615a',width=2)
            label(layer,x,y+2,f'Run 0{k+1}',31,DIM,510,True)
            label(layer,1841,y,verdict,42,MINT if verdict=='Open' else ORANGE,590,False,'r')
        draw_over(im,fade((sec-.31-.72*k)/.16),request)
    label(im,78,825,'Unmarked final frame',33,DIM,490)
    label(im,78,895,'Lee et al.   /   RoboReward   /   CC BY 4.0',22,DIM,475)
    label(im,W-78,895,'Recorded on device   /   Chrome Prompt API',22,DIM,475,False,'r')
    return im

# Film the app as a continuous surface. Coordinates are CSS pixels measured
# on the running app by capture.mjs. The cursor and click rings are editorial.
@lru_cache(maxsize=9)
def still(name):
    return Image.open(SHOTS/f'{name}.png').convert('RGB')


def midpoint(name,key):
    x,y,w,h=RECTS[name][key]
    return (x+w/2,y+h/2)


def movie(folder,i):
    with Image.open(SHOTS/folder/f'{i:04}.jpg') as source:
        return source.convert('RGB')


@lru_cache(maxsize=1)
def arrow():
    pointer=Image.new('RGBA',(136,164),(0,0,0,0))
    points=[(13,11),(14,110),(41,86),(64,139),(85,129),(62,79),(100,77)]
    pen=ImageDraw.Draw(pointer)
    pen.polygon(points,fill=WHITE)
    pen.line(points+points[:1],fill=INK,width=7,joint='curve')
    return pointer.resize((64,77),Image.Resampling.LANCZOS)


def point_to(im,x,y,phase):
    if -.29<=phase<=.09:
        a=clamp((phase+.29)/.29)
        radius=round(34-17*a)
        ImageDraw.Draw(im).ellipse((x-radius,y-radius,x+radius,y+radius),outline='#ed5027',width=5)
    ptr=arrow()
    im.paste(ptr,(round(x)-6,round(y)-6),ptr)


def screen(source,camera,point=None):
    im=still(source) if isinstance(source,str) else source
    cx,cy,width=camera
    height=width*9/16
    x=min(1280-width,max(0,cx-width/2))
    y=min(768-height,max(0,cy-height/2))
    scale=im.width/1280
    box=tuple(d*scale for d in (x,y,x+width,y+height))
    frame=im.transform(SIZE,Image.Transform.EXTENT,box,resample=Image.Resampling.BICUBIC)
    if point:
        xy,phase=point
        point_to(frame,round((xy[0]-x)*W/width),round((xy[1]-y)*W/width),phase)
    return frame


def move(t,name,control,click,origin,travel=.67):
    destination=midpoint(name,control)
    if t<click-travel or t>click+.14:
        return None
    u=fade((t-click+travel)/travel)
    a,b=destination
    return ((mix(origin[0],a,u),mix(origin[1],b,u)-18*math.sin(u*math.pi)),t-click)


def ribbon(im,text,at=(68,62),color=WHITE):
    x,y=at
    n=29
    w=font(n,540,True).getlength(text)
    ImageDraw.Draw(im).rounded_rectangle((x,y,x+w+48,y+63),radius=5,fill=INK)
    label(im,x+24,y+20,text,n,color,540,True)

def early_hold(t):
    """First 100 ms of the required hold from 120 Hz telemetry. The separate
    240 Hz contact and speed referee supplies the 21 ms shortfall."""
    im=Image.new('RGB',SIZE,INK)
    pen=ImageDraw.Draw(im)
    left,right=LATE
    series=[[s for s in q['samples'] if 1.1<=s['t']<=1.2] for q in LATE]
    assert all(len(a)==13 for a in series)
    miss=round(1000*(.5-left['restedFor']))
    assert miss==21 and right['restedFor']>=.5
    eyebrow(im,107,82,'CUBE SPEED     /     START OF THE HOLD',DIM)
    label(im,101,157,f'{miss} ms too late',104,WHITE,590)
    left_x,right_x=133,1787
    bottom=821
    limit=bottom-20*8
    def project(sample):
        return (round(mix(left_x,right_x,(sample['t']-1.1)*10)),round(bottom-sample['speed_mps']*8000))
    for i in range(0,13,3):
        x=project(series[0][i])[0]
        pen.line((x,330,x,bottom),fill='#353b37',width=2)
        label(im,x,864,f"{series[0][i]['t']:.3f} s",31,DIM,495,True,'m')
    for x in range(left_x,right_x,28):
        pen.line((x,limit,x+15,limit),fill='#a2aba3',width=3)
    label(im,right_x-12,588,'Limit   20 mm/s',42,DIM,540,False,'r')
    # Draw the actual sampled segments, retaining the crossing between samples.
    for n,a in enumerate(series):
        points=[project(s) for s in a]
        color=MINT if n else ORANGE
        for k,(x,y) in enumerate(points):
            if k:
                u=clamp((t*15+1.6)-(k-1))
                px,py=points[k-1]
                if u>0:
                    pen.line((px,py,round(mix(px,x,u)),round(mix(py,y,u))),fill=color,width=5 if n else 8)
                if u<1:break
            d=12 if k==0 else 6 if n else 9
            pen.ellipse((x-d,y-d,x+d,y+d),fill=color)
    first=series[0][0]['speed_mps']*1000
    label(im,186,319,f'Left   {first:.1f} mm/s',57,ORANGE,580)
    label(im,right_x-12,746,'Right   0 mm/s',42,MINT,540,False,'r')
    return im


def screen_story(key,i):
    t=i/FPS
    n=CUTS[key]['frames']
    if key=='lab':
        # Establish the real, unzoomed view and run the actual playback.
        frame=movie('motion',i-4) if 4<=i<87 else movie('motion',0) if i<4 else 'lab'
        cam=curve(t,[(0,640,339,1208),(3.16,640,339,1208),
                     (5.40 if EXTENDED else 4.18,837,407,867),(6.2 if EXTENDED else 4.67,850,419,910)])
        pt=move(t,'lab','next',(n-2)/FPS,(908,521),.76)
        return screen(frame,cam,pt)
    if key=='inspect':
        # The paired log uses the original distance reward on both physical traces.
        if EXTENDED:
            cam=curve(t,[(0,640,377,1250),(1.05,640,377,1250),(2.5,818,437,866),(3.22,818,437,866),(5.03,849,305,830),(7.2,853,324,801)])
        else:
            cam=curve(t,[(0,640,377,1250),(.72,640,377,1250),(2.34,837,332,894),
                         (2.83,837,332,894),(3.73,853,324,801)])
        point=None
        if INSPECT_CLICK-.93<t<INSPECT_CLICK+.03:
            u=fade((t-INSPECT_CLICK+.93)/.84)
            point=((mix(936,1148,u),mix(526,122,u)),t-INSPECT_CLICK)
        return screen('audit' if t>=INSPECT_CLICK else 'inspect',cam,point)
    if key=='naive':
        cam=curve(t,[(0,860,274,833),(1.6,940,228,581),(2.5,940,228,581),(3.32,923,247,632)])
        return screen('lab' if t<1.89 else 'naive',cam,move(t,'lab','open',1.89,(851,309),.79))
    if key=='gemini':
        if LIVE:
            source='device' if t<1.58 else 'working' if t<2.86 else 'result'
            cam=curve(t,[(0,640,297,864),(1.3,636,297,806),(2.6,636,297,806),(4.08,640,297,806),(6.35,640,297,806)])
            frame=screen(source,cam,move(t,'device','request',1.58,(426,323),.8))
            if 1.61<t<4.41:
                note=f"CHROME   /   {LIVE['elapsedMs']/1000:.1f} s WAIT SHORTENED"
                draw_over(frame,min(fade((t-1.61)/.16),fade((4.41-t)/.25)),ribbon,note,(66,951))
        else:
            frame=screen('sheet',(640,297,855))
            ribbon(frame,'SAVED GEMINI NANO RESPONSE',(64,944))
        return frame
    if key=='short':
        cam=curve(t,[(0,640,297,806),(1.37,642,292,791),(1.82,642,292,791),(3.16,825,356,365),(4.45,825,356,365)])
        return screen(('result' if LIVE else 'sheet') if t<1.16 else 'short',cam,move(t,'fixed','select100',1.16,(612,292),.75))
    if key=='fixed':
        cam=curve(t,[(0,640,297,807),(.92,640,297,807),(2.12,825,418,372),(2.94,825,418,372),(4.23,640,478,817)])
        pt=move(t,'short','select500',.61,(512,271),.54) or move(t,'fixed','train',4.395,(813,424),.83)
        return screen('short' if t<.61 else 'fixed',cam,pt)
    if key=='wins':
        return screen('wins',curve(t,[(0,912,428,713),(1.59,861,460,833),(2.35,787,477,1005)]))
    if key=='lag':
        click=1.94
        cam=curve(t,[(0,787,477,1005),(1.55,922,561,664),(2.04,922,561,664),(2.7,921,432,713),(3.92,921,432,713),(4.82,900,561,710)])
        if t<click:
            src='wins'
        elif t<click+53/FPS:
            src=movie('delay',max(0,round((t-click)*FPS-.5)))
        else:
            src='lag'
        return screen(src,cam,move(t,'wins','cta',click,(815,533),.94))
    if key=='late':
        cam=curve(t,[(0,900,561,710),(.78,912,546,608),(2.92,922,552,704)])
        frame=screen('lag',cam)
        missed=round((.5-LAB['lag']['pair'][1]['restedFor'])*1000)
        draw_over(frame,fade((t-.35)/.3),ribbon,f'{missed} ms SHORT OF 500 ms',(69,62),ORANGE)
        return frame
    if key=='train':
        click=1.21
        cam=curve(t,[(0,922,552,704),(1.35,922,552,704),(2.08,908,443,740),(3.68,908,443,740),(5.1,707,564,870)])
        if t<click:
            src='lag'
        elif t<click+71/FPS:
            src=movie('retrained',max(0,round((t-click)*FPS-.5)))
        else:
            src='trained'
        frame=screen(src,cam,move(t,'lag','cta',click,(821,579),.79))
        if t>4.4:
            draw_over(frame,fade((t-4.4)/.2),ribbon,'OPEN COMMAND    700 ms to 550 ms',(69,62),MINT)
        return frame
    if key=='fresh':
        cam=curve(t,[(0,707,564,870),(1.22,640,430,1201)])
        frame=screen('trained',cam)
        if t<.38:draw_over(frame,fade((.38-t)/.31),ribbon,'OPEN COMMAND    700 ms to 550 ms',(69,62),MINT)
        return frame
    if key=='repair':
        # The first captured run, with sensor logs, including its wrong turn.
        if t<1.89:
            cam=curve(t,[(0,640,379,1279),(.85,640,413,1204),(1.8,906,568,674)])
            return screen('puzzle',cam,move(t,'puzzle','reveal',1.89,(657,394),.86))
        if t<5.39:
            cam=curve(t,[(1.89,350,378,580),(2.94,350,378,580),(3.78,930,378,580),(5.39,930,378,580)])
            return screen('height',cam,move(t,'height','choice',5.39,(910,324),.72))
        return screen('almost',curve(t,[(5.39,988,136,461),(6.16,988,136,461)]))
    if key=='reject':
        if t<1.72:
            cam=curve(t,[(0,408,207,694),(1.72,408,207,694)])
            return screen('almost',cam)
        cam=curve(t,[(1.72,333,283,612),(2.68,333,283,612),(3.45,930,296,580),
                     (4.47,930,296,580),(5.40,333,283,612)])
        return screen('refused',cam,move(t,'refused','back',5.94,(718,328),1.1))
    if key=='revise':
        if t<1.75:
            return early_hold(t)
        if t<3.68:
            return screen('spike',(930,378,580),move(t,'spike','choice',3.68,(781,398),.8))
        return screen('perfect',(987,140,462))
    if key=='export':
        return export_view(t)
    raise ValueError(key)


def export_view(t):
    cam=curve(t,[(0,642,364,1241),(.29,642,364,1241),(1.19,1029,207,527)])
    im=matte(screen('cleared',cam,move(t,'cleared','suite',1.39,(773,291),.85)))
    if t<1.53:
        return im
    def output(canvas):
        ImageDraw.Draw(canvas).rectangle((0,0,W,H),fill=INK)
        eyebrow(canvas,104,108,'EXPORTED PYTHON     /     LOCAL RUN',DIM)
        label(canvas,104,229,'$ python3 check_trials.py',54,WHITE,540,True)
        pen=ImageDraw.Draw(canvas)
        pen.line((104,358,W-108,358),fill='#525a54',width=2)
        elapsed=t-1.53
        for k,row in enumerate(CHECKS[-6:-1]):
            if elapsed>.05+k*.14:
                label(canvas,104,411+80*k,row,50,DIM,495,True,maxw=1690)
        if elapsed>.88:
            label(canvas,104,816,CHECKS[-1],78,MINT,575)
    draw_over(im,fade((t-1.53)/.21),output)
    return im


# Leave a dedicated strip for captions on captured UI. Every control and
# reward value stays visible, including the lower row of action buttons.
@lru_cache(maxsize=1)
def inset_mask():
    mask=Image.new('L',(1664,936),0)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,1663,935),radius=10,fill=255)
    return mask


def matte(im):
    out=Image.new('RGB',SIZE,INK)
    out.paste(im.resize((1664,936),Image.Resampling.LANCZOS),(128,14),inset_mask())
    return out


@lru_cache(maxsize=None)
def layout(key):
    return tuple(cues(key,CUTS[key]['caption'],CUTS[key]['frames']))


def burn(im,key,i):
    words=next((s for a,b,s in layout(key) if a<=i<b),None)
    if words:
        cinema=key in ('problem','hero','air','landing','outro')
        tag=subtitle(words,cinema)
        im.paste(tag,((W-tag.width)//2,932 if cinema else 957),tag)
    return im


def clean(key,i):
    if key=='problem':return picture('cup',i)
    if key=='hero':return intro(i)
    if key=='air':return airborne(i)
    if key=='wrist':return wrist(i)
    if key=='grades':return wrist(i,True)
    if key=='uncertain':return uncertain(i)
    if key=='landing':return landing(i)
    if key=='outro':return finish(i)
    im=screen_story(key,i)
    if key=='revise' and i/FPS<1.75:return im
    if key=='export':return im
    return matte(im)


def draw(key,i):
    return burn(clean(key,i),key,i)


def thumbnails():
    for scene,index,cx in [('hero',161,680),('air',101,685),('landing',183,1246)]:
        im=picture(scene,index)
        im=im.crop((cx-651,75,cx+651,1025)).resize((720,525),Image.Resampling.LANCZOS)
        im.save('public/'+scene+'.webp',quality=91,method=6)


def artwork():
    thumbnails()
    im=picture('cover',0)
    shade(im,'left',.457,.73,.95)
    wordmark(im,93,90,54)
    eyebrow(im,100,370,'MEAN REWARD')
    label(im,85,445,'1.000',214,WHITE,610)
    label(im,99,712,'It never let go.',106,WHITE,595)
    ticks(im,100,897,[False]*48,1,726)
    bracket(im,projection('cover')[0],103)
    im.save('docs/cover.jpg',quality=95,subsampling=0)
    im.save('public/demo.webp',quality=92,method=6)
    im.crop((0,36,W,H-36)).resize((1200,630),Image.Resampling.LANCZOS).save('public/preview.jpg',quality=94,subsampling=0)


def review():
    into=RUN/'contact'
    into.mkdir(exist_ok=True)
    thumbs=[]
    for cue in TIMING:
        k=cue['key']
        print('Contact',k,flush=True)
        for j,at in enumerate((.1,.46,.87)):
            n=round((cue['frames']-1)*at)
            im=draw(k,n)
            im.save(into/f'{k}-{j}.jpg',quality=92,subsampling=0)
            thumbs.append(im.resize((512,288),Image.Resampling.LANCZOS))
    for start in range(0,len(thumbs),12):
        out=Image.new('RGB',(1536,288*min(4,(len(thumbs)-start)//3)),PAPER)
        for j,im in enumerate(thumbs[start:start+12]):
            out.paste(im,(j%3*512,j//3*288))
        out.save(into/f'pass-{start//12}.jpg',quality=91)


def video_pipe(output):
    # Identical closed-GOP settings so the shared ten seconds can be joined
    # to either edit without encoding a previously compressed image again.
    args=[get_ffmpeg_exe(),'-y','-hide_banner','-loglevel','error',
        '-f','rawvideo','-pix_fmt','rgb24','-s','1920x1080','-r',str(FPS),'-i','pipe:0',
        '-an','-c:v','libx264','-threads','4','-preset','slow','-crf','16','-g','48','-bf','3',
        '-vf','scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=lanczos,format=yuv420p',
        '-pix_fmt','yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',str(output)]
    return subprocess.Popen(args,stdin=subprocess.PIPE)


def encode(section):
    is_opening=section=='opening'
    assert CUTS['problem']['start']==0 and CUTS['problem']['frames']==INTRO_FRAMES
    if not is_opening:
        assert LIVE and LIVE['elapsedMs']>0
        for shot,n in [('hero',168),('air',108),('landing',184),('outro',120)]:
            assert len(projection(shot))==CUTS[shot]['frames']==n
    else:
        for i in range(INTRO_FRAMES):
            assert (CINEMA/'cup-1920-48'/f'{i:04}.png').is_file(),i
    # Both cuts have an open-caption master. The shorter cut has a clean
    # browser copy for the default, user-toggleable WebVTT track as well.
    folder=ROOT if is_opening else RUN
    variants=['','-clean'] if is_opening or not EXTENDED else ['']
    temp={v:folder/(section+v+'.pending.mp4') for v in variants}
    pipes={v:video_pipe(path) for v,path in temp.items()}
    try:
        for q in TIMING[:1] if is_opening else TIMING[1:]:
            print(q['start'],q['key'],q['frames'],flush=True)
            for i in range(q['frames']):
                frame=clean(q['key'],i)
                if '-clean' in pipes:
                    pipes['-clean'].stdin.write(frame.tobytes())
                pipes[''].stdin.write(burn(frame,q['key'],i).tobytes())
    finally:
        for p in pipes.values():
            p.stdin.close()
        results=[p.wait() for p in pipes.values()]
    if any(results):raise RuntimeError(results)
    for v,path in temp.items():
        path.replace(folder/(section+v+'.mp4'))


def assemble():
    for v in ([''] if EXTENDED else ['','-clean']):
        sequence=RUN/('join'+v+'.txt')
        # Relative names avoid escaping user paths in the concat manifest.
        rel='../' if EXTENDED else ''
        sequence.write_text(f"file '{rel}opening{v}.mp4'\nfile 'body{v}.mp4'\n")
        out=RUN/('master'+v+'.mp4')
        args=[get_ffmpeg_exe(),'-y','-hide_banner','-v','error',
              '-f','concat','-safe','0','-i',str(sequence),'-i',str(RUN/'mix.wav'),
              '-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-ar','48000','-b:a','192k',
              '-movflags','+faststart','-metadata','title=Failure Lens | A perfect failure',
              '-metadata','comment=Real wrist clips from RoboReward by Tony Lee et al., CC BY 4.0. https://creativecommons.org/licenses/by/4.0/ Full credits in docs/third-party.md.',
              '-metadata:s:a:0','language=eng',str(out)]
        subprocess.run(args,check=True)
        out.replace(OUTPUT/('demo'+v+'.mp4'))
    print(TOTAL,'frames',TOTAL/FPS,'seconds')


def render(part):
    if part in ('opening','all') and not (EXTENDED and part=='all'):
        encode('opening')
    if part in ('body','all'):
        encode('body')
    if part in ('assemble','all'):
        assemble()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--review',action='store_true')
    parser.add_argument('--extended',action='store_true')
    parser.add_argument('--cover',action='store_true')
    parser.add_argument('--shot')
    parser.add_argument('--part',choices=['opening','body','assemble','all'],default='all')
    parser.add_argument('--index',type=int,default=0)
    opts=parser.parse_args()
    PREVIEW=opts.review or bool(opts.shot)
    if opts.cover:artwork()
    elif opts.review:review()
    elif opts.shot:draw(opts.shot,opts.index).save(RUN/f'{opts.shot}-{opts.index}.png')
    else:render(opts.part)
