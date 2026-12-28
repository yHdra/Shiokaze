# -*- coding: utf-8 -*-
"""Build stickers-research candidate folders + manifest from curated wiki_data + cache stamps.
- candidates (style_ok=True) -> <id>/<name>.png
- rejected (style_ok=False)   -> _review/<id>/<kind>_<orig>.png
- reference in-game catalogue -> shared-in-game/<id>/<mood>_<lang>.png (+ manifest)
- manifest.json at stickers-research root
"""
import os, sys, json, shutil, time, re
from datetime import datetime, timezone
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
PROJ = os.path.abspath(os.path.join(ROOT, "..", ".."))
CACHE = os.path.join(PROJ, "art-sources", "cache", "umamusu-wiki")
STAMPS = os.path.join(CACHE, "stamps")
sys.path.insert(0, HERE)
from wiki_data import CHARS, BAD_WHY

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
LINE_CDN = "https://stickershop.line-scdn.net/stickershop/v1/sticker/{id}/iphone/sticker@2x.png"
LINE_PAGE = "https://store.line.me/stickershop/product/{pid}/ja"

def line_product(sid):
    n = int(sid)
    if 61500318 <= n <= 61500357: return "4032199"   # TV anime S1 (40)
    if 413197334 <= n <= 413197373: return "23915"   # anime Season2 (40)
    if 101009846 <= n <= 101009885: return "5161474" # Paka Tube (40)
    if 495187350 <= n <= 495187373: return None      # 24-stamp set (race set, product not resolved)
    return None

def dims(path):
    try:
        with Image.open(path) as im:
            return list(im.size)
    except Exception as e:
        return None

