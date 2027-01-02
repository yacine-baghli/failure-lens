"""Shared timing and output locations for the two cuts of the film."""

import json
import sys
from pathlib import Path

FPS = 24
EXTENDED = "--extended" in sys.argv
WORK = Path(".work/demo")
RUN = WORK / "extended" if EXTENDED else WORK
RUN.mkdir(parents=True, exist_ok=True)
METADATA = RUN if EXTENDED else Path("src")
OUTPUT = RUN if EXTENDED else Path("public")
# Frame counts for the six shorter voice takes. All other shots keep their full duration.
SCHEDULE = (
    {"lab": 160}
    if EXTENDED
    else {
        "lab": 120,
        "inspect": 106,
        "grades": 146,
        "uncertain": 128,
        "gemini": 129,
        "export": 110,
    }
)
CUT_TO_CLOSEUP = 106
INTRO_FRAMES = 10 * FPS

# Use the same click times for the edit and its sound effects.
INSPECT_CLICK = 4.53 if EXTENDED else 2.69
GRADE_REVEAL = 4.6 if EXTENDED else 2.70


def story():
    lines = json.loads(Path("demo/story.json").read_text())
    if EXTENDED:
        longer = json.loads(Path("demo/extended.json").read_text())
        lines = [(key, chapter, longer.get(key, words)) for key, chapter, words in lines]
    return lines
