"""Freeze a stratified sample before making predictions. Requires Python 3.13 and imageio-ffmpeg."""
import json
import random
import re
import subprocess
from pathlib import Path
from urllib.parse import quote

from imageio_ffmpeg import get_ffmpeg_exe

REVISION = "469b9af76e8539e8d2ac553b081307738fd92ca5"
URL = f"https://huggingface.co/datasets/teetone/RoboReward/resolve/{REVISION}/test/"
CACHE = Path(".work/eval")
CACHE.mkdir(exist_ok=True, parents=True)


def download(name, dest):
    if not dest.exists():
        tmp = dest.with_suffix(".part")
        subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "120",
                        URL + quote(name), "-o", str(tmp)], check=True)
        tmp.rename(dest)


def metadata(path):
    output = subprocess.run([get_ffmpeg_exe(), "-hide_banner", "-i", str(path)],
                            capture_output=True, text=True).stderr
    h, m, s = re.search(r"Duration: (\d+):(\d+):([\d.]+)", output).groups()
    return round(int(h) * 3600 + int(m) * 60 + float(s), 2)


def select():
    file = CACHE / "metadata.jsonl"
    download("metadata.jsonl", file)
    rows = [json.loads(line) for line in file.read_text().splitlines()]
    ids = list(range(len(rows)))
    rng = random.Random(20270101)
    rng.shuffle(ids)
    taken, sample = set(), []
    for grade, target in [(1, 2), (2, 2), (3, 2), (4, 6), (5, 12)]:
        for index in ids:
            row = rows[index]
            name = row["file_name"]
            source = re.split(r"_attempt_|_score_|_[A-Z]_wrist", name.removesuffix(".mp4"))[0]
            if source in taken or row["reward"] != grade:
                continue
            path = CACHE / f"{index}.mp4"
            download(name, path)
            seconds = metadata(path)
            if not 1 <= seconds <= 60 or path.stat().st_size > 12 * 1024 * 1024:
                continue
            print(index, grade, name.split("/")[0], seconds, flush=True)
            taken.add(source)
            sample.append(dict(index=index, file=name, task=row["task"], grade=grade, duration=seconds))
            target -= 1
            if not target:
                break
        assert target == 0
    rng.shuffle(sample)
    return sample


if __name__ == "__main__":
    out = Path("eval/sample.json")
    if out.exists():
        for item in json.loads(out.read_text()):
            download(item["file"], CACHE / f"{item['index']}.mp4")
    else:
        out.write_text(json.dumps(select(), ensure_ascii=False, indent=2) + "\n")
