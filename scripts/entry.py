"""Assemble the locally downloadable media and text. Never submit or upload."""
import json
import re
from pathlib import Path
from urllib.parse import urljoin
from zipfile import ZipFile, ZIP_DEFLATED

REPO = "https://github.com/yacine-baghli/failure-lens"
APP = "https://yacine-baghli.github.io/failure-lens/"
ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "artifacts" / "Failure-Lens-preview.zip"


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def section(doc, heading):
    return doc.split(f"## {heading}\n", 1)[1].split("\n## ", 1)[0].strip()


def standalone(text, folder):
    """Give relative Markdown references working destinations outside the repo."""
    base = f"{REPO}/blob/main/{folder}/"
    return re.sub(r"\]\(([^)]+)\)", lambda m: "](" + urljoin(base, m[1]) + ")", text)


def subtitles():
    film = json.loads(read("src/film.json"))
    duration = round(1000 * film["frames"] / film["fps"])
    assert 60_000 <= duration <= 120_000
    parts = read("public/demo.vtt").strip().split("\n\n")
    assert parts.pop(0) == "WEBVTT"
    output = []
    previous_end = 0
    for i, block in enumerate(parts, 1):
        interval, caption = block.split("\n", 1)
        a, b = interval.split(" --> ")
        def ms(t):
            h, m, s, fraction = map(int, re.split(r"[:.]", t))
            return ((h * 60 + m) * 60 + s) * 1000 + fraction
        assert previous_end <= ms(a) < ms(b) <= duration and caption.strip()
        previous_end = ms(b)
        output.append(f"{i}\n{interval.replace('.', ',')}\n{caption}")
    assert previous_end == duration
    srt = "\n\n".join(output) + "\n"
    assert srt == read("public/demo.srt")
    return srt


def main():
    source = read("docs/submission.md")
    pitch = section(source, "Pitch")
    how = section(source, "How we use Gemini")
    assert 0 < len(pitch) <= 160
    assert 150 <= len(how.split()) <= 300
    package = {
        "START-HERE.txt": (
            f"Failure Lens\n\n{section(source, 'Disclosures').split(' [')[0]}\n\n"
            f"Run the robot experiment\n{APP}\n\nWalkthrough\n{APP}#demo\n\n"
            f"Try to stop all 191 paid failures\n{APP}#repair\n\n"
            f"Replay a cube balancing on the tray rim\n{APP}#repair/55\n\n"
            f"Give the gripper another move\n{APP}#repair/72/lower\n\n"
            f"Check the release fix\n{APP}#repair/73/lower\n\n"
            f"Wrist cameras\n{APP}#field\n\nInspect six rollouts\n{APP}#place\n\n"
            f"Human-label evaluation\n{APP}#evaluation\n\nSource and setup\n{REPO}\n\n"
            "The MP4 has English subtitles built in. The separate SRT and VTT files "
            "match the clean player video. This preview also includes "
            "cover art, entry text, disclosures and the evaluation. "
            "Packaging makes no submission.\n"
        ),
        "text/pitch.txt": pitch,
        "text/description.txt": section(source, "Project description"),
        "text/how-we-use-gemini.txt": how,
        "text/submission.md": standalone(source, "docs"),
        "text/shot-list.md": section(read("docs/demo.md"), "Shot list"),
        "text/live-demo.md": section(read("docs/demo.md"), "Live demo in one minute"),
        "text/evaluation.md": standalone(read("eval/README.md"), "eval"),
        "text/on-device-study.md": standalone(read("eval/device.md"), "eval"),
        "text/repair.md": standalone(read("eval/repair.md"), "eval"),
        "text/experiment.md": standalone(read("docs/experiment.md"), "docs"),
        "text/third-party.md": standalone(read("docs/third-party.md"), "docs"),
        "media/Failure-Lens.en.srt": subtitles(),
    }
    media = {
        "public/demo.mp4": "media/Failure-Lens.mp4",
        "public/demo.vtt": "media/Failure-Lens.en.vtt",
        "docs/cover.jpg": "media/cover.jpg",
        "docs/opening.webp": "media/opening.webp",
        "docs/workspace.webp": "media/workspace.webp",
        "docs/repair.webp": "media/repair.webp",
        "docs/feedback.webp": "media/feedback.webp",
        "docs/lower.webp": "media/lower.webp",
        "public/preview.jpg": "media/link-preview.jpg",
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUTPUT.with_suffix(".tmp")
    with ZipFile(tmp, "w") as archive:
        for path, text in package.items():
            archive.writestr(path, text.strip() + "\n", compress_type=ZIP_DEFLATED)
        for path, name in media.items():
            archive.write(ROOT / path, name)
    with ZipFile(tmp) as archive:
        assert archive.testzip() is None
        assert set(archive.namelist()) == set(package) | set(media.values())
    tmp.replace(OUTPUT)
    print(f"{OUTPUT.name} · {len(pitch)} pitch characters · {len(how.split())} Gemini words")


if __name__ == "__main__":
    main()
