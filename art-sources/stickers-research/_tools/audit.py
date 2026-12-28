# -*- coding: utf-8 -*-
import os, json, glob
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
man = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))
sh = json.load(open(os.path.join(ROOT, "shared-in-game", "manifest.json"), encoding="utf-8"))

errors, small, total = [], [], 0
sizes = {}
for cid, c in man["characters"].items():
    for it in c["items"]:
        p = os.path.join(ROOT, it["file"])
        total += 1
        if not os.path.exists(p):
            errors.append(("missing", it["file"])); continue
        try:
            with Image.open(p) as im:
                w, h = im.size
        except Exception as e:
            errors.append(("broken", it["file"], str(e))); continue
        if min(w, h) < 100:
            small.append((it["file"], w, h))
        if it["dims"] and list((w, h)) != it["dims"]:
            errors.append(("dims_mismatch", it["file"], it["dims"], (w, h)))
        sizes[it["file"]] = (w, h)

# shared manifest check
sh_err = []
for it in sh["items"]:
    p = os.path.join(ROOT, "shared-in-game", it["file"])
    if not os.path.exists(p):
        sh_err.append(it["file"])

# stray files in candidate dirs not in manifest
manifest_files = {it["file"] for c in man["characters"].values() for it in c["items"]}
stray = []
for cid in man["characters"]:
    for p in glob.glob(os.path.join(ROOT, cid, "*.png")):
        rel = f"{cid}/{os.path.basename(p)}"
        if rel not in manifest_files:
            stray.append(rel)

print("manifest items:", total, "errors:", errors[:5], "small:", small, "stray:", stray, "shared missing:", sh_err[:5])
print("candidates on disk:", sum(len([f for f in glob.glob(os.path.join(ROOT, cid, '*.png'))]) for cid in man["characters"]))
print("review on disk:", len(glob.glob(os.path.join(ROOT, "_review", "*", "*.png"))) + len(glob.glob(os.path.join(ROOT, "_review", "_sigstick", "*.png"))))
print("shared on disk:", len(glob.glob(os.path.join(ROOT, "shared-in-game", "*", "*.png"))))
print("totals:", man["totals"])
# per-char summary
for cid, c in man["characters"].items():
    cands = [i for i in c["items"] if i["style_ok"] and i["bucket"] == "candidate"]
    orig = {}
    for i in cands:
        key = "in-game" if i["kind"] == "in-game" and i["origin"].startswith("umamusu") else ("line" if i["kind"] == "line" else "sigstick")
        orig[key] = orig.get(key, 0) + 1
    print(f"{cid}: ok={len(cands)} {orig} rejected={c['rejected_style']}")
# dimension stats for candidates
from collections import Counter
cnt = Counter()
for cid, c in man["characters"].items():
    for i in c["items"]:
        if i["style_ok"] and i["bucket"] == "candidate":
            cnt[tuple(sizes[i["file"]])] += 1
print("candidate dims:", dict(cnt))
