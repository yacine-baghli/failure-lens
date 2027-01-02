"""English subtitle cue sheet. Local frame offsets were checked against the
voice waveform and word timestamps. Keep each line on a natural phrase.
"""

import re

from editions import EXTENDED, FPS, OUTPUT

# A cue starts near the first audible syllable of a sentence or phrase.
# Offsets are relative to each shot at 24 fps.
STARTS = {
    "problem": (0, 102, 172),
    "hero": (6, 99),
    "lab": (0, 60),
    "inspect": (0, 65),
    "naive": (0, 33),
    "air": (0, 50),
    "wrist": (0, 42, 90),
    "grades": (0, 69),
    "uncertain": (0, 71),
    "gemini": (0, 74),
    "short": (0, 44),
    "fixed": (0, 64),
    "landing": (21, 54, 89),
    "wins": (0,),
    "lag": (0, 67),
    "late": (0,),
    "train": (0, 44),
    "fresh": (0,),
    "repair": (0, 48),
    "reject": (0, 34, 80),
    "revise": (0, 42, 88),
    "export": (0, 62),
    "outro": (0,),
}
BREAKS = {
    "problem": "it may never",
    "lab": "a robot’s scoring rules",
    "gemini": "I could run",
    "revise": "and keeps every placement.",
}
if EXTENDED:
    STARTS.update(
        lab=(0, 55, 117),
        inspect=(0, 32, 99),
        grades=(0, 39, 117),
        uncertain=(0, 77),
        gemini=(0, 46, 96),
        export=(0, 65),
    )
    BREAKS.update(grades="two Gemini models", gemini="I can run")


def written(message):
    # Display counts and measurements the way they appear in the app.
    for words, digits in [
        ("Forty-eight", "48"),
        ("forty-eight", "48"),
        ("a hundred and eighty", "180"),
        ("a hundred and fifty", "150"),
        ("a hundred and ninety-one", "191"),
        ("fourteen labels", "14 labels"),
        ("sixteen pass", "16 pass"),
        ("eleven", "11"),
        ("eight milliseconds", "8 milliseconds"),
    ]:
        message = message.replace(words, digits)
    return message


def cues(key, message, frames):
    text = written(message)
    phrases = re.sub(r"(?<=[.?]) ", "\n", text)
    if key in BREAKS:
        word = BREAKS[key]
        assert " " + word in phrases, key
        phrases = phrases.replace(" " + word, "\n" + word)
    parts = phrases.splitlines()
    starts = STARTS[key]
    assert len(starts) == len(parts), (key, parts, starts)
    for i, (begin, words) in enumerate(zip(starts, parts)):
        end = starts[i + 1] if i + 1 < len(parts) else (157 if key == "landing" else frames)
        assert FPS <= end - begin <= 6 * FPS and end <= frames, (key, begin, end)
        assert len(words) <= 57, words
        assert len(words) * FPS / (end - begin) <= 20.2, (key, words)
        yield begin, end, words


def stamp(frame):
    ms = round(1000 * frame / FPS)
    return f"00:{ms // 60000:02}:{ms // 1000 % 60:02}.{ms % 1000:03}"


def emit(timeline):
    vtt = ["WEBVTT", ""]
    srt = []
    for q in timeline:
        for start, stop, words in cues(q["key"], q["caption"], q["frames"]):
            a, b = stamp(q["start"] + start), stamp(q["start"] + stop)
            when = f"{a} --> {b}"
            vtt.extend([when, words, ""])
            srt.append(f"{len(srt) + 1}\n{when.replace('.', ',')}\n{words}")
    (OUTPUT / "demo.vtt").write_text("\n".join(vtt).rstrip() + "\n", encoding="utf8")
    (OUTPUT / "demo.srt").write_text("\n\n".join(srt) + "\n", encoding="utf8")
    print(len(srt), "English subtitles")
