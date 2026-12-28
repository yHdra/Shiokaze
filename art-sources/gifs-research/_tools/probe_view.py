import re, sys, json, requests
sys.path.insert(0, r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research\_tools")
from probe_tenor import S, store_cache

def dump_view(url):
    r = S.get(url, timeout=30)
    d = store_cache(r.text)
    print("status", r.status_code, "len", len(r.text))
    if not d:
        return
    g = d.get("gifs", {})
    for k, v in g.get("related", {}).items():
        print("related", k, "keys:", list(v.keys()) if isinstance(v, dict) else type(v))
        if isinstance(v, dict):
            res = v.get("results", [])
            print("  results:", len(res))
            for x in res[:3]:
                print("   ", x.get("id"), x.get("itemurl"), x.get("content_description"), x.get("tags"))
            print("  promise:", str(v.get("promise"))[:200])
    for k, v in g.get("byId", {}).items():
        res = v.get("results", [])
        print("byId", k, "results:", len(res))
        if res:
            x = res[0]
            print(json.dumps({k2: v2 for k2, v2 in x.items() if k2 not in ("media_formats", "embed")}, ensure_ascii=False)[:1500])
    t = d.get("tags", {})
    print("tags keys:", list(t.keys())[:10])

dump_view("https://tenor.com/view/smile-happy-urara-haru-uma-umamusume-gif-14870873526296219806")
