"""Summarize gathered Tenor search results per character."""
import re, sys, json, os, glob

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
RAW = os.path.join(ROOT, "_raw", "search")
sys.path.insert(0, os.path.join(ROOT, "_tools"))
from gather import QUERIES, slugify

# words that suggest an Uma Musume character even without explicit tag
UMA_HINTS = ["uma", "musume", "umamusume", "horse girl", "horsegirl", "derby", "tracen", "trainer", "japan cup", "arima", "takarazuka", "satsuki", "oaks", "kikuka", "spring", "tenno", "yoshiba", "yoshida"]


def load_candidates(cid):
    seen = {}
    for q in QUERIES[cid]:
        p = os.path.join(RAW, slugify(q) + ".json")
        if not os.path.exists(p):
            continue
        d = json.load(open(p, encoding="utf-8"))
        for r in d["results"]:
            gid = r["id"]
            if gid not in seen:
                seen[gid] = {"r": r, "queries": [q]}
            else:
                seen[gid]["queries"].append(q)
    return seen


def first_tokens(cid):
    return {
        "special_week": ["special week", "specialweek", "spe", "spezial"],
        "silence_suzuka": ["suzuka", "silence"],
        "oguri_cap": ["oguri"],
        "tamamo_cross": ["tamamo"],
        "daitaku_helios": ["helios", "daitaku"],
        "daiichi_ruby": ["daiichi", "ruby"],
        "tm_opera_o": ["opera"],
        "meisho_doto": ["doto", "meisho"],
        "grass_wonder": ["grass"],
        "el_condor_pasa": ["condor", "pasa"],
        "tokai_teio": ["teio", "tokai"],
        "mejiro_mcqueen": ["mcqueen", "mejiro"],
        "mejiro_palmer": ["palmer"],
        "gold_ship": ["gold ship", "goldship", "gold_ship"],
        "hishi_amazon": ["hishi", "amazon"],
        "symboli_rudolf": ["rudolf", "symboli"],
        "air_groove": ["groove", "air groove"],
        "daiwa_scarlet": ["scarlet", "daiwa"],
        "vodka": ["vodka"],
        "inari_one": ["inari"],
        "winning_ticket": ["winning ticket", "winning"],
        "nice_nature": ["nice nature"],
        "rice_shower": ["rice shower", "rice"],
        "haru_urara": ["urara", "haru"],
        "admira_vega": ["vega", "admire", "admira"],
        "agnes_tachyon": ["tachyon", "agnes"],
    }[cid]


def meta(r):
    mf = r.get("media_formats", {})
    g = mf.get("gif") or {}
    mp = mf.get("mp4") or {}
    best = g or mp
    dur = best.get("duration", 0)
    dims = best.get("dims", [0, 0])
    return dur, dims, ("gif" if g else ("mp4" if mp else "other")), g.get("size", 0) // 1024


def main():
    only = sys.argv[1:]
    for cid in (only or QUERIES):
        seen = load_candidates(cid)
        toks = first_tokens(cid)
        rows = []
        for gid, x in seen.items():
            r = x["r"]
            text = " ".join([r.get("content_description", "")] + r.get("tags", []) + [r.get("h1_title", "")]).lower()
            rel = any(t in text for t in toks) or any(h in text for h in UMA_HINTS)
            if rel:
                dur, dims, kind, sizek = meta(r)
                rows.append((gid, dur, dims, kind, sizek, r))
        print(f"\n=== {cid}: unique={len(seen)} related={len(rows)}")
        for gid, dur, dims, kind, sizek, r in rows:
            tags = ",".join(r.get("tags", [])[:9])
            print(f"  {gid} {dur:4.1f}s {dims[0]}x{dims[1]} {kind} {sizek}KB | {r.get('content_description','')[:70]} | {tags[:95]}")


if __name__ == "__main__":
    main()
