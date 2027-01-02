"""Verify a finished film, captions, audio and QR without the Blender or speech caches."""

import argparse
import json
import re
import subprocess
from itertools import pairwise
from pathlib import Path

import numpy as np
import zxingcpp
from editions import EXTENDED, FPS, INTRO_FRAMES, METADATA, OUTPUT, story
from imageio_ffmpeg import get_ffmpeg_exe, read_frames
from lettering import W, subtitle
from PIL import Image
from subtitles import written

URL = "https://yacine-baghli.github.io/failure-lens/"


def stamp(s):
    h, m, t = s.split(":")
    return int(h) * 3600 + int(m) * 60 + float(t)


def check_script(folder, frames, chapters):
    lines = story()
    narration = " ".join(item[2] for item in lines)
    assert " ".join(item["text"] for item in chapters) == narration
    assert chapters[0]["start"] == 0 and chapters[0]["text"] == lines[0][2]
    assert chapters[1]["start"] == INTRO_FRAMES / FPS == 10
    assert all(a["start"] < b["start"] < frames / FPS for a, b in pairwise(chapters))
    cues = (folder / "demo.vtt").read_text(encoding="utf8").strip().split("\n\n")
    assert cues.pop(0) == "WEBVTT"
    assert len(cues) == (51 if EXTENDED else 47)
    text, srt = [], []
    active = [None] * frames
    previous = 0
    for index, cue in enumerate(cues, 1):
        interval, words = cue.splitlines()
        start, stop = map(stamp, interval.split(" --> "))
        assert previous <= start < stop and 1 <= stop - start <= 6
        assert len(words) / (stop - start) < 20.3
        a, b = round(start * FPS), round(stop * FPS)
        assert max(abs(a / FPS - start), abs(b / FPS - stop)) <= 0.00051
        assert b <= frames
        active[a:b] = [words] * (b - a)
        previous = stop
        text.append(words)
        srt.append(f"{index}\n{interval.replace('.', ',')}\n{words}")
    assert " ".join(text) == written(narration)
    assert " ".join(text[:3]) == chapters[0]["text"]
    assert all(active[:INTRO_FRAMES]) and active[INTRO_FRAMES] is None
    assert abs(previous - frames / FPS) < 0.001
    assert (folder / "demo.srt").read_text(encoding="utf8") == "\n\n".join(srt) + "\n"
    print(f"{len(cues)} subtitles, {len(chapters)} chapters, {frames} frames, {frames / FPS:.4f} s")
    return active


def masks(words):
    """Build glyph masks at decode resolution, for both permitted baselines."""
    tag = subtitle(words, True)
    x = (W - tag.width) // 2
    for y in (932, 957):
        strip = Image.new("RGB", (W, 164))
        strip.paste(tag, (x, y - 916), tag)
        ref = strip.convert("L").resize((W // 2, 82), Image.Resampling.LANCZOS)
        area = np.s_[(y - 916) // 2 + 3 : (y - 916) // 2 + 43, x // 2 + 5 : (x + tag.width) // 2 - 5]
        yield area, np.asarray(ref)[area] >= 128


def overlap(pixels, area, reference):
    # Intersection over union of the intended letters and bright pixels.
    actual = pixels[area] >= 128
    return np.count_nonzero(actual & reference) / np.count_nonzero(actual | reference)


def check_pixels(path, active, checks, templates, subtitled):
    # Read every frame to catch one-frame timing slips or a missing final cue.
    decoder = read_frames(
        str(path),
        pix_fmt="rgb24",
        input_params=["-threads", "3"],
        output_params=["-vf", "scale=960:540:flags=lanczos", "-threads", "2"],
    )
    meta = next(decoder)
    assert meta["fps"] == FPS and meta["source_size"] == (1920, 1080)
    assert meta["codec"] == "h264" and "yuv420p" in meta["pix_fmt"]
    assert abs(meta["duration"] - len(active) / FPS) < 0.02
    coverage = []
    for i, pixels in enumerate(decoder):
        words = active[i]
        if words:
            # Luma and green have nearly identical edges for white type.
            band = np.frombuffer(pixels, np.uint8, offset=458 * 960 * 3).reshape(82, 960, 3)[:, :, 1]
            score = max(overlap(band, *mask) for mask in templates[words])
            assert score > 0.88 if subtitled else score < 0.5, (path, i, score, words)
            coverage.append(score)
        if i in checks:
            im = Image.frombytes("RGB", (960, 540), pixels)
            for width in (960, 640):
                view = im if width == 960 else im.resize((640, 360), Image.Resampling.LANCZOS)
                code = zxingcpp.read_barcode(view)
                assert code and code.text == URL, (path, width, i)
    assert i + 1 == len(active)
    print(
        f"{path} · QR verified at 960 and 640 px · {len(coverage)} caption frames · "
        f"glyph overlap {min(coverage):.3f} to {max(coverage):.3f}",
        flush=True,
    )


def check_audio(path):
    measure = subprocess.run(
        [
            get_ffmpeg_exe(),
            "-hide_banner",
            "-nostats",
            "-i",
            str(path),
            "-vn",
            "-af",
            "ebur128=peak=true",
            "-f",
            "null",
            "-",
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stderr
    assert "48000 Hz, stereo" in measure and "Audio: aac" in measure
    summary = measure.rsplit("Summary:", 1)[1]
    loudness = float(re.search(r"I:\s+(-?[\d.]+) LUFS", summary)[1])
    peak = float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", summary)[1])
    assert abs(loudness + 16) < 1 and peak <= -1
    print(f"AAC stereo · {loudness} LUFS · peak {peak} dBTP")


def main(folder):
    spec = json.loads((METADATA / "film.json").read_text())
    chapters = json.loads((METADATA / "chapters.json").read_text())
    frames = spec["frames"]
    assert spec["fps"] == FPS == 24 and frames == (3067 if EXTENDED else 2856)
    if not EXTENDED:
        assert 60 <= frames / FPS <= 120
    active = check_script(folder, frames, chapters)
    templates = {s: list(masks(s)) for s in set(active) if s}
    start = round(chapters[-1]["start"] * FPS)
    checks = {start + 24, start + 72, frames - 1}
    for name in ["demo.mp4"] if EXTENDED else ["demo.mp4", "demo-clean.mp4"]:
        check_pixels(folder / name, active, checks, templates, name == "demo.mp4")
        check_audio(folder / name)
    print("Verified delivery media.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--extended", action="store_true")
    parser.add_argument("--media", type=Path, default=OUTPUT)
    main(parser.parse_args().media)
