# -*- coding: utf-8 -*-
"""Download SigStick pack stickers for the shortlisted packs into _sigstick/<packid>/NN.<ext>"""
import os, time, subprocess, sys, json

BASE = os.path.join(os.path.dirname(__file__), "..", "_sigstick")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

def seq(pid, n, suffix="-1.png"):
    return (pid, [f"https://cdn2.cdnstep.com/{pid}/{i}{suffix}" for i in range(n)])

packs = {}
for pid, slug in [
    ("iwH3bboTVzQUbjqcsm1h", "umamusume-pretty-derby-1st-race"),
    ("uim3c9jpEVv8LdIZ81To", "umamusume-pretty-derby-2nd-race"),
    ("R60uHnoyXU1A3e5YgtK7", "umamusume-stamps-20"),
    ("ZrXVHNMJ4TmMotPR1ZyR", "umamusume-stamps-11"),
    ("UT5ik9icxTXFLjSVSCAh", "gold-ship-umamusume"),
    ("egKaqmnZ9QV7WohtdKiU", "umamusume-dunklesnuke"),
]:
    p, urls = seq(pid, {"iwH3bboTVzQUbjqcsm1h":20,"uim3c9jpEVv8LdIZ81To":20,"R60uHnoyXU1A3e5YgtK7":20,"ZrXVHNMJ4TmMotPR1ZyR":11,"UT5ik9icxTXFLjSVSCAh":13,"egKaqmnZ9QV7WohtdKiU":5}[pid])
    packs[p] = {"slug": slug, "urls": urls}
packs["L83j7hVcdVLkXBAq083a"] = {"slug": "uma-musume-noschiemon", "urls": [f"https://cdn2.cdnstep.com/L83j7hVcdVLkXBAq083a/{x}.png" for x in ["0-1","1-2","2-2","3-4","4-4","5-5","6-6","7-6","8-6","9-6","10-8","11-9","12-11"]]}
for pid, n in [("4KjMuK2DkUaMRI1uX7K7", 20), ("w82iKpGmF8k9iEt5m2RR", 20)]:
    packs[pid] = {"slug": "umamusume", "urls": [f"https://cdn2.cdnstep.com/{pid}/{i}-1.png" for i in range(n)]}
packs["e5KW08t63hkUFJzTWdqR"] = {"slug": "umamusume-neo-universe", "urls": [f"https://cdn2.cdnstep.com/e5KW08t63hkUFJzTWdqR/{x}.png" for x in ["0-1","1-1","2-1","3-1","4-1","5-1","6-2","10-2","8-2","9-2","7-2","14-3","12-3","13-3","11-3","15-3","16-3","17-4","18-4"]]}

# already have kjc pack
packs["kjcEB1m4mIuY1Sf1e87H"] = {"slug": "umamusume-pretty-derby-mix", "urls": [f"https://cdn2.cdnstep.com/kjcEB1m4mIuY1Sf1e87H/{i}-1.png" for i in range(17)]}

only = sys.argv[1:] or list(packs.keys())
for pid in only:
    info = packs[pid]
    d = os.path.join(BASE, pid)
    os.makedirs(d, exist_ok=True)
    for i, u in enumerate(info["urls"]):
        ext = ".png"
        out = os.path.join(d, f"{i:02d}{ext}")
        if os.path.exists(out) and os.path.getsize(out) > 1000:
            continue
        r = subprocess.run(["curl.exe", "-sS", "-L", "-A", UA, "-o", out, "-w", "%{http_code}", u], capture_output=True, text=True, timeout=60)
        if r.stdout.strip() != "200":
            print("ERR", pid, i, r.stdout.strip(), u)
        time.sleep(0.12)
    print("done", pid, len(info["urls"]))

json.dump({k: v["urls"] for k, v in packs.items()}, open(os.path.join(BASE, "pack-urls.json"), "w"), indent=1)
