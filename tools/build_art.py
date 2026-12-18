"""Builds derived art used by the clone:

* transparent dragon / flower glyphs extracted from the card faces;
* wooden dragon buttons (up / active / complete states);
* the locked dragon-stack card back;
* favicon.

Run from the project root:  python tools/build_art.py
Requires Pillow + numpy (already present in the usual dev environment).
"""

from __future__ import annotations

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
CARDS = ROOT / "assets" / "cards"
ICONS = ROOT / "assets" / "icons"
ICONS.mkdir(parents=True, exist_ok=True)

# ----------------------------------------------------------------------------
# 1. Glyph extraction
# ----------------------------------------------------------------------------
GLYPH_BOXES = {
    "red": ("dragon_red", (24, 76, 98, 160)),
    "green": ("dragon_green", (22, 76, 102, 160)),
    "white": ("dragon_white", (26, 74, 98, 162)),
    "flower": ("flower", (24, 70, 100, 168)),
}


def extract_glyph(card_name: str, box: tuple[int, int, int, int]) -> Image.Image:
    """Return an L-mode alpha mask of the large glyph on a card face.

    The card has a smooth vertical cream gradient, so the local background is
    estimated per row from the untouched left/right edges of the crop.
    """
    src = Image.open(CARDS / f"{card_name}.png").convert("RGB").crop(box)
    arr = np.asarray(src).astype(np.float32)
    h, w, _ = arr.shape
    left = np.median(arr[:, :3, :], axis=1)  # (h, 3)
    right = np.median(arr[:, -3:, :], axis=1)
    t = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :, None]
    bg = left[:, None, :] * (1 - t) + right[:, None, :] * t
    # Glyphs are darker than the background in at least one channel.
    diff = np.clip(bg - arr, 0, None).max(axis=2)
    # Remove JPEG-ish noise, keep gently antialiased edges.
    alpha = np.clip((diff - 14.0) / 62.0, 0.0, 1.0)
    alpha = alpha * alpha * (3 - 2 * alpha)
    mask = Image.fromarray((alpha * 255).astype(np.uint8), "L")
    bbox = mask.point(lambda v: 255 if v > 24 else 0).getbbox()
    if bbox:
        # keep a 2px safety margin
        l, t_, r, b = bbox
        l = max(0, l - 2)
        t_ = max(0, t_ - 2)
        r = min(mask.width, r + 2)
        b = min(mask.height, b + 2)
        mask = mask.crop((l, t_, r, b))
    return mask


def tinted(
    mask: Image.Image, color: tuple[int, int, int], alpha: float = 1.0
) -> Image.Image:
    rgb = Image.new("RGB", mask.size, color)
    a = mask.point(lambda v: int(v * alpha))
    out = rgb.convert("RGBA")
    out.putalpha(a)
    return out


# Extract and save glyph masks temporarily in memory.
GLYPHS = {name: extract_glyph(card, box) for name, (card, box) in GLYPH_BOXES.items()}
for name, mask in GLYPHS.items():
    print(f"glyph {name}: {mask.size}")


# ----------------------------------------------------------------------------
# 2. Wooden dragon buttons
# ----------------------------------------------------------------------------
S = 4  # supersampling factor
OUT = 240  # final asset size (80 CSS px at 3x)
LOGICAL = 80.0
R = LOGICAL / 2.0  # 40 logical radius

STATES = {
    "up": {
        "glow": (64, 196, 160, 120),
        "halo_r": 37.4,
        "halo_blur": 3.4,
        "disc": [
            (0.0, (238, 219, 175)),
            (0.55, (216, 191, 141)),
            (1.0, (184, 155, 106)),
        ],
        "ring": (9, 39, 33),
        "rim": (84, 62, 37),
        "glyph_alpha": 0.92,
        "colors": {"red": (166, 28, 18), "green": (22, 110, 86), "white": (25, 28, 28)},
    },
    "active": {
        "glow": (110, 245, 196, 215),
        "halo_r": 38.4,
        "halo_blur": 4.2,
        "disc": [
            (0.0, (255, 243, 201)),
            (0.55, (242, 222, 173)),
            (1.0, (208, 178, 122)),
        ],
        "ring": (10, 48, 39),
        "rim": (92, 68, 38),
        "glyph_alpha": 1.0,
        "colors": {"red": (210, 24, 16), "green": (6, 134, 102), "white": (10, 14, 14)},
    },
    "complete": {
        "glow": (46, 126, 104, 120),
        "halo_r": 37.4,
        "halo_blur": 3.2,
        "disc": [(0.0, (178, 160, 127)), (0.55, (143, 125, 97)), (1.0, (104, 89, 67))],
        "ring": (10, 31, 28),
        "rim": (62, 48, 33),
        "glyph_alpha": 0.86,
        "colors": {"red": (122, 48, 42), "green": (42, 83, 73), "white": (54, 51, 44)},
    },
}

