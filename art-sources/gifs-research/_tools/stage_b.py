"""Stage B: download shortlisted media (mp4 preferred), probe, extract 5 frames, compose per-character strips."""
import os, sys, json, subprocess, time, shutil, tempfile
import requests
from concurrent.futures import ThreadPoolExecutor, as_completed
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
RAW = os.path.join(ROOT, "_raw")
CANDS = os.path.join(RAW, "cands")
SHEETS = os.path.join(RAW, "sheets")
MEDIA = os.path.join(RAW, "media")
STRIPS = os.path.join(RAW, "strips")
for p in (MEDIA, STRIPS):
    os.makedirs(p, exist_ok=True)
sys.path.insert(0, os.path.join(ROOT, "_tools"))
from shortlists import SHORTLISTS

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
S = requests.Session()
S.headers.update({"User-Agent": UA})
FFMPEG = r"C:\ffmpeg\bin\ffmpeg.exe"
FFPROBE = r"C:\ffmpeg\bin\ffprobe.exe"

NFRAMES = 5
FRAME = 128
LABEL_W = 96
ROWS_PER_SHEET = 8
FONT = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 14)
FONT_S = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 11)


def load_all_cands(cid):
    d = {}
    for c in json.load(open(os.path.join(CANDS, cid + ".json"), encoding="utf-8")):
        d[c["id"]] = c
    return d


def resolve(cid, items, cands):
    sheet_files = sorted(f for f in os.listdir(SHEETS) if f.startswith(cid + "_") and f.endswith(".json"))
    idx_map = {}
    for sf in sheet_files:
        for x in json.load(open(os.path.join(SHEETS, sf), encoding="utf-8")):
            idx_map[x["idx"]] = x["id"]
    out = []
    for it in items:
        if isinstance(it, int):
            gid = idx_map.get(it)
        elif isinstance(it, str) and it.startswith("id:"):
            gid = it[3:]
        else:
            gid = None
        if gid and gid in cands and gid not in [o["id"] for o in out]:
            out.append(cands[gid])
        elif gid and gid not in cands:
            print("  missing cand", cid, it, gid)
    return out


def download_media(c):
    """Return (path, kind). Prefer original mp4, then gif, then tiny mp4."""
    gid = c["id"]
    options = []
    if c.get("mp4_url"):
        options.append((c["mp4_url"], "mp4"))
    if c.get("gif_url"):
        options.append((c["gif_url"], "gif"))
    if c.get("tiny_mp4"):
        options.append((c["tiny_mp4"], "mp4"))
    for url, kind in options:
        p = os.path.join(MEDIA, gid + "." + kind)
        if os.path.exists(p) and os.path.getsize(p) > 500:
            return p, kind
        for attempt in range(2):
            try:
                r = S.get(url, timeout=40)
                if r.status_code == 200 and len(r.content) > 500:
                    open(p, "wb").write(r.content)
                    return p, kind
            except Exception:
                time.sleep(0.6)
    return None, None


def probe(path):
    try:
        out = subprocess.run([FFPROBE, "-v", "error", "-select_streams", "v:0", "-show_entries",
                              "stream=width,height,nb_frames,avg_frame_rate,duration:format=duration",
                              "-of", "json", path], capture_output=True, text=True, timeout=30).stdout
        d = json.loads(out or "{}")
        st = (d.get("streams") or [{}])[0]
        dur = float(st.get("duration") or (d.get("format") or {}).get("duration") or 0)
        fr = st.get("avg_frame_rate") or "0/0"
        try:
            num, den = fr.split("/")
            fps = float(num) / float(den) if float(den) else 0
        except Exception:
            fps = 0
        return {"w": st.get("width"), "h": st.get("height"), "dur": dur, "fps": round(fps, 1),
                "nb_frames": st.get("nb_frames")}
    except Exception as e:
        return {"err": str(e)}


