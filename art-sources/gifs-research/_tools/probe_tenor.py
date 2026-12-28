import re, sys, json, requests

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
S = requests.Session()
S.headers.update({"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"})


def store_cache(html):
    m = re.search(r'<script id="store-cache"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return None
    return json.loads(m.group(1))


def search(query, nxt=None, fmt="gifs"):
    slug = query.strip().replace(" ", "-")
    url = f"https://tenor.com/search/{slug}-{fmt}"
    if nxt:
        url += f"?next={nxt}"
    r = S.get(url, timeout=30)
    d = store_cache(r.text)
    out = {"status": r.status_code, "url": r.url, "len": len(r.text)}
    if d:
        u = d.get("universal", {}).get("search", {})
        for k, v in u.items():
            out["key"] = k
            out["n"] = len(v.get("results", []))
            out["next"] = v.get("next")
            out["first_id"] = v["results"][0]["id"] if v.get("results") else None
            out["last_id"] = v["results"][-1]["id"] if v.get("results") else None
            out["related_searches"] = [t.get("term") or t.get("query") or t for t in v.get("related_searches", [])][:20] if isinstance(v.get("related_searches"), list) else None
    return out


if __name__ == "__main__":
    q = "haru urara umamusume"
    a = search(q)
    print("A:", json.dumps(a, ensure_ascii=False)[:600])
    if a.get("next"):
        b = search(q, a["next"])
        print("B:", json.dumps(b, ensure_ascii=False)[:600])
    # view page
    r = S.get("https://tenor.com/view/smile-happy-urara-haru-uma-umamusume-gif-14870873526296219806", timeout=30)
    d = store_cache(r.text)
    print("view status", r.status_code, "keys", list(d.keys()) if d else None)
    if d:
        for k in ("gifs", "universal"):
            print(k, json.dumps({kk: (list(vv.keys()) if isinstance(vv, dict) else type(vv).__name__) for kk, vv in d[k].items()}, ensure_ascii=False)[:800])
        g = d["gifs"]
        by = g.get("byId", {})
        for gid, gv in by.items():
            print("byId", gid, "keys", list(gv.keys())[:40])
            print(json.dumps({k2: v2 for k2, v2 in gv.items() if k2 not in ("media_formats", "embed")}, ensure_ascii=False)[:1200])
        rel = g.get("related", {})
        for rk, rv in rel.items():
            print("related", rk, type(rv).__name__, (len(rv) if hasattr(rv, "__len__") else ""))
