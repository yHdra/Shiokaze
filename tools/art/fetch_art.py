#!/usr/bin/env python3
"""Fetch official Umamusume: Pretty Derby artwork metadata and originals from umamusu.wiki.

Sources (all on https://umamusu.wiki, never Fandom):
  * character page ......... Main / Race / Stage / Proto full-body official arts
  * <Name>/Gallery ......... Stamps section (in-game stamps JP/EN, LINE stamps)
                             Game Assets -> "Game Asset chara stand *" bust sprites
                             (Icon), (Thumbnail), Alt Full official arts
  * MediaWiki API .......... action=query (images, imageinfo), action=parse (Gallery HTML)

Everything downloaded is cached under art-sources/cache/umamusu-wiki/ and reused on
the next run.  One request at a time, 0.3 s pause, generic User-Agent, retries with
backoff on 429/5xx/network errors.

Usage (from anywhere):
    python tools/art/fetch_art.py                # fetch missing, reuse cache
    python tools/art/fetch_art.py --refresh      # re-query wiki metadata
    python tools/art/fetch_art.py --only oguri_cap
"""
from __future__ import annotations

import argparse
import html as htmllib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE = os.path.join(ROOT, "art-sources", "cache", "umamusu-wiki")
UA = "ShiokazeArtBot/1.0 (personal fan-project asset import; python-urllib)"
API = "https://umamusu.wiki/w/api.php"
PAUSE = 0.3

ROLE_PATTERNS = {
    "art_main": re.compile(r"\(Main\)\.(png|jpg|jpeg|webp)$", re.I),
    "art_race": re.compile(r"\(Race\)\.(png|jpg|jpeg|webp)$", re.I),
    "art_stage": re.compile(r"\(Stage\)\.(png|jpg|jpeg|webp)$", re.I),
    "art_proto": re.compile(r"\(Proto\)\.(png|jpg|jpeg|webp)$", re.I),
    "icon": re.compile(r"\(Icon\)\.(png|jpg|jpeg|webp)$", re.I),
    "thumbnail": re.compile(r"\(Thumbnail\)\.(png|jpg|jpeg|webp)$", re.I),
    "alt": re.compile(r"Alt( \d+)? Full\.(png|jpg|jpeg|webp)$", re.I),
    "charastand": re.compile(r"^File:Game Asset chara stand ", re.I),
    "petit": re.compile(r"^File:Game Asset petit chr ", re.I),
}


def log(*a):
    print(*a, flush=True)


def load_chars():
    with open(os.path.join(ROOT, "data", "characters.json"), encoding="utf-8") as f:
        return json.load(f)


def safe_name(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._+-]+", "_", name).strip("_")


def http_get(url: str, timeout: int = 60, binary: bool = False, retries: int = 6):
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                data = r.read()
            return data if binary else data.decode("utf-8")
        except urllib.error.HTTPError as e:
            last = e
            if e.code not in (429, 500, 502, 503, 504):
                raise
            wait = min(30, (2 ** attempt) + 1)
            log(f"  HTTP {e.code}; retry in {wait}s: {url[:100]}")
        except Exception as e:  # timeouts, resets
            last = e
            wait = min(30, (2 ** attempt) + 1)
            log(f"  {type(e).__name__}; retry in {wait}s: {url[:100]}")
        time.sleep(wait)
    raise RuntimeError(f"GET failed after {retries} tries: {url}") from last


def api_get(params: dict):
    params = {"format": "json", **params}
    return json.loads(http_get(API + "?" + urllib.parse.urlencode(params)))


def imageinfo(titles: list[str]) -> dict:
    """Return {title: {url, width, height, mime, bytes, descriptionurl}} for File: titles."""
    out = {}
    for i in range(0, len(titles), 40):
        batch = titles[i:i + 40]
        j = api_get({
            "action": "query",
            "titles": "|".join(batch),
            "prop": "imageinfo",
            "iiprop": "url|size|mime",
        })
        for p in j.get("query", {}).get("pages", {}).values():
            if "imageinfo" in p:
                ii = p["imageinfo"][0]
                out[p["title"]] = {
                    "url": ii["url"],
                    "width": ii["width"],
                    "height": ii["height"],
                    "mime": ii["mime"],
                    "bytes": ii["size"],
                    "descriptionurl": ii.get("descriptionurl"),
                }
            else:
                log("  missing on wiki:", p.get("title"))
        time.sleep(PAUSE)
    return out


