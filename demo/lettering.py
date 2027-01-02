"""Type used in the edit and for checking subtitles in the exported pixels."""

import math
from functools import cache, lru_cache

from editions import WORK
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont

WHITE = "#fcfcf6"
W = 1920


@cache
def typeface(mono, weight):
    family = "geist-mono" if mono else "geist"
    path = WORK / f"{family}-{weight}.ttf"
    if not path.exists():
        t = TTFont(f"node_modules/@fontsource-variable/{family}/files/{family}-latin-wght-normal.woff2")
        font = instantiateVariableFont(t, {"wght": weight})
        font.flavor = None
        font.save(path)
    return str(path)


@lru_cache(maxsize=150)
def font(size, weight, mono):
    return ImageFont.truetype(typeface(mono, weight), size)


@lru_cache(maxsize=64)
def subtitle(words, over_image):
    # A single line set inside the title-safe area. The restrained backing
    # on the photographic shots keeps the same contrast as the app footage.
    face = font(60, 555, False)
    bounds = face.getbbox(words, anchor="ls")
    width = math.ceil(face.getlength(words))
    assert width <= W - 200 and bounds[3] - bounds[1] < 66, (words, bounds)
    layer = Image.new("RGBA", (width + 54, 92), (0, 0, 0, 0))
    pen = ImageDraw.Draw(layer)
    if over_image:
        pen.rounded_rectangle((0, 0, layer.width - 1, 91), radius=9, fill=(11, 15, 14, 228))
    pen.text((27, 64), words, font=face, anchor="ls", fill=WHITE)
    return layer
