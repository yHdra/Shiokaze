"""Stage A: build candidate lists per character from raw Tenor search caches."""
import re, sys, json, os

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
RAW = os.path.join(ROOT, "_raw", "search")
OUT = os.path.join(ROOT, "_raw", "cands")
os.makedirs(OUT, exist_ok=True)
sys.path.insert(0, os.path.join(ROOT, "_tools"))
from gather import QUERIES, slugify

CHARS = {
    "special_week": ["special week", "specialweek", "spe-chan", "spe chan", "spechan", "spe"],
    "silence_suzuka": ["suzuka", "silence suzuka", "silencesuzuka"],
    "oguri_cap": ["oguri"],
    "tamamo_cross": ["tamamo"],
    "daitaku_helios": ["helios", "daitaku"],
    "daiichi_ruby": ["daiichi", "ruby"],
    "tm_opera_o": ["opera"],
    "meisho_doto": ["doto", "meisho"],
    "grass_wonder": ["grass wonder", "grass"],
    "el_condor_pasa": ["condor", "pasa"],
    "tokai_teio": ["teio", "tokai"],
    "mejiro_mcqueen": ["mcqueen", "mejiro mcqueen"],
    "mejiro_palmer": ["palmer"],
    "gold_ship": ["gold ship", "goldship", "gold_ship"],
    "hishi_amazon": ["hishi", "amazon"],
    "symboli_rudolf": ["rudolf", "symboli"],
    "air_groove": ["air groove", "groove"],
    "daiwa_scarlet": ["scarlet", "daiwa"],
    "vodka": ["vodka"],
    "inari_one": ["inari"],
    "winning_ticket": ["winning ticket", "winning"],
    "nice_nature": ["nice nature"],
    "rice_shower": ["rice shower", "rice"],
    "haru_urara": ["urara", "haru"],
    "admira_vega": ["vega", "admire", "admira"],
    "agnes_tachyon": ["tachyon", "agnes"],
}

# other characters (two-word forms to reduce false positives)
OTHER = [
    "special week", "silence suzuka", "suzuka", "oguri", "tamamo", "daitaku", "helios", "daiichi", "opera o",
    "tm opera", "meisho doto", "doto", "grass wonder", "condor pasa", "tokai teio", "teio", "mcqueen", "palmer",
    "gold ship", "goldship", "hishi", "amazon", "rudolf", "air groove", "daiwa", "scarlet", "vodka", "inari",
    "winning ticket", "nice nature", "rice shower", "urara", "admira", "admire vega", "agnes", "tachyon",
    "kitasan", "satono", "diamond", "duramente", "bueno", "orfevre", "gentildonna", "kazusa", "tosen", "jordan",
    "neo universe", "narita", "taiki", "eishin", "marvelous", "sakura", "sirius", "symboli kriss", "mejiro ryan",
    "mejiro duren", "curren", "mayano", "seeking the pearl", "fine motion", "biwa", "shinko", "windy", "copano",
    "sweep tosho", "super creek", "inari", "twin turbo", "matikanetannhauser", "mambo", "katsuragi", "ace",
    "yukino", "bijou", "hokko", "tarzen", "osaka", "dantsu", "meikei", "noble", "laurel", "cheval", "palace",
    "bamboo", "blaze", "verxina", "vivlos", "chrono", "genesis", "still in love", "panty", "hishi miracle",
]

UMA_HINTS = ["uma", "musume", "horse girl", "horsegirl", "pretty derby", "tracen", "derby"]

BAD = [
    "fnaf", "scary", "jumpscare", "chud", "burning", "racist", "kill", "butt", "bikini", "nsfw", "lewd",
    " sex", "boob", "explode", "explosion", "bomb", "blood", "dead", "death", " gun", "shoot", "drug",
    "pregnan", "amogus", "among us", "sigma", "mogged", "chad", "brainrot", "skibidi", "rizz", "gyatt",
    "freaky", "goon", "fart", "poop", " pee", "thicc", "hentai", "naked", "nude", "sexy", "twerk", "freak",
    "cringe", "smash", "horny", "moan", "ahegao", "brothel", "punch", "hit ", "kick", "weird", "sus ", " sus",
    "ball", "fetish", "feet", "toe", "spit", "lick", "kiss", "swimsuit", "leotard", "undress", "skirt",
    "minecraft", "roblox", "fortnite", "avengers", "thanos", "shrek", "spongebob", "pokemon", "furry", "vore",
]
GROUP = ["two ", "a group of", "group of", "couple of", "next to each other", "together", "both ", "trio", "friends",
         "crowd", "girls are", "characters are", "hugging"]


def norm_text(r):
    return (" ".join([r.get("content_description", "")] + r.get("tags", []) + [r.get("h1_title", "")])).lower()


def build(cid):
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
    toks = CHARS[cid]
    others = []
    for oc in OTHER:
        if oc in toks:
            continue
        # skip tokens that are substrings of this character's own tokens (e.g. "opera" in "opera o")
        if any(oc in t or t in oc for t in toks):
            continue
        others.append(oc)
    cands = []
    for gid, x in seen.items():
        r = x["r"]
        text = norm_text(r)
        mf = r.get("media_formats", {})
        g = mf.get("gif") or {}
        mp = mf.get("mp4") or {}
        tiny = mf.get("tinymp4") or {}
        prev = mf.get("gifpreview") or {}
        best = g or mp
        dur = float(best.get("duration") or (g.get("duration") if g else 0) or 0)
        dims = best.get("dims") or [0, 0]
        own = any(t in text for t in toks)
        uma = any(h in text for h in UMA_HINTS)
        # other character mentioned (word-ish boundaries)
        other_hit = [oc for oc in others if re.search(r"(?<![a-z])" + re.escape(oc) + r"(?![a-z])", text)]
        # own token substring collisions: "ruby" etc. fine
        bad_hit = [b for b in BAD if b in text]
        grp_hit = [b for b in GROUP if b in text]
        desc = r.get("content_description", "")
        rec = {
            "id": gid, "itemurl": r.get("itemurl"), "desc": desc, "tags": r.get("tags", []),
            "duration": dur, "dims": dims,
            "gif_url": g.get("url"), "gif_size": g.get("size"), "gif_dims": g.get("dims"),
            "mp4_url": mp.get("url"), "mp4_size": mp.get("size"), "mp4_dims": mp.get("dims"),
            "tiny_mp4": tiny.get("url"), "preview": prev.get("url"),
            "hasaudio": r.get("hasaudio"), "shares": r.get("shares", 0),
            "created": r.get("created"),
            "own": own, "uma": uma, "other_hit": other_hit, "bad_hit": bad_hit, "group_hit": grp_hit,
            "queries": x["queries"], "user": (r.get("user") or {}).get("username"),
        }
        # accept into stage A sheet if related & not obviously junk
        rec["stage_a"] = bool((own or uma) and not bad_hit and not grp_hit and not other_hit and 0.35 <= dur <= 9.0 and (rec["gif_url"] or rec["mp4_url"] or rec["tiny_mp4"]))
        cands.append(rec)
    cands.sort(key=lambda c: (-(c["own"]), -c["stage_a"], -c["shares"]))
    json.dump(cands, open(os.path.join(OUT, cid + ".json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return cands


if __name__ == "__main__":
    tot = 0
    for cid in (sys.argv[1:] or CHARS):
        c = build(cid)
        a = [x for x in c if x["stage_a"]]
        tot += len(a)
        print(f"{cid:16s} unique={len(c):3d} stageA={len(a):3d}  own={sum(1 for x in c if x['own'])}")
    print("TOTAL stageA:", tot)