def parse_stamps_from_gallery(html: str) -> list[dict]:
    """Stamps are the last gallery section of <Name>/Gallery (id="Stamps")."""
    idx = html.find('id="Stamps"')
    if idx < 0:
        return []
    seg = html[idx:]
    m = re.search(r'<div class="mw-heading mw-heading2"', seg[60:])
    if m:
        seg = seg[:60 + m.start()]
    items = []
    seen = set()
    for mm in re.finditer(
        r'<a href="https://umamusu\.wiki/File:([^"]+)" class="mw-file-description" title="([^"]+)"',
        seg,
    ):
        fname = urllib.parse.unquote(mm.group(1)).replace("_", " ")
        title = htmllib.unescape(mm.group(2)).strip()
        if fname in seen:
            continue
        seen.add(fname)
        items.append({"kind": title, "file": fname})
    return items


def fetch_character(c: dict, refresh: bool, get_stands: bool, get_stamps: bool):
    cid, name = c["id"], c["name_en"]
    page = name.replace(" ", "_")
    gallery = page + "/Gallery"

    gal_html_path = os.path.join(CACHE, "gallery-html", cid + ".html")
    os.makedirs(os.path.dirname(gal_html_path), exist_ok=True)

    # --- gallery HTML: parse stamps from the rendered Stamps section
    if refresh or not os.path.exists(gal_html_path):
        j = api_get({"action": "parse", "page": gallery, "prop": "text", "redirects": 1})
        html = j.get("parse", {}).get("text", {}).get("*", "")
        if not html:
            raise RuntimeError(f"no gallery HTML for {gallery}: {j.get('error')}")
        with open(gal_html_path, "w", encoding="utf-8") as f:
            f.write(html)
        time.sleep(PAUSE)
    with open(gal_html_path, encoding="utf-8") as f:
        html = f.read()
    stamps = parse_stamps_from_gallery(html)

    # --- page images (Main / Race / Stage / Proto)
    j = api_get({"action": "query", "titles": page, "prop": "images", "imlimit": "max", "redirects": 1})
    p = list(j["query"]["pages"].values())[0]
    page_images = [i["title"] for i in p.get("images", [])]

    # --- all gallery files, filtered to the roles we care about
    j = api_get({"action": "query", "titles": gallery, "prop": "images", "imlimit": "max", "redirects": 1})
    gp = list(j["query"]["pages"].values())[0]
    gallery_images = [i["title"] for i in gp.get("images", [])]
    time.sleep(PAUSE)
    # The API list is incomplete for galleries rendered from templates: also read every
    # File: link from the rendered gallery HTML (this is where petit chr / newer sprites live).
    html_files = sorted({
        "File:" + urllib.parse.unquote(m).replace("_", " ")
        for m in re.findall(r'https://umamusu\.wiki/File:([^"#?]+)', html)
    })
    for t in html_files:
        if t not in gallery_images:
            gallery_images.append(t)

    roles = {k: [] for k in ROLE_PATTERNS}
    for t in page_images:
        for role, rx in ROLE_PATTERNS.items():
            if rx.search(t):
                roles[role].append(t)
    for t in gallery_images:
        for role, rx in ROLE_PATTERNS.items():
            if rx.search(t) and t not in roles[role]:
                roles[role].append(t)
    # (Icon) / (Thumbnail) are not always listed in the gallery page images; query directly.
    direct = [f"File:{name} (Icon).png", f"File:{name} (Thumbnail).png"]
    jd = api_get({"action": "query", "titles": "|".join(direct),
                  "prop": "imageinfo", "iiprop": "url|size|mime"})
    for p in jd.get("query", {}).get("pages", {}).values():
        t = p.get("title", "")
        if "imageinfo" in p:
            for role, rx in ROLE_PATTERNS.items():
                if rx.search(t) and t not in roles[role]:
                    roles[role].append(t)
    time.sleep(PAUSE)

    meta = {
        "id": cid,
        "name_en": name,
        "name_ru": c.get("name_ru"),
        "page": f"https://umamusu.wiki/wiki/{page}",
        "gallery": f"https://umamusu.wiki/wiki/{gallery}",
        "gallery_image_count": len(gallery_images),
        "page_images": page_images,
        "roles": roles,
        "stamps": stamps,
        "info": {},
        "cached": {},
    }

    # --- which files do we download?
    wanted = []
    for role in ("art_main", "art_race", "art_stage", "art_proto", "icon", "thumbnail", "alt"):
        wanted += [("char", t) for t in roles[role]]
    if get_stands:
        wanted += [("char", t) for t in roles["charastand"]]
        wanted += [("char", t) for t in roles["petit"]]
    if get_stamps:
        wanted += [("stamp", "File:" + s["file"]) for s in stamps]
    # de-dup while keeping order
    seen = set()
    wanted = [x for x in wanted if not (x[1] in seen or seen.add(x[1]))]

    info = imageinfo([t for _, t in wanted])
    meta["info"] = info

    for kind, title in wanted:
        inf = info.get(title)
        if not inf:
            continue
        fname = title[len("File:"):]
        if kind == "stamp":
            dest = os.path.join(CACHE, "stamps", fname)
        else:
            dest = os.path.join(CACHE, "files", cid, fname)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if (not os.path.exists(dest)) or os.path.getsize(dest) == 0:
            data = http_get(inf["url"], binary=True)
            with open(dest, "wb") as f:
                f.write(data)
            time.sleep(PAUSE)
        meta["cached"][title] = os.path.relpath(dest, ROOT).replace("\\", "/")
    return meta


