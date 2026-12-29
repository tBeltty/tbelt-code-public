#!/usr/bin/env python3
"""Draw the artwork of the macOS disk image from tBelt Code's dark palette.

Writes beside this file:

    background.png      660 x 420, the Finder window at 1x
    background@2x.png   1320 x 840, the same at 2x; electron-builder joins both into one picture
    volume.icns         the icon of the mounted volume: the tBelt Code logo on a dark drive

The Finder draws the application, the Applications link and their labels over the picture, at the places set by
`dmg.contents` in apps/desktop/scripts/electron-builder-config.mjs; keep the numbers there and here equal. The Finder
sets those labels in black over a picture in both appearances, so each one gets a light pill behind it.

The build uses the committed files and never runs this script. Run it on macOS after changing a color or a text; it
needs Pillow and numpy. Google Sans (SIL Open Font License 1.1) is downloaded at the pinned commit and checked, and is
used only to draw the text.

Usage: python3 apps/desktop/disk-image/draw.py
"""

import hashlib
import io
import subprocess
import tempfile
import urllib.request
from pathlib import Path

import numpy
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
APP_ICON = HERE.parent / "resources" / "icon.png"
FONT_URL = ("https://github.com/google/fonts/raw/d4eb04601981780781306966afb88e876652bab4/"
            "ofl/googlesans/GoogleSans%5BGRAD,opsz,wght%5D.ttf")
FONT_SHA256 = "d0a87d835a944b8b40d0e82a5651bb59ab97b936a2aeed5946eb57e7b2a3a90a"

# Points. The bottom 28 hold nothing, so the picture reads the same whether the Finder counts its title bar inside the
# window or outside it.
WIDTH, HEIGHT = 660, 420
APP_CENTRE = (170, 206)
APPLICATIONS_CENTRE = (490, 206)
ICON_SIZE = 128
LABEL_CENTRE_Y = 291
LABEL_TEXT_SIZE = 13

# The dark palette of packages/client/ui-theme/src/styles/design-platform.css.
BASE = (0x10, 0x10, 0x10)
ACTIVE = (0x26, 0x26, 0x26)
TEXT = (0xF2, 0xF2, 0xF2)
TEXT_SECONDARY = (0xA8, 0xA8, 0xA8)
TEXT_MUTED = (0x8C, 0x8C, 0x8C)
CYAN = (0x3E, 0xA6, 0xF0)
BLUE = (0x00, 0x7A, 0xCD)
# The ground of the application icon, and the square of that 1024 px picture that holds the logo.
ICON_GROUND = (0x09, 0x0D, 0x16)
LOGO_BOX = (222, 212, 802, 812)


def load_font():
    """Download Google Sans and return a function that gives one size and weight of it."""
    with urllib.request.urlopen(FONT_URL) as response:
        data = response.read()
    actual = hashlib.sha256(data).hexdigest()
    if actual != FONT_SHA256:
        raise SystemExit(f"draw: Google Sans has SHA-256 {actual} instead of {FONT_SHA256}")

    def font(size, weight, scale):
        face = ImageFont.truetype(io.BytesIO(data), size * scale)
        face.set_variation_by_axes([min(max(size, 17), 18), weight, 0])  # optical size, weight, grade
        return face

    return font


def glow(size, centre, radii, color, alpha, blur):
    """A blurred elliptical glow of one color on a transparent layer."""
    layer = Image.new("RGBA", size, color + (0,))
    mask = Image.radial_gradient("L").resize((radii[0] * 2, radii[1] * 2), Image.LANCZOS)
    # radial_gradient is 0 in the middle and 255 at the rim.
    mask = mask.point(lambda value: int(255 * alpha * max(0.0, 1 - value / 255) ** 1.6))
    full = Image.new("L", size, 0)
    full.paste(mask, (centre[0] - radii[0], centre[1] - radii[1]))
    layer.putalpha(full.filter(ImageFilter.GaussianBlur(blur)))
    return layer


