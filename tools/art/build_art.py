#!/usr/bin/env python3
"""Build Shiokaze avatars + stickers from the cached umamusu.wiki originals.

Reads   tools/art/picks.json            (hand-made choices: mood name, source file, look)
        art-sources/cache/umamusu-wiki/ (downloaded originals + metadata.json)
Writes  world/shiokaze/workspaces/<id>/avatar.png              512x512 RGBA PNG
        world/shiokaze/workspaces/<id>/stickers/<mood>.png     256x256 RGBA PNG
        world/shiokaze/workspaces/<id>/stickers/stickers.json  { stickers: { name: { look } } }
        art-sources/manifest.json                              full provenance
        art-sources/contact-sheets/final_<id>.jpg              review sheet per character

Usage (from anywhere):
    python tools/art/build_art.py
    python tools/art/build_art.py --only special_week --no-sheets
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
from datetime import datetime, timezone

try:
    from PIL import Image, ImageDraw
except ImportError:  # pragma: no cover
    sys.exit("Pillow is required: py -m pip install -r tools/art/requirements.txt")

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE = os.path.join(ROOT, "art-sources", "cache", "umamusu-wiki")
WORKSPACES = os.path.join(ROOT, "world", "shiokaze", "workspaces")
SHEETS = os.path.join(ROOT, "art-sources", "contact-sheets")
MANIFEST = os.path.join(ROOT, "art-sources", "manifest.json")
PICKS = os.path.join(ROOT, "tools", "art", "picks.json")
RESEARCH = os.path.join(ROOT, "art-sources", "stickers-research")
GIFS = os.path.join(ROOT, "art-sources", "gifs-research")
GIF_PREFIX = "gif-"
LICENSE_GIF = ("GIF reactions assembled by agent #6 from Tenor user uploads (frames from anime / Cinderella Gray / "
               "fan 3D renders; original characters © Cygames, Inc. / Umamusume: Pretty Derby). See docs/GIFS-RESEARCH.md.")

AVATAR_SIZE = 512
STICKER_SIZE = 256
STALE_EXT = (".png", ".webp", ".jpg", ".jpeg", ".gif", ".avif")
LICENSE_ART = ("Character artwork, stamps and game sprites: © Cygames, Inc. / Umamusume: Pretty Derby. "
               "Fetched from umamusu.wiki; wiki text is CC BY-SA 4.0.")
SOURCE_NAME = "umamusu.wiki (MediaWiki API, character pages and <Name>/Gallery Stamps & Game Assets)"


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def rel(p):
    return os.path.relpath(p, ROOT).replace("\\", "/")


def checker(size, step=16):
    bg = Image.new("RGBA", (size, size), (190, 190, 190, 255))
    d = ImageDraw.Draw(bg)
    for y in range(0, size, step):
        for x in range(0, size, step):
            if (x // step + y // step) % 2 == 0:
                d.rectangle([x, y, x + step - 1, y + step - 1], fill=(225, 225, 225, 255))
    return bg


def fit_transparent(im: Image.Image, size: int, pad: int) -> Image.Image:
    """Trim fully transparent borders, scale with aspect kept, centre on a transparent square."""
    im = im.convert("RGBA")
    alpha = im.getchannel("A")
    bbox = alpha.getbbox()
    if bbox:
        im = im.crop(bbox)
    box = size - 2 * pad
    scale = min(box / im.width, box / im.height)
    nw, nh = max(1, round(im.width * scale)), max(1, round(im.height * scale))
    if (nw, nh) != im.size:
        im = im.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((size - nw) // 2, (size - nh) // 2))
    return canvas


def rounded_card(im: Image.Image, size: int, pad: int = 4, radius: int = 22) -> Image.Image:
    """Opaque white-background SigStick picture -> rounded sticker card on a transparent square."""
    im = im.convert("RGBA")
    box = size - 2 * pad
    scale = min(box / im.width, box / im.height)
    nw, nh = max(1, round(im.width * scale)), max(1, round(im.height * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    mask = Image.new("L", (nw, nh), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, nw - 1, nh - 1], radius=radius, fill=255)
    # keep original RGB, replace alpha with the rounded-rectangle mask
    card = Image.new("RGBA", (nw, nh), (0, 0, 0, 0))
    card.paste(im.convert("RGB"), (0, 0))
    card.putalpha(mask)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(card, ((size - nw) // 2, (size - nh) // 2))
    return canvas


def research_item(res_manifest: dict, cid: str, file: str) -> dict:
    for it in res_manifest.get("characters", {}).get(cid, {}).get("items", []):
        if it.get("file") == file:
            return it
    raise KeyError(f"{cid}: {file} not found in art-sources/stickers-research/manifest.json")


def resolve_source(cid: str, pick: dict, cm: dict, meta: dict) -> dict:
    """Return path, title, info, kind and page for one sticker pick."""
    src = pick["source"]
    fname = pick["file"]
    extra = {}
    if src == "stamp":
        title = fname if fname.startswith("File:") else "File:" + fname
        path = os.path.join(CACHE, "stamps", title[len("File:"):])
        info = cm["info"].get(title) or meta.get("stamps_info", {}).get(title)
        wiki_kind = next((s["kind"] for s in cm["stamps"] if s["file"] == title[len("File:"):]), "stamp")
        kind = "in-game stamp (EN)" if "EN" in wiki_kind else ("in-game stamp (JP)" if "In-game" in wiki_kind else "LINE stamp")
        page = cm["gallery"]
    elif src == "research":
        # file is relative to art-sources/stickers-research/, e.g. "silence_suzuka/line_smile.png"
        it = research_item(meta["_research"], cid, fname)
        path = os.path.join(RESEARCH, fname)
        title = "art-sources/stickers-research/" + fname
        info = {"url": it.get("source_url"), "descriptionurl": it.get("page_url")}
        origin = it.get("origin", "")
        if "SigStick" in origin or "sigstick" in origin.lower():
            kind = "in-game stamp via SigStick re-upload"
        elif it.get("kind") == "in-game":
            kind = "in-game stamp (JP)" if it.get("lang") == "jp" else "in-game stamp (EN)"
        elif it.get("kind") == "line":
            kind = "LINE stamp (2x official LINE CDN)"
        else:
            kind = origin or "research candidate"
        page = it.get("page_url") or cm["gallery"]
        extra = {"origin": origin, "text": it.get("text", ""), "research_file": fname, "lang": it.get("lang")}
    elif src in ("petit", "charastand"):
        title = fname if fname.startswith("File:") else "File:" + fname
        path = os.path.join(ROOT, cm["cached"].get(title, ""))
        info = cm["info"].get(title)
        kind = "game chibi sprite (petit chr)" if src == "petit" else "game bust sprite (chara stand)"
        page = cm["gallery"]
    else:
        raise ValueError(f"{cid}: unknown sticker source {src!r}")
    if not os.path.exists(path):
        raise FileNotFoundError(f"{cid}: cached source missing: {path} (run fetch_art.py)")
    return {"path": path, "title": title, "info": info or {}, "kind": kind, "source": src, "page": page, "extra": extra}


def build_avatar(cid: str, picks: dict, cm: dict, out_dir: str):
    role = picks.get("avatar", {}).get("role", "icon")
    titles = cm["roles"].get(role) or []
    if not titles:
        raise RuntimeError(f"{cid}: no cached {role} artwork")
    title = titles[0]
    src = os.path.join(ROOT, cm["cached"][title])
    im = Image.open(src).convert("RGBA")
    if im.width != im.height:
        side = min(im.width, im.height)
        left = (im.width - side) // 2
        top = (im.height - side) // 2
        im = im.crop((left, top, left + side, top + side))
    if im.size != (AVATAR_SIZE, AVATAR_SIZE):
        im = im.resize((AVATAR_SIZE, AVATAR_SIZE), Image.LANCZOS)
    dest = os.path.join(out_dir, "avatar.png")
    im.save(dest, "PNG", optimize=True)
    info = cm["info"].get(title, {})
    return {
        "output": rel(dest),
        "size": [AVATAR_SIZE, AVATAR_SIZE],
        "source_title": title,
        "source_url": info.get("url"),
        "description_url": info.get("descriptionurl"),
        "source_page": cm["gallery"],
        "cached": cm["cached"][title],
        "original_size": [info.get("width"), info.get("height")],
        "license": LICENSE_ART,
    }


def gif_name_look(item: dict) -> tuple[str, str]:
    """gif-<mood> file stem and a look that starts with the mood."""
    mood = item["mood"].strip().lower()
    if mood.startswith(GIF_PREFIX):
        mood = mood[len(GIF_PREFIX):]
    base_kazusa = (item.get("kazusa_look") or "").strip()
    desc = (item.get("description") or "").strip()
    tail = base_kazusa or ("animated GIF reaction: " + desc)
    look = f"{mood}, {tail}"
    return GIF_PREFIX + mood, look


def build_gifs(cid: str, gif_items: list[dict], sdir: str) -> list[dict]:
    """Copy this heroine's own GIFs into stickers/gif-<mood>.gif and return manifest records."""
    recs = []
    for item in gif_items:
        if item.get("id") != cid:
            raise ValueError(f"GIF {item.get('file')} belongs to {item.get('id')}, not {cid}")
        if not item.get("solo_ok") or item.get("characters_in_frame") != [cid]:
            raise ValueError(f"GIF {item.get('file')} is not a solo GIF of {cid}")
        src = os.path.join(GIFS, item["file"])
        if not os.path.exists(src):
            raise FileNotFoundError(f"GIF source missing: {src}")
        stem, look = gif_name_look(item)
        dest = os.path.join(sdir, stem + ".gif")
        shutil.copyfile(src, dest)
        recs.append({
            "name": stem,
            "file": stem + ".gif",
            "mood": item["mood"],
            "look": look,
            "description": item.get("description"),
            "kazusa_look": item.get("kazusa_look"),
            "origin": item.get("origin", "tenor"),
            "tenor_id": item.get("tenor_id"),
            "source_page": item.get("source_page"),
            "direct_url": item.get("direct_url"),
            "direct_gif_url": item.get("direct_gif_url"),
            "duration_s": item.get("duration_s"),
            "fps": item.get("fps"),
            "frames": item.get("frames"),
            "dims": item.get("dims"),
            "loop": item.get("loop"),
            "size_bytes": item.get("size_bytes"),
            "cached": rel(src),
            "output": rel(dest),
            "solo_ok": item.get("solo_ok"),
            "style_ok": item.get("style_ok"),
            "license": LICENSE_GIF,
        })
    return recs


