"""Build the Satrine brand image assets from app/brand/satrine-art.jpg.

The source art (1024x1024, near-white background) holds the planet emblem and the
SATRINE / BROWSER wordmark.  This script removes the background, then writes:

  app/brand/satrine-mark.png            emblem only, 512x512 transparent
  app/brand/satrine-logo.png            full lockup, dark wordmark (light backgrounds)
  app/brand/satrine-logo-dark.png       full lockup, light wordmark (dark backgrounds)
  app/brand/satrine-horizontal.png      emblem next to the wordmark, dark text
  app/brand/satrine-horizontal-dark.png emblem next to the wordmark, light text
  app/brand/satrine-square.png          1024x1024 square logo on Deep Navy
  app/brand/favicon.ico                 16/32/48 px favicon (transparent emblem, no tile)
  app/brand/favicon.png                 64 px favicon preview (transparent emblem)
  build/icon.png                        512x512 app icon: transparent emblem, no tile, no wording
  build/icon.ico                        16/24/32/48/64/128/256 px app icon (same emblem)

Run with:  python scripts/make-brand-assets.py
"""
import os
from collections import deque
from PIL import Image
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRAND = os.path.join(ROOT, 'app', 'brand')
BUILD = os.path.join(ROOT, 'build')
SRC = os.path.join(BRAND, 'satrine-art.jpg')

NAVY = (16, 42, 67)        # #102A43 Deep Navy
BLUE = (49, 139, 203)      # #318BCB Satrine Blue
SKY = (107, 184, 232)      # #6BB8E8 Sky Blue
WHITE = (244, 247, 250)    # #F4F7FA
GREY = (170, 184, 197)     # #AAB8C5

# Emblem width as a share of the icon width. Keep the same value as ART_WIDTH_RATIO in
# scripts/make-icon.cjs and as the Chrome and Edge icons.
ICON_FILL = 0.953