def main():
    global PAUSE
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true", help="re-query wiki metadata + re-download gallery HTML")
    ap.add_argument("--only", action="append", help="character id (repeatable)")
    ap.add_argument("--no-stands", action="store_true", help="skip Game Asset chara stand bust sprites")
    ap.add_argument("--no-stamps", action="store_true", help="skip stamps")
    ap.add_argument("--delay", type=float, default=PAUSE)
    args = ap.parse_args()

    PAUSE = args.delay
    os.makedirs(CACHE, exist_ok=True)
    chars = load_chars()
    if args.only:
        chars = [c for c in chars if c["id"] in args.only]
        if not chars:
            sys.exit("no matching ids")

    meta_path = os.path.join(CACHE, "metadata.json")
    meta = {}
    if os.path.exists(meta_path) and not args.refresh:
        with open(meta_path, encoding="utf-8") as f:
            meta = json.load(f)
    meta.setdefault("source", "https://umamusu.wiki")
    meta.setdefault("api", API)

    for i, c in enumerate(chars, 1):
        cid = c["id"]
        log(f"[{i}/{len(chars)}] {cid} ({c['name_en']})")
        if (not args.refresh) and cid in meta.get("characters", {}):
            old = meta["characters"][cid]
            if old.get("stamps") is not None and old.get("info"):
                # reuse metadata; cached files are kept as-is
                missing = [t for t, rel in (old.get("cached") or {}).items()
                           if not os.path.exists(os.path.join(ROOT, rel))]
                if not missing:
                    log("  cached, skipping")
                    continue
        m = fetch_character(c, args.refresh, not args.no_stands, not args.no_stamps)
        meta.setdefault("characters", {})[cid] = m
        log(f"  arts={sum(len(m['roles'][r]) for r in ('art_main','art_race','art_stage','art_proto'))} "
            f"icon={'icon' in m['roles'] and len(m['roles']['icon']) or 0} alt={len(m['roles']['alt'])} "
            f"stands={len(m['roles']['charastand'])} petit={len(m['roles']['petit'])} stamps={len(m['stamps'])}")
        # save after each character so an interrupted run keeps progress
        meta["generated"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
    meta["generated"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    log("done; cache:", CACHE)


if __name__ == "__main__":
    main()
