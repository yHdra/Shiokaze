#!/usr/bin/env python3
"""Verify Shiokaze avatars + PNG stickers + GIF reactions the way Kazusa reads them.

Checks:
  * every one of the 26 ids from data/characters.json has avatar.png: readable PNG, 512x512 square,
    RGBA, transparent corners/background and a non-empty picture;
  * every id has stickers/ with exactly the picks and the GIFs from art-sources/gifs-research:
      - PNG stickers: 256x256 RGBA, transparent background present, opaque content present;
      - GIF reactions: valid GIF, 256x256, animated (>= 2 frames), loop=0, byte-identical to the
        gifs-research source, named gif-<mood>.gif; the gif- prefix is NOT declared in outfits;
  * PNG counts: the eight core heroines have 4-6 PNG stickers, the rest 3-5 (usually 3-4);
  * names: lowercase words joined by '-', no '-2', unique, allowed characters only;
  * stickers/stickers.json is valid JSON, its keys equal the PNG + GIF file stems, each look is
    non-empty and starts with the mood (PNG name, or <mood> for gif-<mood>); any outfit prefix
    must be declared in "outfits";
  * picks only use the heroine's OWN sources: wiki stamps listed on her Gallery page, her own
    petit chr / chara stand sprites, or research files inside her own folder marked style_ok;
    GIFs only from her own gifs-research folder, solo_ok, characters_in_frame == [cid];
  * art-sources/manifest.json lists the same files, sources, URLs, cached originals and totals
    (PNG + GIF = all sticker files).

Usage:  python tools/art/verify_art.py
Exit code 0 when everything passes.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE = os.path.join(ROOT, "art-sources", "cache", "umamusu-wiki")
WORKSPACES = os.path.join(ROOT, "world", "shiokaze", "workspaces")
MANIFEST = os.path.join(ROOT, "art-sources", "manifest.json")
PICKS = os.path.join(ROOT, "tools", "art", "picks.json")
RESEARCH = os.path.join(ROOT, "art-sources", "stickers-research")
GIFS = os.path.join(ROOT, "art-sources", "gifs-research")

NAME_RX = re.compile(r"^[a-z][a-z0-9]*(-[a-z0-9]+)*$")
GIF_PREFIX = "gif-"
PNG_EXT = (".png",)
GIF_EXT = (".gif",)
ALLOWED_STICKER_EXT = (".png", ".webp", ".jpg", ".jpeg", ".gif", ".avif")


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def sha1(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def gif_stem(item):
    mood = item["mood"].strip().lower()
    if mood.startswith(GIF_PREFIX):
        mood = mood[len(GIF_PREFIX):]
    return GIF_PREFIX + mood, mood


def gif_look_expected(item):
    stem, mood = gif_stem(item)
    base = (item.get("kazusa_look") or "").strip() or ("animated GIF reaction: " + (item.get("description") or "").strip())
    return stem, f"{mood}, {base}"


def main():
    errors, warnings = [], []
    def err(msg): errors.append(msg)
    def warn(msg): warnings.append(msg)

    chars = load_json(os.path.join(ROOT, "data", "characters.json"))
    picks = load_json(PICKS)
    meta = load_json(os.path.join(CACHE, "metadata.json"))
    res_manifest = load_json(os.path.join(RESEARCH, "manifest.json"))
    gif_manifest = load_json(os.path.join(GIFS, "manifest.json"))
    manifest = load_json(MANIFEST)
    core_ids = [c["id"] for c in chars if c.get("group") == "core"]
    expected_ids = [c["id"] for c in chars]

    gifs_by_id = {}
    for it in gif_manifest.get("items", []):
        gifs_by_id.setdefault(it.get("id"), []).append(it)
    expected_gif_total = len(gif_manifest.get("items", []))

    if sorted(picks["characters"].keys()) != sorted(expected_ids):
        err(f"picks.json ids mismatch: missing {set(expected_ids)-set(picks['characters'])}, extra {set(picks['characters'])-set(expected_ids)}")
    if sorted(manifest.get("characters", {}).keys()) != sorted(expected_ids):
        err("manifest.json ids mismatch with data/characters.json")
    if sorted(gifs_by_id.keys()) != sorted(expected_ids):
        err(f"gifs-research manifest ids mismatch: {sorted(set(expected_ids) ^ set(gifs_by_id.keys()))}")
    if sorted(os.listdir(WORKSPACES)) != sorted(expected_ids):
        extra = set(os.listdir(WORKSPACES)) - set(expected_ids)
        if extra:
            warn(f"workspaces has extra dirs not in characters.json: {sorted(extra)}")

    stamp_use = {}
    gif_use = {}
    usage_counts = {"ingame": 0, "line": 0, "petit": 0, "charastand": 0,
                    "res_ingame": 0, "res_line": 0, "res_sigstick": 0}
    rows = []
    total_png = total_gif = 0
    total_gif_bytes = 0
    for c in chars:
        cid = c["id"]
        is_core = cid in core_ids
        wdir = os.path.join(WORKSPACES, cid)
        cm = meta["characters"].get(cid, {})
        pm = picks["characters"].get(cid, {})
        mm = manifest.get("characters", {}).get(cid, {})
        gif_items = gifs_by_id.get(cid, [])

        # ---------------- avatar
        av = os.path.join(wdir, "avatar.png")
        if not os.path.exists(av):
            err(f"{cid}: avatar.png missing")
        else:
            try:
                im = Image.open(av); im.load()
                if im.format != "PNG":
                    err(f"{cid}: avatar is {im.format}, expected PNG")
                if im.size != (512, 512):
                    err(f"{cid}: avatar size {im.size}, expected (512, 512)")
                if im.mode != "RGBA":
                    err(f"{cid}: avatar mode {im.mode}, expected RGBA")
                alpha = im.convert("RGBA").getchannel("A")
                lo, hi = alpha.getextrema()
                hist = alpha.histogram()
                cover = sum(hist[129:]) / (512 * 512)
                if lo != 0:
                    warn(f"{cid}: avatar has no transparent pixels (alpha min {lo})")
                if cover < 0.25:
                    err(f"{cid}: avatar looks almost empty (opaque coverage {cover:.1%})")
                if cover > 0.999:
                    warn(f"{cid}: avatar has no transparent background (coverage {cover:.1%})")
            except Exception as e:
                err(f"{cid}: avatar unreadable: {e}")

        # ---------------- sticker files on disk
        sdir = os.path.join(wdir, "stickers")
        pnames = [s["name"] for s in pm.get("stickers", [])]
        if len(pnames) != len(set(pnames)):
            err(f"{cid}: duplicate sticker names in picks.json")
        if not os.path.isdir(sdir):
            err(f"{cid}: stickers/ directory missing")
            continue
        files = sorted(f for f in os.listdir(sdir) if os.path.isfile(os.path.join(sdir, f)))
        pngs = sorted(f for f in files if f.lower().endswith(PNG_EXT))
        gifs = sorted(f for f in files if f.lower().endswith(GIF_EXT))
        others = [f for f in files if f not in pngs and f not in gifs and f != "stickers.json"]
        if others:
            err(f"{cid}: unexpected files in stickers/: {others}")
        expected_pngs = sorted(f"{n}.png" for n in pnames)
        if pngs != expected_pngs:
            err(f"{cid}: PNG files {pngs} != picks {expected_pngs}")
        expected_gif_plan = [gif_look_expected(it) for it in gif_items]
        expected_gifs = sorted(stem + ".gif" for stem, _ in expected_gif_plan)
        if gifs != expected_gifs:
            err(f"{cid}: GIF files {gifs} != gifs-research {expected_gifs}")
        if not gifs:
            err(f"{cid}: no GIF reactions")
        # PNG count limits: core 8 -> 4..6; others 3..5
        if is_core and not (4 <= len(pngs) <= 6):
            err(f"{cid}: core heroine must have 4-6 PNG stickers, found {len(pngs)}")
        if (not is_core) and not (3 <= len(pngs) <= 5):
            err(f"{cid}: non-core heroine must have 3-5 PNG stickers (usually 3-4), found {len(pngs)}")

        # ---------------- stickers.json
        sj_path = os.path.join(sdir, "stickers.json")
        sj = None
        if not os.path.exists(sj_path):
            err(f"{cid}: stickers.json missing")
        else:
            try:
                sj = load_json(sj_path)
            except Exception as e:
                err(f"{cid}: stickers.json invalid JSON: {e}")
        all_stems = sorted([n[:-4] for n in pngs] + [n[:-4] for n in gifs])
        if isinstance(sj, dict):
            allowed_top = {"stickers", "outfits"}
            extra_top = set(sj) - allowed_top
            if extra_top:
                err(f"{cid}: stickers.json unexpected top-level keys {sorted(extra_top)}")
            outfits = sj.get("outfits", {})
            if not isinstance(outfits, dict):
                err(f"{cid}: stickers.json 'outfits' must be an object")
                outfits = {}
            if "gif" in outfits or any(str(k).lower().startswith("gif") for k in outfits):
                err(f"{cid}: 'gif' prefix must NOT be declared in outfits (GIFs must stay always available)")
            st = sj.get("stickers")
            if not isinstance(st, dict):
                err(f"{cid}: stickers.json 'stickers' must be an object")
            else:
                if sorted(st.keys()) != all_stems:
                    err(f"{cid}: stickers.json keys {sorted(st.keys())} != files {all_stems}")
                for n in sorted(st.keys()):
                    entry = st[n]
                    if not isinstance(entry, dict) or not isinstance(entry.get("look"), str) or not entry["look"].strip():
                        err(f"{cid}/{n}: stickers.json look missing/empty")
                        continue
                    look = entry["look"].strip()
                    if not (10 <= len(look) <= 300):
                        warn(f"{cid}/{n}: look length {len(look)} (keep short and clear)")
                    if n.startswith(GIF_PREFIX):
                        mood = n[len(GIF_PREFIX):]
                    else:
                        mood = n
                        for o in sorted(outfits.keys(), key=len, reverse=True):
                            if n.startswith(o + "-"):
                                mood = n[len(o) + 1:]
                                break
                    low = look.lower()
                    ok_prefix = any(
                        low.startswith(cand) and (len(low) == len(cand) or not low[len(cand)].isalnum())
                        for cand in (mood, mood.replace("-", " "))
                    )
                    if not ok_prefix:
                        err(f"{cid}/{n}: look must start with the mood '{mood}', got '{look[:28]}...'")
                    extra_fields = set(entry) - {"look", "cut", "outfit"}
                    if extra_fields:
                        warn(f"{cid}/{n}: extra fields in stickers.json: {sorted(extra_fields)}")
                    # no other heroine's name in look (personal-only; check against data/characters.json names)
                    lowl = look.lower()
                    for other in chars:
                        if other["id"] == cid:
                            continue
                        for nm in (other.get("name_en", ""), other.get("name_ru", "")):
                            if len(nm) >= 5 and nm.lower() in lowl:
                                err(f"{cid}/{n}: look mentions another heroine ({nm})")
        for n in pnames + [stem for stem, _ in expected_gif_plan]:
            if not NAME_RX.match(n):
                err(f"{cid}: bad sticker name '{n}' (lowercase words joined by '-')")
            if re.search(r"-2$", n):
                err(f"{cid}: name '{n}' uses a '-2' suffix")
            if len(n) > 28:
                warn(f"{cid}: sticker name '{n}' is long")

        # ---------------- PNG checks
        for s in pm.get("stickers", []):
            n = s["name"]; p = os.path.join(sdir, f"{n}.png")
            try:
                im = Image.open(p); im.load()
                if im.format != "PNG":
                    err(f"{cid}/{n}: format {im.format}, expected PNG")
                if im.size != (256, 256):
                    err(f"{cid}/{n}: size {im.size}, expected (256, 256)")
                if im.mode != "RGBA":
                    err(f"{cid}/{n}: mode {im.mode}, expected RGBA")
                alpha = im.getchannel("A")
                lo, hi = alpha.getextrema()
                if lo != 0:
                    err(f"{cid}/{n}: no transparency (alpha min {lo})")
                if hi < 255:
                    err(f"{cid}/{n}: picture is fully translucent (alpha max {hi})")
                bbox = alpha.getbbox()
                if not bbox:
                    err(f"{cid}/{n}: empty image")
                else:
                    hist = alpha.histogram()
                    opaque = sum(hist[17:])
                    frac = opaque / (256 * 256)
                    if frac < 0.08:
                        err(f"{cid}/{n}: almost empty ({frac:.1%} pixels visible)")
                    if frac > 0.995:
                        warn(f"{cid}/{n}: background is not transparent (visible {frac:.1%})")
            except Exception as e:
                err(f"{cid}/{n}: unreadable: {e}")

        # ---------------- GIF checks + ownership
        for item in gif_items:
            stem, _ = gif_stem(item)
            look_expected = gif_look_expected(item)[1]
            p = os.path.join(sdir, stem + ".gif")
            if not p.lower().endswith(".gif") or not os.path.exists(p):
                continue
            if item.get("id") != cid:
                err(f"{cid}/{stem}: GIF belongs to {item.get('id')}, not {cid}")
            if not item.get("solo_ok") or item.get("characters_in_frame") != [cid]:
                err(f"{cid}/{stem}: GIF is not a solo GIF of {cid}: {item.get('characters_in_frame')}")
            if not item.get("style_ok"):
                err(f"{cid}/{stem}: GIF is not marked style_ok")
            rf = item.get("file", "")
            if not rf.startswith(cid + "/"):
                err(f"{cid}/{stem}: GIF source {rf} is not from her own gifs-research folder")
            src = os.path.join(GIFS, rf)
            if not os.path.exists(src):
                err(f"{cid}/{stem}: GIF source missing in gifs-research: {rf}")
            elif sha1(src) != sha1(p):
                err(f"{cid}/{stem}: GIF file differs from its gifs-research source")
            gif_use.setdefault(rf, []).append(cid)
            try:
                gim = Image.open(p)
                if gim.format != "GIF":
                    err(f"{cid}/{stem}: format {gim.format}, expected GIF")
                if gim.size != (256, 256):
                    err(f"{cid}/{stem}: size {gim.size}, expected (256, 256)")
                n_frames = getattr(gim, "n_frames", 1)
                if n_frames < 2 or not getattr(gim, "is_animated", False):
                    err(f"{cid}/{stem}: GIF is not animated ({n_frames} frames)")
                loop = gim.info.get("loop", None)
                if loop != 0:
                    err(f"{cid}/{stem}: GIF loop={loop!r}, expected 0 (infinite loop)")
                total_ms = 0
                for fi in range(min(n_frames, 400)):
                    gim.seek(fi)
                    total_ms += int(gim.info.get("duration", 0) or 0)
                if total_ms < 200:
                    err(f"{cid}/{stem}: GIF duration too short ({total_ms} ms)")
                if os.path.getsize(p) > 2_500_000:
                    err(f"{cid}/{stem}: GIF larger than 2.5 MB")
            except Exception as e:
                err(f"{cid}/{stem}: GIF unreadable: {e}")
            if isinstance(sj, dict) and isinstance(sj.get("stickers"), dict):
                ent = sj["stickers"].get(stem)
                if not ent or not isinstance(ent.get("look"), str):
                    err(f"{cid}/{stem}: missing look in stickers.json")
                elif ent["look"].strip() != look_expected:
                    err(f"{cid}/{stem}: look differs from gifs-research manifest template")
            total_gif_bytes += os.path.getsize(p) if os.path.exists(p) else 0

        # ---------------- ownership: picks must come from her own sources
        own_stamps = {s["file"] for s in cm.get("stamps", [])}
        own_stamp_kind = {s["file"]: s["kind"] for s in cm.get("stamps", [])}
        own_petit = set(cm.get("roles", {}).get("petit", []))
        own_stands = set(cm.get("roles", {}).get("charastand", []))
        for s in pm.get("stickers", []):
            if s["source"] == "stamp":
                if s["file"] not in own_stamps:
                    err(f"{cid}: stamp {s['file']} is not listed on her Gallery Stamps section")
                stamp_use.setdefault(s["file"], []).append(cid)
                kind = own_stamp_kind.get(s["file"], "")
                if "In-game" in kind:
                    usage_counts["ingame"] += 1
                elif "LINE" in kind:
                    usage_counts["line"] += 1
            elif s["source"] == "petit":
                if f"File:{s['file']}" not in own_petit:
                    err(f"{cid}: petit sprite {s['file']} is not hers")
                usage_counts["petit"] += 1
            elif s["source"] == "charastand":
                if f"File:{s['file']}" not in own_stands:
                    err(f"{cid}: chara stand {s['file']} is not hers")
                usage_counts["charastand"] += 1
            elif s["source"] == "research":
                rf = s["file"]
                if not rf.startswith(cid + "/"):
                    err(f"{cid}: research sticker {rf} is not from her folder")
                r_item = next((it for it in res_manifest.get("characters", {}).get(cid, {}).get("items", [])
                               if it.get("file") == rf), None)
                if not r_item:
                    err(f"{cid}: research sticker {rf} not found in stickers-research manifest")
                else:
                    if not r_item.get("style_ok"):
                        err(f"{cid}: research sticker {rf} is not marked style_ok")
                    origin = (r_item.get("origin") or "")
                    if "SigStick" in origin:
                        usage_counts["res_sigstick"] += 1
                    elif r_item.get("kind") == "line":
                        usage_counts["res_line"] += 1
                    elif r_item.get("kind") == "in-game":
                        usage_counts["res_ingame"] += 1
                if not os.path.exists(os.path.join(RESEARCH, rf)):
                    err(f"{cid}: research sticker file missing: {rf}")
            else:
                err(f"{cid}: unknown source {s['source']}")

        # ---------------- manifest cross-check
        if mm:
            if mm.get("avatar", {}).get("output") != f"world/shiokaze/workspaces/{cid}/avatar.png":
                err(f"{cid}: manifest avatar output mismatch")
            if not mm.get("avatar", {}).get("source_url"):
                err(f"{cid}: manifest avatar source_url missing")
            man_st = {s["name"]: s for s in mm.get("stickers", [])}
            if sorted(man_st.keys()) != sorted(pnames):
                err(f"{cid}: manifest PNG stickers mismatch picks")
            for s in pm.get("stickers", []):
                ms = man_st.get(s["name"])
                if not ms: continue
                if ms.get("look") != s["look"].strip():
                    err(f"{cid}/{s['name']}: manifest look differs from picks")
                if not ms.get("source_url") or not ms.get("source_title"):
                    err(f"{cid}/{s['name']}: manifest missing source url/title")
                if not ms.get("cached") or not os.path.exists(os.path.join(ROOT, ms["cached"])):
                    err(f"{cid}/{s['name']}: manifest cached source missing")
            man_gif = {g["name"]: g for g in mm.get("gifs", [])}
            exp_gif_names = [stem for stem, _ in expected_gif_plan]
            if sorted(man_gif.keys()) != sorted(exp_gif_names):
                err(f"{cid}: manifest GIF names mismatch gifs-research")
            for stem, look_exp in expected_gif_plan:
                mg = man_gif.get(stem)
                if not mg: continue
                if mg.get("look") != look_exp:
                    err(f"{cid}/{stem}: manifest GIF look mismatch")
                if not mg.get("source_page") or not mg.get("tenor_id") or not mg.get("cached"):
                    err(f"{cid}/{stem}: manifest GIF missing source metadata")
                elif not os.path.exists(os.path.join(ROOT, mg["cached"])):
                    err(f"{cid}/{stem}: manifest GIF cached source missing")
                if mg.get("output") != f"world/shiokaze/workspaces/{cid}/stickers/{stem}.gif":
                    err(f"{cid}/{stem}: manifest GIF output mismatch")
            for role in ("main", "race", "stage", "proto"):
                arr = mm.get("official_art", {}).get(role, [])
                if len(arr) != 1:
                    err(f"{cid}: manifest official_art.{role} has {len(arr)} entries")
                elif not arr[0].get("url") or not os.path.exists(os.path.join(ROOT, arr[0].get("cached", ""))):
                    err(f"{cid}: manifest official_art.{role} missing url/cached file")
        else:
            err(f"{cid}: missing in manifest")

        total_png += len(pngs)
        total_gif += len(gifs)
        rows.append((cid, "core" if is_core else "exp", len(pngs), len(gifs), ", ".join(pnames),
                     ", ".join(stem for stem, _ in expected_gif_plan)))

    for f, users in stamp_use.items():
        if len(users) > 1:
            err(f"stamp {f} reused by several heroines (group/shared sticker?): {users}")
    for f, users in gif_use.items():
        if len(users) > 1:
            err(f"GIF {f} reused by several heroines (personal-only rule): {users}")

    # ---------------- global totals
    if total_gif != expected_gif_total:
        err(f"GIF total {total_gif} != gifs-research manifest {expected_gif_total}")
    mt = manifest.get("totals", {})
    if mt.get("stickers_png") != total_png:
        err(f"manifest totals.stickers_png {mt.get('stickers_png')} != {total_png}")
    if mt.get("gifs") != total_gif:
        err(f"manifest totals.gifs {mt.get('gifs')} != {total_gif}")
    if mt.get("sticker_files_total") != total_png + total_gif:
        err(f"manifest totals.sticker_files_total {mt.get('sticker_files_total')} != {total_png + total_gif}")
    if gif_manifest.get("totals", {}).get("total_bytes") and abs(gif_manifest["totals"]["total_bytes"] - total_gif_bytes) > 2:
        warn(f"GIF bytes on disk {total_gif_bytes} differ from gifs-research total_bytes {gif_manifest['totals']['total_bytes']}")

    print(f"{'id':18} {'group':4} {'png':>3} {'gif':>3}  PNG stickers | gif-* reactions")
    for cid, grp, npng, ngif, names, gnames in rows:
        print(f"{cid:18} {grp:4} {npng:>3} {ngif:>3}  {names} | {gnames}")
    print(f"\ncharacters: {len(chars)}  avatars: {sum(1 for r in rows if r[2] >= 0)}  PNG stickers: {total_png}  GIF reactions: {total_gif}  total sticker files: {total_png + total_gif}")
    print(f"GIF size on disk: {total_gif_bytes / (1024 * 1024):.2f} MB")
    print(f"unique wiki stamp files used: {len(stamp_use)}  (usage: wiki in-game {usage_counts['ingame']}, wiki LINE {usage_counts['line']}, "
          f"research LINE 2x {usage_counts['res_line']}, research in-game {usage_counts['res_ingame']}, SigStick {usage_counts['res_sigstick']}, "
          f"petit {usage_counts['petit']}, chara stand {usage_counts['charastand']}; PNG total {total_png})")
    if warnings:
        print("\nwarnings:")
        for w in warnings:
            print("  -", w)
    if errors:
        print("\nERRORS:")
        for e in errors:
            print("  -", e)
        sys.exit(1)
    print("\nOK: all checks passed.")


if __name__ == "__main__":
    main()
