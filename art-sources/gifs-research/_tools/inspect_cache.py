import re, sys, json
c = open(sys.argv[1], encoding="utf-8").read()
m = re.search(r'<script id="store-cache"[^>]*>(.*?)</script>', c, re.S)
print("found:", bool(m), "len:", len(m.group(1)) if m else 0)
d = json.loads(m.group(1))
print("top keys:", list(d.keys()))
u = d.get("universal", {})
print("universal keys:", list(u.keys()))
for k, v in u.get("search", {}).items():
    print("search key:", k, "results:", len(v.get("results", [])))
    r0 = v["results"][0]
    print("result keys:", list(r0.keys()))
    print(json.dumps({k2: v2 for k2, v2 in r0.items() if k2 != "media_formats"}, ensure_ascii=False)[:1500])
    print("media keys:", list(r0["media_formats"].keys()))
    print("next:", v.get("next"))