def main():
    chars = json.load(open(os.path.join(PROJ, "data", "characters.json"), encoding="utf-8"))
    idx = json.load(open(os.path.join(CACHE, "stamps-index.json"), encoding="utf-8"))
    info = json.load(open(os.path.join(CACHE, "stamps-info.json"), encoding="utf-8"))

    # validation against wiki index
    errors = []
    for c in chars:
        cid = c["id"]
        want = [s["file"] for s in idx[cid]["stamps"]]
        got = [e[1] for e in CHARS.get(cid, [])]
        if sorted(want) != sorted(got):
            errors.append((cid, sorted(set(want) - set(got)), sorted(set(got) - set(want)), [x for x in set(got) if got.count(x) > 1]))
    if errors:
        for e in errors: print("MISMATCH", e)
        raise SystemExit(1)
    print("validation ok: all 189 wiki stamp entries covered exactly once")

    manifest = {
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "project": "Shiokaze stickers research (agent #5)",
        "universe": "26 canonical heroines from data/characters.json",
        "note": "Personal stickers only: every sticker belongs to the heroine depicted. style_ok follows the user's taste filter (clean cute chibi, solo heroine, short/no caption, transparent bg). style_ok=true files live in <id>/, rejected official stamps in _review/<id>/ for audit. shared-in-game/ is a REFERENCE catalogue of official in-game stamps only and must NOT be used as a cross-heroine shared pack.",
        "characters": {},
    }
    shared = {
        "generated": manifest["generated"],
        "note": "REFERENCE ONLY. Catalogue of all official In-game stamp (JP) / In-game stamp (EN) from umamusu.wiki galleries. Do NOT deploy as a shared pack: a heroine may only send stamps depicting herself. Files are kept so the parent can pick the right one per heroine.",
        "counts": {},
        "items": [],
    }

    srcs = {}
    n_ok = n_bad = n_ig = n_igen = 0
    failed_dl = []
    for c in chars:
        cid, name_en, name_ru = c["id"], c["name_en"], c["name_ru"]
        page = f"https://umamusu.wiki/wiki/{name_en.replace(' ', '_')}/Gallery"
        d_ok = os.path.join(ROOT, cid)
        d_rev = os.path.join(ROOT, "_review", cid)
        d_sh = os.path.join(ROOT, "shared-in-game", cid)
        os.makedirs(d_ok, exist_ok=True); os.makedirs(d_rev, exist_ok=True); os.makedirs(d_sh, exist_ok=True)
        items = []
        for e in CHARS[cid]:
            tag, orig = e[0], e[1]
            src = os.path.join(STAMPS, orig)
            if not os.path.exists(src):
                print("MISSING CACHE FILE", src); continue
            wiki_url = info[orig]["url"]
            if tag in ("ig", "igen"):
                _, _, mood, text, lang, why, look = e
                is_en = (tag == "igen")
                kind = "in-game"
                fname = f"ingame_{mood}_{lang}.png"
                dst = os.path.join(d_ok, fname)
                shutil.copyfile(src, dst)
                shutil.copyfile(src, os.path.join(d_sh, f"{mood}_{lang}.png"))
                origin = "umamusu.wiki stamp (In-game stamp EN)" if is_en else "umamusu.wiki stamp (In-game stamp)"
                items.append({
                    "file": f"{cid}/{fname}", "kind": kind, "bucket": "candidate", "style_ok": True,
                    "mood": mood, "lang": lang, "text": text, "notes": why,
                    "origin": origin, "official": True, "source_url": wiki_url, "page_url": page,
                    "wiki_file": orig, "dims": dims(dst),
                })
                shared["items"].append({
                    "id": cid, "file": f"{cid}/{mood}_{lang}.png", "lang": lang, "text": text, "mood": mood,
                    "style_ok": True, "why": why, "look": look, "source_url": wiki_url,
                    "page_url": page, "wiki_file": orig, "origin": origin, "official": True,
                    "dims": dims(dst),
                })
                if is_en: n_igen += 1
                else: n_ig += 1
                n_ok += 1
            elif tag == "lineok":
                _, _, name, mood, text, why = e
                sid = os.path.splitext(orig)[0]
                dst = os.path.join(d_ok, name + ".png")
                ok = False
                if not os.path.exists(dst):
                    import requests
                    for attempt in range(3):
                        try:
                            r = requests.get(LINE_CDN.format(id=sid), headers={"User-Agent": UA}, timeout=30)
                            if r.status_code == 200 and len(r.content) > 1000:
                                open(dst, "wb").write(r.content)
                                ok = dims(dst) is not None
                                time.sleep(0.3)
                                break
                            elif r.status_code in (429, 500, 502, 503):
                                time.sleep(2 + attempt * 2)
                            else:
                                break
                        except Exception as ex:
                            time.sleep(2)
                else:
                    ok = True
                pid = line_product(sid)
                if ok:
                    origin = "LINE STORE official (LINE CDN sticker@2x)"
                    url = LINE_CDN.format(id=sid)
                    purl = LINE_PAGE.format(pid=pid) if pid else page
                    note_src = ""
                else:
                    shutil.copyfile(src, dst)
                    origin = "umamusu.wiki stamp (LINE stamp)"
                    url = wiki_url
                    purl = page
                    note_src = " LINE CDN 2x недоступен — взят вики-файл 185px."
                    failed_dl.append(f"{cid}/{orig}")
                items.append({
                    "file": f"{cid}/{name}.png", "kind": "line", "bucket": "candidate", "style_ok": True,
                    "mood": mood, "lang": "jp" if text else "none", "text": text, "notes": why + note_src,
                    "origin": origin, "official": True, "source_url": url, "page_url": purl,
                    "wiki_file": orig, "wiki_url": wiki_url, "dims": dims(dst),
                })
                n_ok += 1
            else:  # bad
                _, _, text, code = e
                why = BAD_WHY[code]
                is_ig = info[orig] is not None and orig.startswith("1000") or (orig in [s["file"] for s in idx[cid]["stamps"] if s["title"].startswith("In-game")])
                # robust: check index titles
                title = next(s["title"] for s in idx[cid]["stamps"] if s["file"] == orig)
                kind = "in-game" if title.startswith("In-game") else "line"
                prefix = "ingame" if kind == "in-game" else "line"
                fname = f"{prefix}_{orig}"
                dst = os.path.join(d_rev, fname)
                shutil.copyfile(src, dst)
                lang = "en" if text and re.fullmatch(r"[\x00-\x7f]+", text) else ("none" if not text else "jp")
                origin = "umamusu.wiki stamp (LINE stamp)" if kind == "line" else ("umamusu.wiki stamp (In-game stamp EN)" if orig.endswith("GL.png") else "umamusu.wiki stamp (In-game stamp)")
                items.append({
                    "file": f"_review/{cid}/{fname}", "kind": kind, "bucket": "review", "style_ok": False,
                    "mood": None, "lang": lang, "text": text, "notes": why,
                    "origin": origin, "official": True, "source_url": wiki_url, "page_url": page,
                    "wiki_file": orig, "wiki_file_title": title, "dims": dims(dst),
                })
                n_bad += 1
        manifest["characters"][cid] = {
            "name_en": name_en, "name_ru": name_ru, "gallery_url": page,
            "wiki_stamp_count": len(idx[cid]["stamps"]),
            "candidates_style_ok": sum(1 for i in items if i["style_ok"]),
            "rejected_style": sum(1 for i in items if not i["style_ok"]),
            "items": items,
        }
        print(f"{cid}: ok={manifest['characters'][cid]['candidates_style_ok']} rejected={manifest['characters'][cid]['rejected_style']}")

    manifest["totals"] = {
        "candidates_style_ok": n_ok, "rejected_official": n_bad,
        "in_game_jp": n_ig, "in_game_en": n_igen, "in_game_total": n_ig + n_igen,
        "line_cdn_fallback": failed_dl,
    }
    shared["counts"] = {"total": n_ig + n_igen, "jp": n_ig, "en": n_igen,
                        "style_ok_true": sum(1 for i in shared["items"] if i["style_ok"]),
                        "style_ok_false": sum(1 for i in shared["items"] if not i["style_ok"])}
    json.dump(manifest, open(os.path.join(ROOT, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(shared, open(os.path.join(ROOT, "shared-in-game", "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("TOTAL ok:", n_ok, "rejected:", n_bad, "in-game jp/en:", n_ig, n_igen)
    print("LINE fallback:", len(failed_dl), failed_dl[:10])
    print("shared items:", len(shared["items"]), shared["counts"])

if __name__ == "__main__":
    main()
