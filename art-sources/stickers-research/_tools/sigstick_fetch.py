# -*- coding: utf-8 -*-
"""Fetch SigStick pack pages, summarize pack info to _sigstick/packs-summary.json"""
import json, re, subprocess, sys, time, os

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
OUT = os.path.join(os.path.dirname(__file__), "..", "_sigstick")
os.makedirs(OUT, exist_ok=True)

packs = {
    # id: slug
    "iwH3bboTVzQUbjqcsm1h": "umamusume%3A-pretty-derby-1st-race",
    "uim3c9jpEVv8LdIZ81To": "umamusume%3A-pretty-derby-2nd-race",
    "R60uHnoyXU1A3e5YgtK7": "umamusume-stamps",
    "ZrXVHNMJ4TmMotPR1ZyR": "umamusume-stamps",
    "yxAXayEvf3x0fJiY9Dog": "silence-suzuka-%40umamusume_stickers",
    "LibFUHgjaGM0oKwGhpIS": "symboli-rudolf-%40umamusume_stickers",
    "aSwkjR5PmnJwKQqJs3uP": "tamamo-cross",
    "bOv3a5wUjyaxYBP35aL2": "tm-opera-o",
    "3pMmeqV09dFeHerxOur0": "vodka-%40umamusume_stickers",
    "tPpe0Ur2zPoO5xGwKv5Z": "haru-urara",
    "UT5ik9icxTXFLjSVSCAh": "gold-ship-umamusume",
    "hC44Svwnx9qGxSGWEI4v": "umamusume",
    "w6J2AlYUnfWadnr9ERem": "%40greysunders-%7C%7C-uma-musume-%3A-pretty-derby",
    "QXeqaRu7eQe5y9c9ydv2": "uma-musume-cinderella-gray",
    "egKaqmnZ9QV7WohtdKiU": "umamusume",
    "L83j7hVcdVLkXBAq083a": "uma-musume",
    "bjGHDxbxCfJvDfJ79eL0": "uma-musume",
    "4KjMuK2DkUaMRI1uX7K7": "%E3%82%A6%E3%83%9E%E5%A8%981",
    "w82iKpGmF8k9iEt5m2RR": "uma-musume-1",
    "e5KW08t63hkUFJzTWdqR": "umamusume%3Aneo-universe",
}

def fetch(pid, slug):
    html_path = os.path.join(OUT, pid + ".html")
    if not os.path.exists(html_path) or os.path.getsize(html_path) < 5000:
        url = f"https://www.sigstick.com/pack/{pid}-{slug}"
        for attempt in range(3):
            r = subprocess.run(["curl.exe", "-sS", "-L", "-A", UA, "-o", html_path, "-w", "%{http_code}", url],
                               capture_output=True, text=True, timeout=60)
            code = r.stdout.strip()
            if code == "200" and os.path.exists(html_path) and os.path.getsize(html_path) > 5000:
                break
            time.sleep(2 + attempt * 2)
        time.sleep(0.7)
    try:
        h = open(html_path, encoding="utf-8", errors="replace").read()
        m = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', h, re.S)
        if not m:
            return {"id": pid, "error": "no next data"}
        j = json.loads(m.group(1))
        p = j["props"]["pageProps"].get("pack")
        if not p:
            return {"id": pid, "error": "no pack", "keys": list(j["props"]["pageProps"].keys())}
        return {
            "id": p["id"], "title": p.get("title"), "author": p.get("author"),
            "count": len(p.get("stickers", [])),
            "cover": (p.get("cover") or {}).get("url"),
            "tags": p.get("tags"),
            "createdAt": p.get("createdAt"),
            "stats": p.get("stats"),
            "stickers": [s["url"] for s in p.get("stickers", [])],
        }
    except Exception as e:
        return {"id": pid, "error": str(e)}

out = {}
summary_path = os.path.join(OUT, "packs-summary.json")
if os.path.exists(summary_path):
    out = json.load(open(summary_path, encoding="utf-8"))
for pid, slug in packs.items():
    info = fetch(pid, slug)
    out[pid] = info
    print(pid, "|", info.get("title") or info.get("error"), "|", info.get("author"), "| n=", info.get("count"), "| stickers" if info.get("stickers") else "")
json.dump(out, open(summary_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("saved", summary_path)
