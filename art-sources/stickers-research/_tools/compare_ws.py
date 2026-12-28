# -*- coding: utf-8 -*-
"""Compare stickers-research candidates with existing world/shiokaze/workspaces/<id>/stickers (read-only)."""
import os, json, glob
from PIL import Image
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
PROJ = os.path.abspath(os.path.join(ROOT, "..", ".."))
WS = os.path.join(PROJ, "world", "shiokaze", "workspaces")

def sig(path, size=40):
    im = Image.open(path).convert("RGBA")
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    g = bg.convert("L").resize((size, size), Image.LANCZOS)
    a = np.asarray(g, dtype=np.float32) / 255.0
    a = (a - a.mean()) / (a.std() + 1e-6)
    return a

def mse(a, b):
    return float(((a - b) ** 2).mean())

def main():
    man = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))
    out = {}
    for cid, c in man["characters"].items():
        wdir = os.path.join(WS, cid, "stickers")
        ws_files = [p for p in glob.glob(os.path.join(wdir, "*")) if os.path.splitext(p)[1].lower() in (".png", ".webp", ".jpg", ".jpeg")]
        ws_sigs = {os.path.splitext(os.path.basename(p))[0]: sig(p) for p in ws_files}
        cands = [i for i in c["items"] if i["style_ok"]]
        used = []
        for i in cands:
            s = sig(os.path.join(ROOT, i["file"]))
            best = min(((mse(s, v), k) for k, v in ws_sigs.items()), default=(9, None))
            if best[0] < 0.06:
                used.append({"file": i["file"], "ws": best[1], "mse": round(best[0], 4)})
        out[cid] = {
            "ws_files": sorted(os.path.splitext(os.path.basename(p))[0] for p in ws_files),
            "candidates": len(cands),
            "already_in_ws": used,
        }
    json.dump(out, open(os.path.join(ROOT, "_tools", "ws_compare.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for cid, v in out.items():
        print(f"{cid}: cand={v['candidates']} ws={v['ws_files']} used={[u['ws']+'<='+os.path.basename(u['file']) for u in v['already_in_ws']]}")

if __name__ == "__main__":
    main()
