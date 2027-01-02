"""Synthesize the English narration locally and build the 24 fps cue sheet."""
import json
from pathlib import Path
import hashlib
import re

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro

DIR=Path(".work/demo")
MODEL=Path(".work/narrator")
RATE=24000
FPS=24
VOICE="af_heart"
SPEED=1.015
DIR.joinpath("voice").mkdir(parents=True,exist_ok=True)


def synthesizer():
    options=ort.SessionOptions()
    options.intra_op_num_threads=3
    options.inter_op_num_threads=1
    session=ort.InferenceSession(str(MODEL/"kokoro-v1.0.onnx"),sess_options=options,providers=["CPUExecutionProvider"])
    return Kokoro.from_session(session,str(MODEL/"voices-v1.0.bin"))


def stamp(frame):
    msec=round(1000*frame/FPS)
    return f"00:{msec//60000:02}:{msec//1000%60:02}.{msec%1000:03}"


def wrap(phrase):
    if len(phrase)<=43:
        return phrase
    choices=[(phrase[:i], phrase[i+1:]) for i,c in enumerate(phrase) if c==" "]
    lines=min(choices, key=lambda pair: max(map(len,pair)))
    assert max(map(len,lines))<=45, phrase
    return "\n".join(lines)


def captions(message, wav, lead, frames):
    """Snap sentence cuts to the central pause in the recorded narration."""
    phrases=re.split(r"(?<=[.?]) ",message)
    if len(message)>84 and len(phrases)==1:
        choices=[i for i,c in enumerate(message) if c==" " and 26<=i<=len(message)-26]
        i=min(choices, key=lambda i: abs(i-len(message)/2) - 15*(message[i-1]==","))
        if " scores for " in message:
            i=message.index(" for ")
        phrases=[message[:i],message[i+1:]]
    quiet=np.sqrt(np.mean(wav[:len(wav)//240*240].reshape(-1,240)**2,axis=1))<.006
    bounds=np.nonzero(np.diff(np.r_[0,quiet.astype(int),0]))[0].reshape(-1,2)
    pauses=[(lead+(a+b)/200,(b-a)/100) for a,b in bounds if b-a>=8]
    start=0
    for j,phrase in enumerate(phrases):
        last=j==len(phrases)-1
        guess=lead+len(wav)/RATE*sum(map(len,phrases[:j+1]))/sum(map(len,phrases))
        gaps=[(at,d) for at,d in pauses if abs(at-guess)<.95 and start+FPS<at*FPS<frames-FPS]
        if not last and gaps:
            guess=min(gaps,key=lambda pair: abs(pair[0]-guess)-1.4*pair[1])[0]
        end=frames if last else round(guess*FPS)
        if last and end-start>FPS*6:
            end=min(end, round((len(wav)/RATE+lead+.25)*FPS))
        yield start,end,wrap(phrase)
        start=end


def main():
    story=json.loads(Path("demo/story.json").read_text())
    tts=None
    timeline=[]
    segments=[]
    cursor=0
    subtitles=["WEBVTT",""]
    for i,(key,chapter,message) in enumerate(story):
        speech=message
        identity=hashlib.sha256(f"{VOICE}_{SPEED}_{speech}".encode()).hexdigest()[:12]
        path=DIR/"voice"/f"{key}_{identity}.wav"
        if not path.exists():
            tts=tts or synthesizer()
            wav,rate=tts.create(speech,voice=VOICE,speed=SPEED,lang="en-us",sentence_pause=.17)
            assert rate==RATE
            sf.write(path,wav,RATE)
        wav,rate=sf.read(path)
        # Keep a little room at the start and end of each cut.
        lead={"hero":.46,"air":.30,"wrist":.27,"landing":1.06,"outro":.20}.get(key,.18)
        # Hold the punchline until the camera has tracked the orange cube.
        if key=="hero":
            chunks=wav[:len(wav)//240*240].reshape(-1,240)
            quiet=np.sqrt(np.mean(chunks**2,axis=1))<.005
            spans=np.nonzero(np.diff(np.r_[0,quiet.astype(int),0]))[0].reshape(-1,2)
            a,b=max(((a,b) for a,b in spans if len(chunks)*.38<a<len(chunks)*.8),key=lambda ab:ab[1]-ab[0])
            split=(a+b)*120
            wav=np.concatenate([wav[:split],np.zeros(round(.83*rate)),wav[split:]])
        tail=.24 if i+1<len(story) else 1.3
        before=np.zeros(round(lead*RATE))
        frames=int(np.ceil((len(wav)/rate+lead+tail)*FPS))
        minimum={"hero":168,"wrist":144,"air":108,"landing":184,"outro":120,"short":108,"fixed":108,"uncertain":145,"lag":117}
        frames=max(frames,minimum.get(key,0))
        pad=np.zeros(frames*(RATE//FPS)-len(wav)-len(before))
        norm=min(.10/np.maximum(.0001,np.sqrt(np.mean(wav**2))),.94/np.max(abs(wav)))
        segments.extend((before,wav*norm,pad))
        print(key,f"{frames/FPS:.2f}s",cursor/FPS,flush=True)
        for begin,end,words in captions(message,wav,lead,frames):
            subtitles.extend([f"{stamp(cursor+begin)} --> {stamp(cursor+end)}",words,""])
        timeline.append(dict(key=key,chapter=chapter,caption=message,start=cursor,frames=frames))
        cursor+=frames
    print("TOTAL",cursor,FPS,cursor/FPS)
    (DIR/"timing.json").write_text(json.dumps(timeline,indent=2,ensure_ascii=False)+"\n")
    chapters=[]
    for cue in timeline:
        name=cue["chapter"]
        if not chapters or chapters[-1]["title"]!=name:
            chapters.append(dict(title=name,start=round(cue["start"]/FPS,4),text=cue["caption"]))
        else:
            chapters[-1]["text"]+=" "+cue["caption"]
    Path("src/chapters.json").write_text(json.dumps(chapters,indent=2,ensure_ascii=False)+"\n")
    Path("src/film.json").write_text(json.dumps({"frames":cursor,"fps":FPS},indent=2)+"\n")
    sf.write(DIR/"narration.wav",np.concatenate(segments),RATE)
    Path("public/demo.vtt").write_text("\n".join(subtitles).rstrip()+"\n")


if __name__=="__main__":
    main()