def load_cutout():
    """Remove the near-white studio background with a soft edge and no white halo."""
    rgb = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
    border = np.concatenate([rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3),
                             rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    # Soft alpha: <=12 is background, >=40 is solid art.
    alpha = np.clip((dist - 12.0) / 28.0, 0.0, 1.0)
    a3 = alpha[..., None]
    # Un-mix the background from translucent edge pixels so no light fringe remains.
    safe = np.maximum(a3, 0.08)
    fg = (rgb - (1.0 - a3) * bg) / safe
    fg = np.clip(fg, 0, 255)
    out = np.dstack([fg, alpha * 255.0]).astype(np.float32)
    # The glass planet has bright white highlights that look like background.  Keep the ball solid
    # (source pixels, full alpha) inside a soft circle around its centre; open space and ring gaps
    # outside the ball stay transparent.
    yy, xx = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]].astype(np.float32)
    rad = np.sqrt((xx - 504.0) ** 2 + (yy - 428.0) ** 2)
    w = np.clip((120.0 - rad) / 16.0, 0.0, 1.0)[..., None]
    out[..., :3] = out[..., :3] * (1.0 - w) + rgb * w
    out[..., 3] = out[..., 3] * (1.0 - w[..., 0]) + 255.0 * w[..., 0]
    out = np.clip(out, 0, 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA'), bg


def fill_enclosed(img, box, th=128):
    """Make transparent pockets inside `box` opaque when they do not touch the box border."""
    arr = np.asarray(img).copy()
    x0, y0, x1, y1 = box
    x1 = min(x1, arr.shape[1]); y1 = min(y1, arr.shape[0])
    sub = arr[y0:y1, x0:x1]
    clear = sub[..., 3] < th
    h, w = clear.shape
    seen = np.zeros_like(clear)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if clear[y, x] and not seen[y, x]:
                seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if clear[y, x] and not seen[y, x]:
                seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and clear[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    pocket = clear & ~seen
    sub[pocket, 3] = 255
    arr[y0:y1, x0:x1] = sub
    print('closed enclosed pockets:', int(pocket.sum()), 'px')
    return Image.fromarray(arr, 'RGBA')


def bbox_of(img, y0=0, y1=None, x0=0, x1=None, th=140):
    a = np.asarray(img)[..., 3]
    y1 = a.shape[0] if y1 is None else y1
    x1 = a.shape[1] if x1 is None else x1
    sub = a[y0:y1, x0:x1] > th
    ys, xs = np.where(sub)
    if len(ys) == 0:
        raise SystemExit('empty band when looking for artwork')
    return (x0 + int(xs.min()), y0 + int(ys.min()), x0 + int(xs.max()) + 1, y0 + int(ys.max()) + 1)


def pad_crop(img, box, pad=0):
    x0, y0, x1, y1 = box
    box = (max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad))
    return img.crop(box)


def recolor_text(img, box, colors):
    """Swap dark wordmark pixels for light ones so the lockup reads on dark backgrounds."""
    out = img.copy()
    arr = np.asarray(out).astype(np.float32)
    x0, y0, x1, y1 = box
    band = arr[y0:y1, x0:x1]
    rgb = band[..., :3]
    alpha = band[..., 3]
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    # How dark the original ink is (1 = darkest).  Covers navy SATRINE and slate BROWSER.
    ink = np.clip((235.0 - lum) / 200.0, 0.0, 1.0)
    for target in colors:
        weight = ink[..., None]
        band[..., :3] = rgb * (1.0 - weight) + np.array(target, dtype=np.float32) * weight
    arr[y0:y1, x0:x1] = band
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')


def fit_on_canvas(img, size, margin):
    scale = (size - 2 * margin) / max(img.width, img.height)
    w = max(1, round(img.width * scale))
    h = max(1, round(img.height * scale))
    small = img.resize((w, h), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.paste(small, ((size - w) // 2, (size - h) // 2), small)
    return canvas


def app_icon(size, art, art_width_ratio=ICON_FILL):
    """Just the planet emblem on a transparent square: no background tile and no wording.

    The emblem is trimmed to its visible pixels and scaled so it is `art_width_ratio` of the
    icon width, as wide as the Google Chrome and Microsoft Edge icons; its height keeps the
    artwork's own wider-than-tall shape.
    """
    alpha = np.asarray(art)[..., 3] > 0
    ys, xs = np.where(alpha)
    trimmed = art.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    w = max(1, round(size * art_width_ratio))
    h = max(1, round(trimmed.height * w / trimmed.width))
    small = trimmed.resize((w, h), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(small, ((size - w) // 2, (size - h) // 2))
    return canvas


def main():
    os.makedirs(BRAND, exist_ok=True)
    os.makedirs(BUILD, exist_ok=True)
    cut, bg = load_cutout()
    print('background colour', bg)

    # Bands measured on the 1024 px source: emblem, SATRINE, BROWSER.
    emblem_box = bbox_of(cut, 200, 630, th=120)
    word_box = bbox_of(cut, 640, 730, th=120)
    sub_box = bbox_of(cut, 735, 800, th=120)
    print('emblem', emblem_box, 'word', word_box, 'sub', sub_box)

    emblem = pad_crop(cut, emblem_box, pad=6)
    word = pad_crop(cut, word_box, pad=4)
    sub = pad_crop(cut, sub_box, pad=4)

    # Emblem on a square transparent canvas.
    mark = fit_on_canvas(emblem, 512, margin=14)
    mark.save(os.path.join(BRAND, 'satrine-mark.png'))

    # Full lockup (light background: dark text) and dark-background variant.
    x0 = min(emblem_box[0], word_box[0], sub_box[0]) - 12
    x1 = max(emblem_box[2], word_box[2], sub_box[2]) + 12
    lock_box = (max(0, x0), max(0, emblem_box[1] - 12), min(cut.width, x1), min(cut.height, sub_box[3] + 12))
    lock = cut.crop(lock_box)
    lock.save(os.path.join(BRAND, 'satrine-logo.png'))
    # Text boxes inside the cropped lockup.
    def rel(box):
        return (box[0] - lock_box[0], box[1] - lock_box[1], box[2] - lock_box[0], box[3] - lock_box[1])
    lock_dark = recolor_text(lock, rel(word_box), [WHITE])
    lock_dark = recolor_text(lock_dark, rel(sub_box), [GREY])
    lock_dark.save(os.path.join(BRAND, 'satrine-logo-dark.png'))

    # Horizontal lockup: emblem left, SATRINE (with BROWSER below) right.
    H = 340
    eh = 300
    ew = round(emblem.width * eh / emblem.height)
    e_small = emblem.resize((ew, eh), Image.LANCZOS)
    gap = 44
    text_h = round((sub_box[3] - word_box[1]) * 0.86)
    text_w = round((max(word_box[2], sub_box[2]) - min(word_box[0], sub_box[0])) * 0.86)
    txt = cut.crop((min(word_box[0], sub_box[0]), word_box[1], max(word_box[2], sub_box[2]), sub_box[3]))
    txt_small = txt.resize((text_w, text_h), Image.LANCZOS)
    W = ew + gap + text_w + 24
    hor = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ex = 12
    hor.alpha_composite(e_small, (ex, (H - eh) // 2))
    tx = ex + ew + gap
    ty = (H - text_h) // 2
    hor.alpha_composite(txt_small, (tx, ty))
    hor.save(os.path.join(BRAND, 'satrine-horizontal.png'))
    hor_dark = hor.copy()
    # Recolour the text block only (right of the emblem).
    tb_global = (tx, ty, tx + text_w, ty + text_h)
    band = word_box[1] - word_box[1]  # wordmark starts at the top of the text crop
    wb = (0, 0, text_w, round((word_box[3] - word_box[1]) / (sub_box[3] - word_box[1]) * text_h) + 1)
    sb = (0, wb[3] - 2, text_w, text_h)
    hor_dark = recolor_text(hor_dark, (tb_global[0], tb_global[1], tb_global[2], tb_global[1] + wb[3]), [WHITE])
    hor_dark = recolor_text(hor_dark, (tb_global[0], tb_global[1] + wb[3] - 2, tb_global[2], tb_global[3]), [GREY])
    hor_dark.save(os.path.join(BRAND, 'satrine-horizontal-dark.png'))

    # Square logo on Deep Navy.
    sq = Image.new('RGBA', (1024, 1024), NAVY + (255,))
    arr = np.zeros((1024, 1024, 4), dtype=np.uint8)
    yy, xx = np.mgrid[0:1024, 0:1024].astype(np.float32)
    d = np.sqrt(((xx - 512) / 760) ** 2 + ((yy - 330) / 620) ** 2)
    glow = np.clip(1 - d, 0, 1) ** 1.6
    base = np.array([16, 42, 67], dtype=np.float32)
    hi = np.array([27, 68, 105], dtype=np.float32)
    mix = base * (1 - glow[..., None]) + hi * glow[..., None]
    arr[..., :3] = mix.astype(np.uint8)
    arr[..., 3] = 255
    sq = Image.fromarray(arr, 'RGBA')
    inner = lock_dark
    target_w = 760
    sc = target_w / inner.width
    inner = inner.resize((target_w, round(inner.height * sc)), Image.LANCZOS)
    sq.alpha_composite(inner, ((1024 - inner.width) // 2, (1024 - inner.height) // 2 - 10))
    sq.convert('RGB').save(os.path.join(BRAND, 'satrine-square.png'))

    # App icon and favicon: just the emblem on a transparent square (no tile, no wording),
    # at the same fill as the Chrome and Edge icons, at every Windows icon size.
    icon512 = app_icon(512, emblem)
    icon512.save(os.path.join(BUILD, 'icon.png'))
    ico_sizes = [16, 24, 32, 48, 64, 128, 256]
    icon512.save(os.path.join(BUILD, 'icon.ico'), format='ICO', sizes=[(s, s) for s in ico_sizes])
    fav = [16, 32, 48]
    icon512.save(os.path.join(BRAND, 'favicon.ico'), format='ICO', sizes=[(s, s) for s in fav])
    icon512.resize((64, 64), Image.LANCZOS).save(os.path.join(BRAND, 'favicon.png'))
    print('brand assets written')


if __name__ == '__main__':
    main()