def arrow(scale):
    """The arrow from the application to the Applications link, drawn at 4x and scaled down."""
    unit = scale * 4
    layer = Image.new("RGBA", (WIDTH * unit, HEIGHT * unit), CYAN + (0,))
    y = APP_CENTRE[1] * unit
    start = (APP_CENTRE[0] + ICON_SIZE // 2 + 26) * unit
    end = (APPLICATIONS_CENTRE[0] - ICON_SIZE // 2 - 26) * unit
    head, width = 13 * unit, round(3.2 * unit)
    mask = Image.new("L", layer.size, 0)
    draw = ImageDraw.Draw(mask)
    draw.line([(start, y), (end - width // 2, y)], fill=255, width=width)
    draw.line([(end - head, y - head), (end, y), (end - head, y + head)], fill=255, width=width, joint="curve")
    for x, dy in ((start, 0), (end - head, -head), (end, 0), (end - head, head)):
        draw.ellipse([x - width / 2, y + dy - width / 2, x + width / 2, y + dy + width / 2], fill=255)
    # The shaft fades in from the application's side.
    fade = numpy.clip((numpy.arange(layer.width) - start) / (end - head - start), 0, 1) * 0.8 + 0.2
    layer.putalpha(Image.fromarray((numpy.asarray(mask) * fade[None, :]).astype(numpy.uint8), "L"))
    return layer.resize((WIDTH * scale, HEIGHT * scale), Image.LANCZOS)


def text_line(scale, font, text, point, weight, baseline, color):
    """One centred line of text on a transparent layer, each letter at its exact fraction of a pixel.

    Pillow puts every letter on a whole pixel, which spaces small text unevenly at 1x. Drawing the line at 16x and
    averaging each 16 x 16 block gives the coverage of the letters at their real size and place.
    """
    over = 16
    unit = scale * over
    face = font(point, weight, unit)
    height = point * 2 * unit
    strip = Image.new("L", (WIDTH * unit, height), 0)
    ImageDraw.Draw(strip).text((WIDTH * unit / 2, height * 3 // 4), text, font=face, fill=255, anchor="ms")
    layer = Image.new("RGBA", (WIDTH * scale, HEIGHT * scale), color + (0,))
    mask = Image.new("L", layer.size, 0)
    mask.paste(strip.reduce(over), (0, baseline * scale - point * 2 * scale * 3 // 4))
    layer.putalpha(mask)
    return layer


def label_pills(scale, font):
    """A light pill behind each Finder label."""
    over = 4
    unit = scale * over
    layer = Image.new("RGBA", (WIDTH * unit, HEIGHT * unit), TEXT + (0,))
    draw = ImageDraw.Draw(layer)
    face = font(LABEL_TEXT_SIZE, 500, unit)
    for label, (x, _) in (("tBelt Code", APP_CENTRE), ("Applications", APPLICATIONS_CENTRE)):
        half = draw.textlength(label, font=face) / 2 + 13 * unit
        draw.rounded_rectangle([x * unit - half, (LABEL_CENTRE_Y - 11) * unit, x * unit + half,
                                (LABEL_CENTRE_Y + 11) * unit], radius=11 * unit, fill=TEXT + (235,))
    return layer.resize((WIDTH * scale, HEIGHT * scale), Image.LANCZOS)


def background(scale, font):
    """The whole window picture at one scale."""
    s = scale
    size = (WIDTH * s, HEIGHT * s)
    image = Image.new("RGBA", size, BASE + (255,))
    image.alpha_composite(glow(size, (330 * s, 236 * s), (340 * s, 200 * s), BLUE, 0.20, 40 * s))
    image.alpha_composite(glow(size, (APP_CENTRE[0] * s, APP_CENTRE[1] * s), (160 * s, 140 * s), CYAN, 0.55, 30 * s))
    image.alpha_composite(glow(size, (372 * s, 224 * s), (130 * s, 100 * s), BLUE, 0.28, 34 * s))
    image.alpha_composite(arrow(s))
    image.alpha_composite(label_pills(s, font))
    for line in (
        ("Install tBelt Code", 26, 600, 64, TEXT),
        ("Drag tBelt Code into your Applications folder.", 14, 400, 94, TEXT_SECONDARY),
        ("code.tbelt.online", 12, 500, 362, TEXT_MUTED),
    ):
        image.alpha_composite(text_line(s, font, *line))
    # Noise of about one level hides the bands an 8-bit dark gradient shows on a wide display.
    pixels = numpy.asarray(image.convert("RGB"), dtype=numpy.float32)
    noise = numpy.random.default_rng(1).normal(0.0, 0.9, pixels.shape[:2])[..., None]
    return Image.fromarray(numpy.clip(numpy.rint(pixels + noise), 0, 255).astype(numpy.uint8), "RGB")


def volume_icon(side):
    """The logo standing on a dark drive, on a transparent square canvas."""
    unit = side * 2 / 1024
    canvas = Image.new("RGBA", (side * 2, side * 2), (0, 0, 0, 0))

    def box(left, top, right, bottom):
        return [left * unit, top * unit, right * unit, bottom * unit]

    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(box(112, 150, 912, 934), radius=150 * unit, fill=(0, 0, 0, 120))
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(20 * unit)))
    body = Image.new("L", canvas.size, 0)
    ImageDraw.Draw(body).rounded_rectangle(box(112, 120, 912, 904), radius=150 * unit, fill=255)
    face = Image.new("RGBA", canvas.size, ICON_GROUND + (255,))
    logo = Image.open(APP_ICON).convert("RGBA").crop(LOGO_BOX)
    logo = logo.resize((round(580 * unit), round(600 * unit)), Image.LANCZOS)
    face.paste(logo, (round(222 * unit), round(138 * unit)))
    # The drive's front edge, with a status light in the accent.
    draw = ImageDraw.Draw(face)
    draw.rectangle(box(0, 764, 1024, 1024), fill=ACTIVE + (255,))
    draw.ellipse(box(764, 808, 816, 860), fill=CYAN + (255,))
    canvas.paste(face, (0, 0), body)
    ImageDraw.Draw(canvas).rounded_rectangle(box(112, 120, 912, 904), radius=150 * unit,
                                             outline=TEXT_MUTED + (255,), width=max(1, round(6 * unit)))
    return canvas.resize((side, side), Image.LANCZOS)


def main():
    font = load_font()
    background(1, font).save(HERE / "background.png", optimize=True)
    background(2, font).save(HERE / "background@2x.png", optimize=True)
    with tempfile.TemporaryDirectory(suffix=".iconset") as folder:
        for points in (16, 32, 128, 256, 512):
            volume_icon(points).save(f"{folder}/icon_{points}x{points}.png")
            volume_icon(points * 2).save(f"{folder}/icon_{points}x{points}@2x.png")
        subprocess.run(["/usr/bin/iconutil", "-c", "icns", "-o", str(HERE / "volume.icns"), folder], check=True)


if __name__ == "__main__":
    main()