def build_stickers(cid: str, picks: dict, cm: dict, meta: dict, out_dir: str, gif_items: list[dict]):
    sdir = os.path.join(out_dir, "stickers")
    os.makedirs(sdir, exist_ok=True)
    wanted = picks["stickers"]

    gif_plan = []
    for item in gif_items:
        stem, _ = gif_name_look(item)
        gif_plan.append((stem, item))
    gif_names = {stem for stem, _ in gif_plan}

    # remove stale sticker files from earlier runs (only inside this character's stickers/)
    wanted_files = {f"{s['name']}.png" for s in wanted} | {n + ".gif" for n in gif_names} | {"stickers.json"}
    for f in os.listdir(sdir):
        p = os.path.join(sdir, f)
        if os.path.isfile(p) and f not in wanted_files and f.lower().endswith(STALE_EXT):
            os.remove(p)

    records = []
    sj = {"stickers": {}}
    for s in wanted:
        name, look = s["name"], s["look"].strip()
        r = resolve_source(cid, s, cm, meta)
        im = Image.open(r["path"]).convert("RGBA")
        orig_size = list(im.size)
        alpha_min = im.getchannel("A").getextrema()[0]
        transparent = alpha_min < 255
        if r["source"] == "research" and not transparent:
            # white-background SigStick card -> rounded card on a transparent 256x256 square
            out_im = rounded_card(im, STICKER_SIZE, pad=4, radius=22)
        elif r["source"] in ("stamp", "research") and im.size == (STICKER_SIZE, STICKER_SIZE) and transparent:
            # in-game stamps are already designed as a 256x256 square sticker: keep pixels untouched
            out_im = im
        elif r["source"] in ("stamp", "research"):
            out_im = fit_transparent(im, STICKER_SIZE, pad=4)
        else:
            out_im = fit_transparent(im, STICKER_SIZE, pad=6)
        dest = os.path.join(sdir, f"{name}.png")
        out_im.save(dest, "PNG", optimize=True)
        sj["stickers"][name] = {"look": look}
        rec = {
            "name": name,
            "look": look,
            "kind": r["kind"],
            "source": r["source"],
            "source_title": r["title"],
            "source_url": r["info"].get("url"),
            "description_url": r["info"].get("descriptionurl"),
            "source_page": r["page"],
            "cached": rel(r["path"]),
            "original_size": orig_size,
            "output": rel(dest),
            "size": [STICKER_SIZE, STICKER_SIZE],
            "license": LICENSE_ART,
        }
        if r["source"] == "research":
            rec["origin"] = r["extra"].get("origin")
            rec["text"] = r["extra"].get("text") or None
            rec["lang"] = r["extra"].get("lang")
            rec["research_file"] = r["extra"].get("research_file")
        if r["source"] == "research" and not transparent:
            rec["treatment"] = "opaque white background kept as a rounded sticker card on transparent 256x256"
        records.append(rec)

    # GIF reactions: copy only her own files as gif-<mood>.gif and add looks to the same stickers.json
    gif_records = build_gifs(cid, gif_items, sdir)
    for rec in gif_records:
        if rec["name"] in sj["stickers"]:
            raise ValueError(f"{cid}: GIF name {rec['name']} collides with a PNG sticker")
        sj["stickers"][rec["name"]] = {"look": rec["look"]}

    with open(os.path.join(sdir, "stickers.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(sj, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return records, gif_records


def make_sheet(cid: str, out_dir: str, sticker_names: list[str], gif_files: list[str]):
    tiles = [("avatar.png", 512)]
    tiles += [(os.path.join("stickers", f"{n}.png"), 256) for n in sticker_names]
    tiles += [(os.path.join("stickers", g), 256) for g in gif_files]
    cell, top, cols = 292, 26, 5
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * (cell + top)), (25, 25, 25))
    d = ImageDraw.Draw(sheet)
    for i, (relf, _) in enumerate(tiles):
        p = os.path.join(out_dir, relf)
        im = Image.open(p).convert("RGBA")
        scale = min(256 / im.width, 256 / im.height)
        im2 = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
        tile = checker(256)
        tile.alpha_composite(im2, ((256 - im2.width) // 2, (256 - im2.height) // 2))
        x, y = (i % cols) * cell, (i // cols) * (cell + top)
        sheet.paste(tile.convert("RGB"), (x + 18, y + top + 14))
        d.text((x + 6, y + 6), f"{cid}: {os.path.basename(relf)}", fill=(255, 255, 0))
    outp = os.path.join(SHEETS, f"final_{cid}.jpg")
    sheet.save(outp, quality=88)
    return outp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", action="append", help="character id (repeatable)")
    ap.add_argument("--no-sheets", action="store_true")
    args = ap.parse_args()

    chars = load_json(os.path.join(ROOT, "data", "characters.json"))
    picks = load_json(PICKS)
    meta = load_json(os.path.join(CACHE, "metadata.json"))
    res_manifest = load_json(os.path.join(RESEARCH, "manifest.json"))
    meta["_research"] = res_manifest
    gif_manifest = load_json(os.path.join(GIFS, "manifest.json"))
    gifs_by_id = {}
    for it in gif_manifest.get("items", []):
        gifs_by_id.setdefault(it["id"], []).append(it)
    os.makedirs(SHEETS, exist_ok=True)

    # optional legacy stamps info (from the recon phase) is not required: metadata has stamps info
    stamps_info_path = os.path.join(CACHE, "stamps-info.json")
    if os.path.exists(stamps_info_path):
        si = load_json(stamps_info_path)
        meta["stamps_info"] = {"File:" + k: v for k, v in si.items()}

    sel = [c for c in chars if (not args.only or c["id"] in args.only)]
    unknown = [c for c in chars if c["id"] not in picks["characters"]]
    if unknown:
        sys.exit("picks.json misses: " + ", ".join(c["id"] for c in unknown))

    manifest_path = MANIFEST
    manifest = {"schema": 1}
    if os.path.exists(manifest_path) and args.only:
        manifest = load_json(manifest_path)
    manifest.update({
        "project": "Shiokaze (Kazusa world)",
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": SOURCE_NAME,
        "api": "https://umamusu.wiki/w/api.php",
        "extra_sources": {
            "stickers-research": "art-sources/stickers-research (agent #5): 2x official LINE CDN chibi stickers and SigStick reserve; see docs/STICKERS-RESEARCH.md",
            "line_cdn": "https://stickershop.line-scdn.net/stickershop/v1/sticker/<id>/iphone/sticker@2x.png",
            "sigstick": "https://www.sigstick.com/ packs (re-uploads of official in-game stamp art), files via cdn2.cdnstep.com",
            "gifs-research": "art-sources/gifs-research (agent #6): 73 personal animated GIF reactions from Tenor, see docs/GIFS-RESEARCH.md; in Kazusa they are workspaces/<id>/stickers/gif-<mood>.gif",
        },
        "gifs": {
            "source": "art-sources/gifs-research/manifest.json",
            "origin": "Tenor user uploads (re-encoded to 256x256 animated GIF, loop=0) by agent #6",
            "naming": "workspaces/<id>/stickers/gif-<mood>.gif; gif- prefix is NOT declared in outfits, so GIFs are always available",
            "look": "<mood>, <kazusa_look from gifs-research manifest>",
            "personal_only": True,
            "total": len(gif_manifest.get("items", [])),
            "total_bytes": sum(int(it.get("size_bytes") or 0) for it in gif_manifest.get("items", [])),
        },
        "licenses": {
            "artwork": LICENSE_ART,
            "gifs": LICENSE_GIF,
            "wiki_text": "CC BY-SA 4.0 (umamusu.wiki)",
            "note": "Personal, non-commercial fan project. No Fandom/pirate/random web images used.",
        },
        "selection_rules": {
            "principle": "Clean cute chibi, one big readable emotion, short universal caption, single character, her own image only; no group/pair scenes, no anime screenshots, no cringe.",
            "priority": ["In-game stamp (EN)", "In-game stamp (JP) if clean/short/no giant text", "LINE stamp only when clean modern chibi with short caption (2x LINE CDN preferred)", "Game Asset petit chr chibi sprite (no text)", "SigStick reserve only when as clean as the rest"],
            "rejected": ["giant Japanese lettering filling the card", "old-style LINE stickers", "group/pair scenes", "screenshots/anime frames (non-chibi LINE)", "memes/cringe/creepy/manic/lewd poses", "anything not showing the heroine alone"],
            "counts": {"core_eight": "4-6", "others": "3-5 (usually 3-4)"},
        },
        "avatar_spec": {"file": "world/shiokaze/workspaces/<id>/avatar.png", "size": [AVATAR_SIZE, AVATAR_SIZE], "source": "official (Icon).png square close-up, resized, aspect kept"},
        "sticker_spec": {"files": "world/shiokaze/workspaces/<id>/stickers/<mood>.png (PNG stickers) and gif-<mood>.gif (animated GIF reactions)", "meta": "stickers/stickers.json", "size": [STICKER_SIZE, STICKER_SIZE], "format": "PNG RGBA, transparent background; animated GIF 256x256 loop=0", "other": "stickers.json describes each look; no outfit prefixes are used (not even gif-)"},
    })
    manifest.setdefault("characters", {})

    total_av = total_st = total_gif = 0
    for c in sel:
        cid = c["id"]
        pm = picks["characters"][cid]
        cm = meta["characters"][cid]
        out_dir = os.path.join(WORKSPACES, cid)
        os.makedirs(out_dir, exist_ok=True)

        avatar = build_avatar(cid, picks, cm, out_dir)
        sticker_records, gif_records = build_stickers(cid, pm, cm, meta, out_dir, gifs_by_id.get(cid, []))
        if not args.no_sheets:
            make_sheet(cid, out_dir, [s["name"] for s in sticker_records], [g["file"] for g in gif_records])

        def art_entry(role):
            res = []
            for t in cm["roles"].get(role, []):
                info = cm["info"].get(t, {})
                res.append({
                    "title": t, "url": info.get("url"), "description_url": info.get("descriptionurl"),
                    "width": info.get("width"), "height": info.get("height"),
                    "cached": cm["cached"].get(t), "license": LICENSE_ART,
                })
            return res

        manifest["characters"][cid] = {
            "id": cid,
            "name_en": c["name_en"],
            "name_ru": c.get("name_ru"),
            "group": c.get("group"),
            "wiki_page": cm["page"],
            "wiki_gallery": cm["gallery"],
            "avatar": avatar,
            "stickers": sticker_records,
            "gifs": gif_records,
            "official_art": {
                "main": art_entry("art_main"),
                "race": art_entry("art_race"),
                "stage": art_entry("art_stage"),
                "proto": art_entry("art_proto"),
                "icon": art_entry("icon"),
                "alt_full": art_entry("alt"),
                "charastand_cached": len(cm["roles"].get("charastand", [])),
                "petit_cached": len(cm["roles"].get("petit", [])),
            },
            "stamps_listed_on_wiki": len(cm.get("stamps", [])),
        }
        total_av += 1
        total_st += len(sticker_records)
        total_gif += len(gif_records)
        print(f"{cid}: avatar=1 png={len(sticker_records)} gif={len(gif_records)} "
              f"[{', '.join(s['name'] for s in sticker_records)}] + gif [{', '.join(g['name'] for g in gif_records)}]")

    png_total = sum(len(v.get("stickers", [])) for v in manifest["characters"].values())
    gif_total = sum(len(v.get("gifs", [])) for v in manifest["characters"].values())
    manifest["totals"] = {
        "characters": len(manifest["characters"]),
        "avatars": sum(1 for v in manifest["characters"].values() if v.get("avatar")),
        "stickers_png": png_total,
        "gifs": gif_total,
        "sticker_files_total": png_total + gif_total,
        "stickers": png_total,
    }
    with open(manifest_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"built avatars={total_av} png={total_st} gif={total_gif}; manifest: {manifest_path}")


if __name__ == "__main__":
    main()
