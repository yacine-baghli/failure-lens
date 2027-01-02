"""Synthesize the English narration locally and build the 24 fps cue sheet."""

import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
import soundfile as sf
from editions import EXTENDED, FPS, INTRO_FRAMES, METADATA, OUTPUT, RUN, SCHEDULE, WORK
from editions import story as read_story
from kokoro_onnx import Kokoro
from subtitles import emit

DIR = WORK
MODEL = Path(".work/narrator")
RATE = 24000
VOICE = "af_heart"
SPEED = 1.015
DIR.joinpath("voice").mkdir(parents=True, exist_ok=True)


def synthesizer():
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(
        str(MODEL / "kokoro-v1.0.onnx"), sess_options=options, providers=["CPUExecutionProvider"]
    )
    return Kokoro.from_session(session, str(MODEL / "voices-v1.0.bin"))


def main():
    story = read_story()
    tts = None
    timeline = []
    segments = []
    cursor = 0
    for i, (key, chapter, message) in enumerate(story):
        speech = message
        speed = 0.895 if key == "problem" else SPEED
        identity = hashlib.sha256(f"{VOICE}_{speed}_{speech}".encode()).hexdigest()[:12]
        path = DIR / "voice" / f"{key}_{identity}.wav"
        if not path.exists():
            tts = tts or synthesizer()
            wav, rate = tts.create(speech, voice=VOICE, speed=speed, lang="en-us", sentence_pause=0.17)
            assert rate == RATE
            sf.write(path, wav, RATE)
        wav, rate = sf.read(path)
        # Keep a little room at the start and end of each cut.
        lead = {
            "problem": 0.49,
            "hero": 0.46,
            "air": 0.30,
            "wrist": 0.27,
            "landing": 1.06,
            "outro": 0.20,
        }.get(key, 0.18)
        # Leave room to see where the arm stops. Cut on the second sentence.
        if key == "problem":
            # This pinned reading has a pause after "water" and after "close".
            # Insert room tone only in those gaps. Do not time-stretch the voice.
            for seconds, pause in [(5.75, 0.65), (3.32, 0.36)]:
                at = round(seconds * rate)
                assert abs(wav[at - 240 : at + 240]).max() < 0.02
                wav = np.concatenate([wav[:at], np.zeros(round(pause * rate)), wav[at:]])
        # Hold the punchline until the camera has tracked the orange cube.
        if key == "hero":
            chunks = wav[: len(wav) // 240 * 240].reshape(-1, 240)
            quiet = np.sqrt(np.mean(chunks**2, axis=1)) < 0.005
            spans = np.nonzero(np.diff(np.r_[0, quiet.astype(int), 0]))[0].reshape(-1, 2)
            a, b = max(
                ((a, b) for a, b in spans if len(chunks) * 0.38 < a < len(chunks) * 0.8),
                key=lambda ab: ab[1] - ab[0],
            )
            split = (a + b) * 120
            wav = np.concatenate([wav[:split], np.zeros(round(0.83 * rate)), wav[split:]])
        tail = 0.24 if i + 1 < len(story) else 1.3
        before = np.zeros(round(lead * RATE))
        frames = int(np.ceil((len(wav) / rate + lead + tail) * FPS))
        minimum = {
            "hero": 168,
            "wrist": 144,
            "air": 108,
            "landing": 184,
            "outro": 120,
            "short": 108,
            "fixed": 108,
            "uncertain": 145,
            "lag": 117,
        }
        if key == "problem":
            assert frames <= INTRO_FRAMES
            frames = INTRO_FRAMES
        if key in SCHEDULE:
            assert frames <= SCHEDULE[key], (key, frames, SCHEDULE[key])
            frames = SCHEDULE[key]
        else:
            frames = max(frames, minimum.get(key, 0))
        pad = np.zeros(frames * (RATE // FPS) - len(wav) - len(before))
        norm = min(0.10 / np.maximum(0.0001, np.sqrt(np.mean(wav**2))), 0.94 / np.max(abs(wav)))
        segments.extend((before, wav * norm, pad))
        print(key, f"{frames / FPS:.2f}s", cursor / FPS, flush=True)
        timeline.append(
            {"key": key, "chapter": chapter, "caption": message, "start": cursor, "frames": frames}
        )
        cursor += frames
    print("TOTAL", cursor, FPS, cursor / FPS)
    assert cursor == (3067 if EXTENDED else 2856), cursor
    (RUN / "timing.json").write_text(json.dumps(timeline, indent=2, ensure_ascii=False) + "\n")
    chapters = []
    for cue in timeline:
        name = cue["chapter"]
        if not chapters or chapters[-1]["title"] != name:
            chapters.append(
                {"title": name, "start": round(cue["start"] / FPS, 4), "text": cue["caption"]}
            )
        else:
            chapters[-1]["text"] += " " + cue["caption"]
    (METADATA / "chapters.json").write_text(json.dumps(chapters, indent=2, ensure_ascii=False) + "\n")
    sf.write(RUN / "narration.wav", np.concatenate(segments), RATE)
    emit(timeline)
    # A new voice take or caption edit may leave the frame count unchanged.
    revision = hashlib.sha256((RUN / "narration.wav").read_bytes() + (OUTPUT / "demo.vtt").read_bytes())
    film = {"frames": cursor, "fps": FPS, "revision": revision.hexdigest()[:12]}
    (METADATA / "film.json").write_text(json.dumps(film, indent=2) + "\n")


if __name__ == "__main__":
    main()
