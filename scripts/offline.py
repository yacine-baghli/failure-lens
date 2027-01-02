"""Build an independent static copy for presenting with Wi-Fi off."""
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
from runpy import run_path
from entry import read, standalone, section, ROOT

LABEL = "Failure-Lens-offline"
OUTPUT = ROOT / "artifacts" / (LABEL + ".zip")
START = """Failure Lens

Extract this entire folder before opening it. Leave the terminal window open
during the demo. Press Ctrl+C to close the local server when finished.

On a Mac, double-click “Open Failure Lens.command” in this folder.
On macOS or Linux, you can also run python3 -I serve.py from this folder.
On Windows, run py -3 -I serve.py from this folder.

Requires Python 3.9 or newer and a browser. The app opens on this computer
only. If the browser doesn't open, copy the address printed in the terminal.

A one-minute run
1. Compare the two perfect scores with the counts underneath the arms.
2. Choose Open over tray. Freeze the end. The cube is still falling.
3. Open Repair. Click Gemini’s pick and Apply suggestion. Both cubes pass
   its next suggestion. Ask to see its reply to the rejection.
4. Apply revision. The 672 attempts now have zero paid failures.
5. Click Test lower grip. B earns more and never lets go. Raise the cube
   by one millimeter. Click Require release to restore all 48 placements.

For just the film with English subtitles, open web/demo.mp4 directly.
The player in the app lets you switch the subtitles on and off.
The film, captions, saved Gemini replies, sample videos, real wrist footage,
physics and Python downloads are local. No account or key is needed.
New Gemini prompts require a compatible Chrome installation with the model
already available. External sources and links need internet access.

Source and credits
https://github.com/yacine-baghli/failure-lens
See credits.md and web/third-party.txt for software, media and data credits.
"""
LAUNCH = """#!/bin/sh
cd "$(dirname "$0")" || exit 1
exec python3 -I serve.py "$@"
"""


def main():
    OUTPUT.parent.mkdir(exist_ok=True)
    (ROOT / ".work").mkdir(exist_ok=True)
    with TemporaryDirectory(dir=ROOT / ".work") as folder:
        home = Path(folder) / LABEL
        web = home / "web"
        subprocess.run([
            "node", "node_modules/vite/bin/vite.js", "build", "--outDir", str(web)
        ], check=True, env={**os.environ, "VITE_STATIC": "1"}, cwd=ROOT)
        types = run_path(str(ROOT / "scripts/serve-offline.py"))["TYPES"]
        for required in ("index.html", "demo.mp4", "demo-clean.mp4", "demo.vtt", "demo.srt"):
            assert (web / required).is_file(), required
        for asset in web.rglob("*"):
            if asset.is_file():
                assert not asset.is_symlink() and asset.suffix in types, asset.name
        shutil.copyfile(ROOT / "scripts/serve-offline.py", home / "serve.py")
        launcher = home / "Open Failure Lens.command"
        launcher.write_bytes(LAUNCH.encode())
        launcher.chmod(0o755)
        (home / "START-HERE.txt").write_text(START, encoding="utf8")
        (home / "credits.md").write_text(standalone(read("docs/third-party.md"), "docs"), encoding="utf8")
        script = standalone(section(read("docs/demo.md"), "Live demo in one minute"), "docs")
        (home / "pitch.md").write_text(script + "\n", encoding="utf8")
        tmp = OUTPUT.with_suffix(".tmp")
        with ZipFile(tmp, "w", compression=ZIP_DEFLATED) as archive:
            for f in sorted(home.rglob("*")):
                if f.is_file():
                    archive.write(f, f.relative_to(folder))
        with ZipFile(tmp) as archive:
            assert archive.testzip() is None
        tmp.replace(OUTPUT)
    print(f"{OUTPUT.name} · {OUTPUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
