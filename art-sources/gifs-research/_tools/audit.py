"""Independent audit of art-sources/gifs-research + stats for docs."""
import os, sys, json, re
from PIL import Image

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
SHIO = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze"
man = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))
chars = json.load(open(os.path.join(SHIO, "data", "characters.json"), encoding="utf-8"))
ids = [c["id"] for c in chars]
problems = []
listed = set()
for it in man["items"]:
    p = os.path.join(ROOT, it["file"])
    if not os.path.exists(p):
        problems.append(("missing", it["file"]))
        continue
    listed.add(os.path.normcase(os.path.abspath(p)))
    im = Image.open(p)
    n = getattr(im, "n_frames", 1)
    durs = []
    loop = im.info.get("loop")
    for i in range(n):
        im.seek(i)
        durs.append(im.info.get("duration", 0))
    dur = sum(durs) / 1000.0
    size = os.path.getsize(p)
    if im.format != "GIF": problems.append(("not gif", it["file"], im.format))
    if im.size != (256, 256): problems.append(("dims", it["file"], im.size))
    if n < 2: problems.append(("static", it["file"], n))
    if loop != 0: problems.append(("loop", it["file"], loop))
    if not (0.5 <= dur <= 4.2): problems.append(("duration", it["file"], dur))
    if size > 2 * 1024 * 1024: problems.append(("size", it["file"], size))
    if size != it["size_bytes"]: problems.append(("size mismatch", it["file"], size, it["size_bytes"]))
    if abs(dur - it["duration_s"]) > 0.06: problems.append(("dur mismatch", it["file"], dur, it["duration_s"]))
    if it["characters_in_frame"] != [it["id"]] or it["solo_ok"] is not True or it["style_ok"] is not True:
        problems.append(("flags", it["file"]))
    if it["origin"] != "tenor" or "tenor.com/view/" not in it["source_page"] or "media" not in it["direct_url"]:
        problems.append(("source", it["file"]))
# stray files in character dirs
for cid in ids:
    d = os.path.join(ROOT, cid)
    if not os.path.isdir(d):
        problems.append(("no dir", cid)); continue
    for f in os.listdir(d):
        fp = os.path.normcase(os.path.abspath(os.path.join(d, f)))
        if fp not in listed:
            problems.append(("stray", cid, f))
# gifs outside character dirs
for dp, dn, fn in os.walk(ROOT):
    rel = os.path.relpath(dp, ROOT)
    top = rel.split(os.sep)[0]
    for f in fn:
        if f.lower().endswith(".gif") and top not in ids:
            problems.append(("gif outside char dirs", os.path.join(rel, f)))
print("items:", len(man["items"]), "problems:", len(problems))
for p in problems[:30]:
    print("  ", p)

# stats per character
print("\nStats per character (candidates unique / stageA / shortlist / final, size sum KB):")
tot = {"unique": 0, "stageA": 0, "short": 0, "final": 0}
rows = []
for cid in ids:
    cands = json.load(open(os.path.join(ROOT, "_raw", "cands", cid + ".json"), encoding="utf-8"))
    uniq = len(cands); sa = sum(1 for c in cands if c["stage_a"])
    # shortlist count
    import importlib
    sys.path.insert(0, os.path.join(ROOT, "_tools"))
    from shortlists import SHORTLISTS
    sh = len(SHORTLISTS[cid])
    items = [i for i in man["items"] if i["id"] == cid]
    rows.append((cid, uniq, sa, sh, len(items), sum(i["size_bytes"] for i in items) // 1024))
    tot["unique"] += uniq; tot["stageA"] += sa; tot["short"] += sh; tot["final"] += len(items)
    print(f"  {cid:16s} {uniq:3d} {sa:3d} {sh:3d} {len(items):2d} {rows[-1][5]:5d}")
print("TOTAL", tot)
# source mix
from collections import Counter
print("source_media:", Counter(i["source_media"] for i in man["items"]))
print("moods:", Counter(i["mood"] for i in man["items"]).most_common())
print("enc:", Counter((i["encode"]["fps"], i["encode"]["colors"]) for i in man["items"]))
print("trimmed:", sum(1 for i in man["items"] if i["trim"]))
print("avg KB:", round(sum(i["size_kb"] for i in man["items"]) / len(man["items"]), 1), "avg dur:", round(sum(i["duration_s"] for i in man["items"]) / len(man["items"]), 2))