def extract_frames(path, gid, dur, n=NFRAMES):
    outdir = os.path.join(MEDIA, "_frames_" + gid)
    if os.path.isdir(outdir) and len([f for f in os.listdir(outdir) if f.endswith(".jpg")]) >= n:
        return [os.path.join(outdir, f"f{i}.jpg") for i in range(n)]
    os.makedirs(outdir, exist_ok=True)
    paths = []
    d = max(dur, 0.2)
    for i in range(n):
        t = d * (i / (n - 1)) * 0.96 if n > 1 else 0
        outp = os.path.join(outdir, f"f{i}.jpg")
        cmd = [FFMPEG, "-y", "-v", "error", "-ss", f"{t:.3f}", "-i", path, "-frames:v", "1",
               "-vf", f"scale={FRAME}:{FRAME}:force_original_aspect_ratio=decrease,pad={FRAME}:{FRAME}:(ow-iw)/2:(oh-ih)/2:color=0x303038",
               "-q:v", "3", outp]
        subprocess.run(cmd, capture_output=True, timeout=30)
        if not os.path.exists(outp):
            # maybe seek beyond end; retry at 0
            subprocess.run([FFMPEG, "-y", "-v", "error", "-i", path, "-frames:v", "1", "-vf",
                            f"scale={FRAME}:{FRAME}:force_original_aspect_ratio=decrease,pad={FRAME}:{FRAME}:(ow-iw)/2:(oh-ih)/2:color=0x303038",
                            "-q:v", "3", outp], capture_output=True, timeout=30)
        paths.append(outp)
    return paths


def build_strip_sheets(cid, entries):
    """entries: list of dicts {cand, path, probe}"""
    sheets = []
    for si in range(0, len(entries), ROWS_PER_SHEET):
        chunk = entries[si:si + ROWS_PER_SHEET]
        W = LABEL_W + FRAME * NFRAMES
        H = 20 + len(chunk) * (FRAME + 6)
        im = Image.new("RGB", (W, H), (20, 20, 24))
        dr = ImageDraw.Draw(im)
        mapping = []
        for r, e in enumerate(chunk):
            gid = e["cand"]["id"]
            c = e["cand"]
            y = 20 + r * (FRAME + 6)
            frames = extract_frames(e["path"], gid, e["probe"].get("dur", 0) or c["duration"])
            dur = e["probe"].get("dur") or c["duration"]
            dr.text((4, y + 4), f"#{si + r}", fill=(255, 230, 60), font=FONT)
            dr.text((4, y + 24), f"{dur:.1f}s", fill=(230, 230, 230), font=FONT)
            dr.text((4, y + 42), f"{e['probe'].get('w')}x{e['probe'].get('h')}", fill=(170, 170, 170), font=FONT_S)
            dr.text((4, y + 58), f"{(c.get('gif_size') or 0) // 1024}K gif", fill=(170, 170, 170), font=FONT_S)
            dr.text((4, y + 74), f"id ..{gid[-5:]}", fill=(140, 140, 140), font=FONT_S)
            dr.text((4, y + 90), ",".join(c["tags"][:2])[:14], fill=(140, 200, 140), font=FONT_S)
            for i, fp in enumerate(frames):
                if os.path.exists(fp):
                    try:
                        im.paste(Image.open(fp).convert("RGB"), (LABEL_W + i * FRAME, y))
                    except Exception:
                        pass
            mapping.append({"n": si + r, "id": gid, "dur": dur, "desc": c["desc"], "tags": c["tags"][:10],
                            "itemurl": c["itemurl"], "gif_size": c.get("gif_size"), "mp4_size": c.get("mp4_size"),
                            "probe": e["probe"], "w": e["probe"].get("w"), "h": e["probe"].get("h")})
        outp = os.path.join(STRIPS, f"{cid}_{si // ROWS_PER_SHEET}.jpg")
        im.save(outp, quality=86)
        json.dump(mapping, open(os.path.join(STRIPS, f"{cid}_{si // ROWS_PER_SHEET}.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        sheets.append(outp)
    return sheets


def run(cid):
    cands = load_all_cands(cid)
    items = resolve(cid, SHORTLISTS[cid], cands)
    entries = []
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(download_media, c): c for c in items}
        for f in as_completed(futs):
            c = futs[f]
            try:
                path, kind = f.result()
            except Exception as e:
                path, kind = None, None
            if not path:
                print("  failed download", cid, c["id"])
                continue
            pr = probe(path)
            entries.append({"cand": c, "path": path, "probe": pr})
    order = {c["id"]: i for i, c in enumerate(items)}
    entries.sort(key=lambda e: order[e["cand"]["id"]])
    sheets = build_strip_sheets(cid, entries)
    print(cid, "entries", len(entries), "sheets", len(sheets))


if __name__ == "__main__":
    for cid in sys.argv[1:]:
        run(cid)
