"""Check the encoded film, captions, audio levels and printed QR at two resolutions."""
import json
from pathlib import Path
import re
import subprocess

from imageio_ffmpeg import get_ffmpeg_exe, read_frames
from PIL import Image
import zxingcpp

URL = 'https://yacine-baghli.github.io/failure-lens/'
FILM = Path('public/demo.mp4')
spec = json.loads(Path('src/film.json').read_text())
frames, fps = spec['frames'], spec['fps']
duration = frames / fps
assert 60 <= duration <= 120
chapters = json.loads(Path('src/chapters.json').read_text())
story = json.loads(Path('demo/story.json').read_text())
assert ' '.join(item['text'] for item in chapters) == ' '.join(item[2] for item in story)
assert chapters[0]['start'] == 0
assert all(a['start'] < b['start'] < duration for a, b in zip(chapters, chapters[1:]))

def stamp(s):
    h, m, t = s.split(':')
    return int(h) * 3600 + int(m) * 60 + float(t)

cues = Path('public/demo.vtt').read_text().strip().split('\n\n')
assert cues.pop(0) == 'WEBVTT'
text = []
end = 0
for cue in cues:
    interval, *lines = cue.splitlines()
    start, stop = map(stamp, interval.split(' --> '))
    assert end <= start < stop and len(lines) in (1, 2)
    end = stop
    text.extend(lines)
assert ' '.join(text) == ' '.join(item[2] for item in story)
assert abs(end - duration) < .001
print(f'{len(cues)} captions, {len(chapters)} chapters, {frames} frames, {duration:.4f} s')

# Decode the entire movie at half resolution to check the exact frame count cheaply.
start = round(chapters[-1]['start'] * fps)
checks = {start + 24, start + 72, frames - 1}
decoder = read_frames(str(FILM), pix_fmt='rgb24', output_params=['-vf', 'scale=960:540:flags=lanczos'])
meta = next(decoder)
print(meta)
assert meta['fps'] == fps and meta['source_size'] == (1920, 1080)
assert meta['codec'] == 'h264' and 'yuv420p' in meta['pix_fmt']
assert abs(meta['duration'] - duration) < .02
for i, pixels in enumerate(decoder):
    if i in checks:
        im = Image.frombytes('RGB', (960, 540), pixels)
        for width in (960, 640):
            view = im if width == 960 else im.resize((640, 360), Image.Resampling.LANCZOS)
            code = zxingcpp.read_barcode(view)
            assert code and code.text == URL, (width, i)
        print('QR', i, code.text)
assert i + 1 == frames

measure = subprocess.run([get_ffmpeg_exe(), '-hide_banner', '-nostats', '-i', str(FILM),
                          '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                         check=True, capture_output=True, text=True).stderr
assert '48000 Hz, stereo' in measure and 'Audio: aac' in measure
summary = measure.rsplit('Summary:', 1)[1]
print(summary)
loudness = float(re.search(r'I:\s+(-?[\d.]+) LUFS', summary)[1])
peak = float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', summary)[1])
assert abs(loudness + 16) < 1 and peak <= -1
print('Verified delivery media.')
