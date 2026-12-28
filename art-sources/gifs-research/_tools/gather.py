"""Gather Tenor search results for all 26 Shiokaze heroines via the public store-cache JSON in search pages."""
import re, sys, json, time, os, random
import requests

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
RAW = os.path.join(ROOT, "_raw", "search")
os.makedirs(RAW, exist_ok=True)

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
S = requests.Session()
S.headers.update({"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"})

QUERIES = {
    "special_week": ["special week umamusume", "special week uma musume", "special week"],
    "silence_suzuka": ["silence suzuka umamusume", "silence suzuka", "suzuka umamusume"],
    "oguri_cap": ["oguri cap umamusume", "oguri cap"],
    "tamamo_cross": ["tamamo cross umamusume", "tamamo cross"],
    "daitaku_helios": ["daitaku helios umamusume", "daitaku helios", "helios umamusume"],
    "daiichi_ruby": ["daiichi ruby umamusume", "daiichi ruby"],
    "tm_opera_o": ["opera o umamusume", "tm opera o", "opera umamusume"],
    "meisho_doto": ["meisho doto umamusume", "meisho doto", "doto umamusume"],
    "grass_wonder": ["grass wonder umamusume", "grass wonder"],
    "el_condor_pasa": ["el condor pasa umamusume", "el condor pasa"],
    "tokai_teio": ["tokai teio umamusume", "teio umamusume"],
    "mejiro_mcqueen": ["mejiro mcqueen umamusume", "mcqueen umamusume"],
    "mejiro_palmer": ["mejiro palmer umamusume", "mejiro palmer"],
    "gold_ship": ["gold ship umamusume", "gold ship uma musume", "goldship umamusume"],
    "hishi_amazon": ["hishi amazon umamusume", "hishi amazon"],
    "symboli_rudolf": ["symboli rudolf umamusume", "symboli rudolf"],
    "air_groove": ["air groove umamusume", "air groove"],
    "daiwa_scarlet": ["daiwa scarlet umamusume", "daiwa scarlet"],
    "vodka": ["vodka umamusume", "vodka uma musume"],
    "inari_one": ["inari one umamusume", "inari one"],
    "winning_ticket": ["winning ticket umamusume", "winning ticket"],
    "nice_nature": ["nice nature umamusume", "nice nature"],
    "rice_shower": ["rice shower umamusume", "rice shower"],
    "haru_urara": ["haru urara umamusume", "haru urara", "urara umamusume"],
    "admira_vega": ["admire vega umamusume", "admira vega umamusume", "admire vega"],
    "agnes_tachyon": ["agnes tachyon umamusume", "agnes tachyon"],
}


def slugify(q):
    return re.sub(r"[^a-z0-9]+", "-", q.lower()).strip("-")


def store_cache(html):
    m = re.search(r'<script id="store-cache"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(1))
    except Exception as e:
        print("  json error:", e)
        return None


def tenor_search(query):
    slug = slugify(query)
    cache = os.path.join(RAW, slug + ".json")
    if os.path.exists(cache):
        return json.load(open(cache, encoding="utf-8"))
    url = f"https://tenor.com/search/{slug}-gifs"
    for attempt in range(3):
        try:
            r = S.get(url, timeout=30)
            if r.status_code == 200:
                d = store_cache(r.text)
                if d:
                    u = d.get("universal", {}).get("search", {})
                    res = []
                    for k, v in u.items():
                        res = v.get("results", [])
                        break
                    out = {"query": query, "url": url, "fetched": time.time(), "results": res}
                    json.dump(out, open(cache, "w", encoding="utf-8"), ensure_ascii=False)
                    return out
            print(f"  {query!r}: status {r.status_code}")
        except Exception as e:
            print(f"  {query!r}: error {e}")
        time.sleep(1.5 + attempt * 2)
    return {"query": query, "url": url, "results": []}


def main():
    only = sys.argv[1:] or list(QUERIES)
    for cid in only:
        for q in QUERIES[cid]:
            out = tenor_search(q)
            print(f"{cid:16s} {q!r}: {len(out['results'])} results")
            time.sleep(0.6 + random.random() * 0.5)


if __name__ == "__main__":
    main()