# how large each glyph should be, in logical pixels (width, height)
GLYPH_SIZE = {"red": (37, 41), "green": (43, 39), "white": (32, 42)}


def render_button(color: str, state: str) -> Image.Image:
    cfg = STATES[state]
    W = OUT * S
    k = W / LOGICAL  # pixels per logical px
    cx = cy = W / 2.0
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))

    # --- outer glow ring -----------------------------------------------------
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gr, gg, gb, ga = cfg["glow"]
    rr = cfg["halo_r"] * k
    gd.ellipse(
        (cx - rr, cy - rr, cx + rr, cy + rr),
        outline=(gr, gg, gb, ga),
        width=int(2.4 * k),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(cfg["halo_blur"] * k * 0.55))
    img = Image.alpha_composite(img, glow)

    d = ImageDraw.Draw(img)

    # --- outer dark ring ------------------------------------------------------
    r_outer = 33.8 * k
    d.ellipse(
        (cx - r_outer, cy - r_outer, cx + r_outer, cy + r_outer),
        fill=(*cfg["ring"], 255),
    )
    # faint top rim highlight on outer ring
    r_hl = r_outer - 0.4 * k
    d.arc(
        (cx - r_hl, cy - r_hl, cx + r_hl, cy + r_hl),
        196,
        320,
        fill=(42, 110, 92, 170),
        width=int(1.1 * k),
    )

    # --- wooden disc ----------------------------------------------------------
    r_disc = 29.6 * k
    # radial-ish gradient: light source sits a bit above-left of the centre,
    # the whole thing is clipped to the disc so the dark ring stays even.
    stops = cfg["disc"]
    disc_layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    dl = ImageDraw.Draw(disc_layer)
    steps = 420
    max_rad = r_disc * 1.62
    for i in range(steps):
        t = i / (steps - 1)  # 0 -> centre, 1 -> outside
        tt = min(1.0, t)
        c = stops[-1][1]
        for j in range(len(stops) - 1):
            t0, c0 = stops[j]
            t1, c1 = stops[j + 1]
            if t0 <= tt <= t1:
                u = (tt - t0) / (t1 - t0)
                c = tuple(int(c0[q] * (1 - u) + c1[q] * u) for q in range(3))
                break
        rad = max_rad * t
        ox = -4.2 * k
        oy = -5.2 * k
        dl.ellipse(
            (cx + ox - rad, cy + oy - rad, cx + ox + rad, cy + oy + rad), fill=(*c, 255)
        )
    disc_clip = Image.new("L", (W, W), 0)
    ImageDraw.Draw(disc_clip).ellipse(
        (cx - r_disc, cy - r_disc, cx + r_disc, cy + r_disc), fill=255
    )
    dr, dg, db, da = disc_layer.split()
    disc_layer = Image.merge("RGBA", (dr, dg, db, ImageChops.multiply(da, disc_clip)))
    img = Image.alpha_composite(img, disc_layer)
    d = ImageDraw.Draw(img)

    # wood grain: faint wavy vertical + concentric arcs, clipped to disc
    grain = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd2 = ImageDraw.Draw(grain)
    rnd = random.Random(7)
    for i in range(34):
        x0 = cx - r_disc + (i + 0.5) * (2 * r_disc / 34) + rnd.uniform(-2, 2) * k
        amp = rnd.uniform(1.0, 3.2) * k
        phase = rnd.uniform(0, math.tau)
        freq = rnd.uniform(1.5, 3.2)
        pts = []
        steps_y = 60
        for j in range(steps_y + 1):
            y = cy - r_disc + j * (2 * r_disc / steps_y)
            x = x0 + math.sin(phase + (y - cy) / (r_disc) * math.pi * freq) * amp
            pts.append((x, y))
        tone = (70, 45, 15, 26) if i % 3 else (255, 240, 200, 22)
        gd2.line(pts, fill=tone, width=max(1, int(0.55 * k)))
    # concentric ring grain
    for j in range(9):
        rr = r_disc * (0.18 + j * 0.1)
        ox = rnd.uniform(-5, 5) * k
        oy = rnd.uniform(-4, 4) * k
        gd2.ellipse(
            (cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr),
            outline=(80, 52, 18, 16),
            width=max(1, int(0.6 * k)),
        )
    # clip grain to disc
    clip = Image.new("L", (W, W), 0)
    ImageDraw.Draw(clip).ellipse(
        (cx - r_disc, cy - r_disc, cx + r_disc, cy + r_disc), fill=255
    )
    r, g, b, a = grain.split()
    from PIL import ImageChops as _IC

    a = _IC.multiply(a, clip)
    grain = Image.merge("RGBA", (r, g, b, a))
    img = Image.alpha_composite(img, grain)

    d = ImageDraw.Draw(img)
    # inner rim / bevel
    d.ellipse(
        (cx - r_disc, cy - r_disc, cx + r_disc, cy + r_disc),
        outline=(*cfg["rim"], 210),
        width=int(1.9 * k),
    )
    r_in = r_disc - 1.8 * k
    d.arc(
        (cx - r_in, cy - r_in, cx + r_in, cy + r_in),
        190,
        318,
        fill=(255, 247, 220, 95),
        width=int(1.0 * k),
    )
    d.arc(
        (cx - r_in, cy - r_in, cx + r_in, cy + r_in),
        12,
        150,
        fill=(45, 28, 12, 80),
        width=int(1.2 * k),
    )

    # soft top-left specular bloom
    spec = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(spec).ellipse(
        (cx - 23 * k, cy - 26 * k, cx + 4 * k, cy - 7 * k),
        fill=(255, 250, 232, 60 if state != "complete" else 28),
    )
    spec = spec.filter(ImageFilter.GaussianBlur(4.0 * k))
    # clip specular to disc
    r, g, b, a = spec.split()
    a = _IC.multiply(a, clip)
    img = Image.alpha_composite(img, Image.merge("RGBA", (r, g, b, a)))

    # --- glyph ----------------------------------------------------------------
    gw, gh = GLYPH_SIZE[color]
    gm = GLYPHS[color].resize((int(gw * k), int(gh * k)), Image.LANCZOS)
    glyph = tinted(gm, cfg["colors"][color], cfg["glyph_alpha"])
    # tiny soft drop shadow for printed-ink depth
    shadow = Image.new("RGBA", glyph.size, (20, 12, 6, 0))
    shadow.putalpha(glyph.split()[3].point(lambda v: int(v * 0.28)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(0.8 * k))
    gx = int(cx - glyph.width / 2 + (0.6 * k if color != "white" else 0.0))
    gy = int(cy - glyph.height / 2 + (0.8 * k))
    img.alpha_composite(shadow, (gx + int(0.9 * k), gy + int(1.1 * k)))
    img.alpha_composite(glyph, (gx, gy))

    # downsample with a slight pre-blur to avoid shimmer
    img = img.resize((OUT, OUT), Image.LANCZOS)
    return img


for color in ("red", "green", "white"):
    for state in ("up", "active", "complete"):
        im = render_button(color, state)
        im.save(ICONS / f"button_{color}_{state}.png")
        print("saved", f"button_{color}_{state}.png")

# Watermark for the empty flower slot (pale green glyph).
wm = tinted(GLYPHS["flower"].resize((92, 118), Image.LANCZOS), (118, 205, 172), 0.55)
wm.save(ICONS / "flower_watermark.png")

# Small decorative icons for the instructions / music controls.
# (dragon glyph recolours reused by the page directly as CSS masks where useful.)


# ----------------------------------------------------------------------------
# 3. Locked dragon stack card back
# ----------------------------------------------------------------------------
BACK_S = 4
BW, BH = 122, 237
bw, bh = BW * BACK_S, BH * BACK_S


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle(
        (0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255
    )
    return m


back = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
bd = ImageDraw.Draw(back)
kk = BACK_S

# outer gold-brown frame
bd.rounded_rectangle(
    (0, 0, bw - 1, bh - 1), radius=int(7 * kk), fill=(104, 79, 43, 255)
)
# gradient-ish frame bands
bd.rounded_rectangle(
    (1 * kk, 1 * kk, bw - 1 - kk, bh - 1 - kk),
    radius=int(6.4 * kk),
    fill=(176, 144, 88, 255),
)
bd.rounded_rectangle(
    (0, 0, bw - 1, bh - 1),
    radius=int(7 * kk),
    outline=(86, 63, 32, 255),
    width=int(0.7 * kk),
)
# top-left highlight on frame
bd.arc(
    (1.5 * kk, 1.5 * kk, bw - 1.5 * kk, bh - 1.5 * kk),
    182,
    310,
    fill=(224, 198, 144, 220),
    width=int(0.8 * kk),
)
bd.rounded_rectangle(
    (2.6 * kk, 2.6 * kk, bw - 2.6 * kk, bh - 2.6 * kk),
    radius=int(5.0 * kk),
    outline=(222, 201, 156, 180),
    width=int(0.7 * kk),
)
# cream mat
bd.rounded_rectangle(
    (5.2 * kk, 5.2 * kk, bw - 5.2 * kk, bh - 5.2 * kk),
    radius=int(3.2 * kk),
    fill=(233, 229, 213, 255),
)
# inner gold pinstripe
bd.rounded_rectangle(
    (8.2 * kk, 8.2 * kk, bw - 8.2 * kk, bh - 8.2 * kk),
    radius=int(1.8 * kk),
    outline=(154, 124, 72, 255),
    width=int(0.65 * kk),
)

# checker field
cell = int(6.0 * kk)
cols, rows = 16, 34
field_w, field_h = cols * cell, rows * cell
x0 = (bw - field_w) // 2
y0 = (bh - field_h) // 2
# checker base
bd.rectangle(
    (x0 - kk, y0 - kk, x0 + field_w + kk, y0 + field_h + kk), fill=(238, 234, 219, 255)
)
green_dark = (24, 104, 83, 255)
green_light = (232, 229, 213, 255)
for ry in range(rows):
    for rx in range(cols):
        if (rx + ry) % 2 == 0:
            bd.rectangle(
                (
                    x0 + rx * cell,
                    y0 + ry * cell,
                    x0 + (rx + 1) * cell - 1,
                    y0 + (ry + 1) * cell - 1,
                ),
                fill=green_dark,
            )
# very subtle checker shading (top lighter, bottom slightly darker)
shade = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
sd = ImageDraw.Draw(shade)
for i in range(60):
    sd.rectangle(
        (x0, y0 + i * field_h / 60, x0 + field_w, y0 + (i + 1) * field_h / 60),
        fill=(255, 255, 255, 20 if i < 25 else 0) if i < 25 else (0, 0, 0, 0),
    )
# dashed/dotted inner border (tiny cream dots riding on the field edge)
dot = int(1.0 * kk)
for px in range(x0 + cell // 2, x0 + field_w, cell):
    for py in (y0 - kk, y0 + field_h + kk - dot):
        bd.rectangle((px, py, px + dot, py + dot), fill=(243, 238, 222, 255))
for py in range(y0 + cell // 2, y0 + field_h, cell):
    for px in (x0 - kk, x0 + field_w + kk - dot):
        bd.rectangle((px, py, px + dot, py + dot), fill=(243, 238, 222, 255))

# outer dark edge on top for crisp silhouette
bd.rounded_rectangle(
    (0, 0, bw - 1, bh - 1),
    radius=int(7 * kk),
    outline=(74, 54, 28, 255),
    width=int(0.6 * kk),
)

back = back.resize((BW, BH), Image.LANCZOS)
back.save(CARDS / "card_back_locked.png")
print("saved card_back_locked.png")

# ----------------------------------------------------------------------------
# 4. Favicon (dragon-red glyph on a cream card tile)
# ----------------------------------------------------------------------------
fav = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
fd = ImageDraw.Draw(fav)
fd.rounded_rectangle(
    (10, 10, 246, 246),
    radius=38,
    fill=(233, 229, 213, 255),
    outline=(104, 79, 43, 255),
    width=8,
)
red_mask = GLYPHS["red"].resize((148, 164), Image.LANCZOS)
fav.alpha_composite(
    tinted(red_mask, (168, 28, 18), 1.0), ((256 - 148) // 2, (256 - 164) // 2 + 2)
)
fav.save(ICONS / "favicon.png")
print("saved favicon.png")
