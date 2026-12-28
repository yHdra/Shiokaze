# -*- coding: utf-8 -*-
"""Build a labeled contact sheet from a folder of sticker images.
Usage: py sheet.py <folder> <out.jpg> [--cols 6] [--cell 220] [--pattern *.png] [--max 60] [--start 0]
Checkerboard shows through transparency. Labels are filename (without extension).
"""
import sys, os, argparse, math
from PIL import Image, ImageDraw, ImageFont

def font(size):
    for p in (r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"):
        try:
            return ImageFont.truetype(p, size)
        except Exception:
            pass
    return ImageFont.load_default()

def checker(w, h, s=12):
    bg = Image.new("RGB", (w, h), (205, 205, 205))
    d = ImageDraw.Draw(bg)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if ((x // s) + (y // s)) % 2 == 0:
                d.rectangle([x, y, x + s - 1, y + s - 1], fill=(238, 238, 238))
    return bg

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("out")
    ap.add_argument("--cols", type=int, default=6)
    ap.add_argument("--cell", type=int, default=220)
    ap.add_argument("--pattern", default="*")
    ap.add_argument("--max", type=int, default=72)
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--label", default="name")
    a = ap.parse_args()

    import fnmatch
    files = sorted(
        [f for f in os.listdir(a.folder) if fnmatch.fnmatch(f, a.pattern) and os.path.isfile(os.path.join(a.folder, f))],
        key=lambda s: (len(s), s.lower()),
    )
    files = files[a.start:a.start + a.max]
    if not files:
        print("no files"); return
    cols = a.cols
    rows = math.ceil(len(files) / cols)
    lab_h = 22
    pad = 6
    cw = a.cell + pad * 2
    ch = a.cell + lab_h + pad * 2
    sheet = Image.new("RGB", (cols * cw, rows * ch), (24, 24, 24))
    fnt = font(13)
    d = ImageDraw.Draw(sheet)
    for i, fn in enumerate(files):
        r, c = divmod(i, cols)
        x0, y0 = c * cw + pad, r * ch + pad
        try:
            im = Image.open(os.path.join(a.folder, fn))
            im.seek(0)
            im = im.convert("RGBA")
        except Exception as e:
            d.text((x0, y0 + 10), f"ERR {fn}: {e}", fill=(255, 80, 80), font=fnt)
            continue
        w, h = im.size
        scale = min(a.cell / w, a.cell / h)
        nw, nh = max(1, int(w * scale)), max(1, int(h * scale))
        im2 = im.resize((nw, nh), Image.LANCZOS)
        bg = checker(nw, nh)
        bg.paste(im2, (0, 0), im2)
        sheet.paste(bg, (x0 + (a.cell - nw) // 2, y0 + (a.cell - nh) // 2))
        if a.label == "name":
            label = os.path.splitext(fn)[0]
        else:
            label = fn
        # truncate long labels
        while d.textlength(label, font=fnt) > a.cell and len(label) > 4:
            label = label[:-2]
        d.text((x0, y0 + a.cell + 3), label, fill=(255, 220, 120), font=fnt)
    sheet.save(a.out, quality=88)
    print("saved", a.out, sheet.size, "files:", len(files))

if __name__ == "__main__":
    main()
