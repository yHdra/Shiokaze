"""Stage A contact sheets: download gifpreview first-frames and compose numbered sheets per character."""
import os, sys, json, io, time, math
import requests
from concurrent.futures import ThreadPoolExecutor, as_completed
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
CANDS = os.path.join(ROOT, "_raw", "cands")
PREV = os.path.join(ROOT, "_raw", "previews")
SHEETS = os.path.join(ROOT, "_raw", "sheets")
for p in (PREV, SHEETS):
    os.makedirs(p, exist_ok=True)

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
S = requests.Session()
S.headers.update({"User-Agent": UA})

COLS, ROWS, CELL = 8, 6, 118
PER_SHEET = COLS * ROWS


def fetch_preview(c):
    gid = c["id"]
    for ext in ("png", "jpg"):
        p = os.path.join(PREV, gid + "." + ext)
        if os.path.exists(p):
            return gid, p
    url = c.get("preview")
    if not url:
        return gid, None
    for attempt in range(2):
        try:
            r = S.get(url, timeout=20)
            if r.status_code == 200 and len(r.content) > 200:
                ext = "png" if "png" in (r.headers.get("content-type") or "") or ".png" in url else "webp"
                p = os.path.join(PREV, gid + "." + ext)
                open(p, "wb").write(r.content)
                return gid, p
        except Exception:
            time.sleep(0.5)
    return gid, None


def load_font(size):
    for f in (r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\arial.ttf"):
        if os.path.exists(f):
            try:
                return ImageFont.truetype(f, size)
            except Exception:
                pass
    return ImageFont.load_default()


FONT = load_font(15)


def make_sheets(cid):
    cands = [c for c in json.load(open(os.path.join(CANDS, cid + ".json"), encoding="utf-8")) if c["stage_a"]]
    # limit 96 per char to keep it reasonable
    cands = cands[:96]
    with ThreadPoolExecutor(max_workers=12) as ex:
        futs = [ex.submit(fetch_preview, c) for c in cands]
        for f in as_completed(futs):
            pass
    out = []
    for si in range(0, len(cands), PER_SHEET):
        chunk = cands[si:si + PER_SHEET]
        sheet = Image.new("RGB", (COLS * CELL, ROWS * CELL), (24, 24, 28))
        d = ImageDraw.Draw(sheet)
        mapping = []
        for i, c in enumerate(chunk):
            gid = c["id"]
            img = None
            for ext in ("png", "webp", "jpg"):
                p = os.path.join(PREV, gid + "." + ext)
                if os.path.exists(p):
                    try:
                        img = Image.open(p).convert("RGBA")
                        break
                    except Exception:
                        pass
            cx, cy = (i % COLS) * CELL, (i // COLS) * CELL
            if img:
                img.thumbnail((CELL - 4, CELL - 4), Image.LANCZOS)
                bg = Image.new("RGBA", (CELL - 4, CELL - 4), (60, 60, 68, 255))
                bg.paste(img, ((CELL - 4 - img.width) // 2, (CELL - 4 - img.height) // 2), img)
                sheet.paste(bg.convert("RGB"), (cx + 2, cy + 2))
            idx = si + i
            label = f"{idx} {c['duration']:.1f}s"
            d.rectangle([cx + 2, cy + 2, cx + 2 + 8 * len(label) + 4, cy + 20], fill=(0, 0, 0))
            d.text((cx + 4, cy + 3), label, fill=(255, 230, 60), font=FONT)
            mapping.append({"idx": idx, "id": gid, "dur": c["duration"], "desc": c["desc"], "tags": c["tags"][:10]})
        outp = os.path.join(SHEETS, f"{cid}_{si // PER_SHEET}.jpg")
        sheet.save(outp, quality=88)
        json.dump(mapping, open(os.path.join(SHEETS, f"{cid}_{si // PER_SHEET}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        out.append(outp)
    print(cid, "cands", len(cands), "sheets", len(out))
    return out


if __name__ == "__main__":
    for cid in sys.argv[1:]:
        make_sheets(cid)
