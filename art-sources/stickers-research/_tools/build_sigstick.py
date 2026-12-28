# -*- coding: utf-8 -*-
"""Merge curated SigStick picks into stickers-research/<id>/ and manifest.json."""
import os, json, shutil
from datetime import datetime, timezone
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
SIG = os.path.join(ROOT, "_sigstick")
MAN = os.path.join(ROOT, "manifest.json")

def dims(path):
    with Image.open(path) as im:
        return list(im.size), im.mode

# confident picks
PICKS = [
    dict(id="oguri_cap", name="sigstick_hungry.png", pack="iwH3bboTVzQUbjqcsm1h", idx="11", mood="hungry",
         text="おなかすいた", lang="jp", pack_title="Umamusume: Pretty Derby 1st Race", pack_author="lyly",
         pack_slug="umamusume%3A-pretty-derby-1st-race", cdn="https://cdn2.cdnstep.com/iwH3bboTVzQUbjqcsm1h/11-1.png",
         why="Чиби Огури в зелёном капюшоне-лягушке дремлет с морковкой; надпись «おなかすいた» (я голодна). Чистый милый чиби, но файл SigStick ~187px и с полупрозрачным фоном ниже качеством, чем in-game 256px."),
    dict(id="oguri_cap", name="sigstick_nap_en.png", pack="R60uHnoyXU1A3e5YgtK7", idx="18", mood="sleepy",
         text="You earned a nap", lang="en", pack_title="Umamusume Stamps", pack_author="SigStick",
         pack_slug="umamusume-stamps", cdn="https://cdn2.cdnstep.com/R60uHnoyXU1A3e5YgtK7/18-1.png",
         why="EN-версия того же чиби: Огури дремлет с морковкой, «You earned a nap» (заслужила вздремнуть). Чисто и мило, но ~172px и белый (непрозрачный) фон."),
    dict(id="daiwa_scarlet", name="sigstick_charging_en.png", pack="ZrXVHNMJ4TmMotPR1ZyR", idx="09", mood="charging",
         text="Charging...", lang="en", pack_title="Umamusume Stamps", pack_author="SigStick",
         pack_slug="umamusume-stamps", cdn="https://cdn2.cdnstep.com/ZrXVHNMJ4TmMotPR1ZyR/9-1.png",
         why="Чиби Дайва Скарлет подпирает голову, над головой молния; «Charging...» (заряжается). Чистый чиби, EN-версия (JP-двойник «充電中…» — pack iwH3bboTVzQUbjqcsm1h #13). ~170px, белый фон."),
    dict(id="inari_one", name="sigstick_tehee_en.png", pack="ZrXVHNMJ4TmMotPR1ZyR", idx="05", mood="playful",
         text="Tee-hee♥", lang="en", pack_title="Umamusume Stamps", pack_author="SigStick",
         pack_slug="umamusume-stamps", cdn="https://cdn2.cdnstep.com/ZrXVHNMJ4TmMotPR1ZyR/5-1.png",
         why="Чиби Инари Ван подмигивает и показывает жест «мира», искры; «Tee-hee♥». Чисто и мило, EN-версия; ~176px, белый фон."),
    dict(id="inari_one", name="sigstick_love_jp.png", pack="iwH3bboTVzQUbjqcsm1h", idx="17", mood="love",
         text="ラブ", lang="jp", pack_title="Umamusume: Pretty Derby 1st Race", pack_author="lyly",
         pack_slug="umamusume%3A-pretty-derby-1st-race", cdn="https://cdn2.cdnstep.com/iwH3bboTVzQUbjqcsm1h/17-1.png",
         why="Тот же чиби Инари с сердечками, JP-надпись «ラブ» (love). ~181px, полупрозрачный фон."),
    dict(id="nice_nature", name="sigstick_shocked.png", pack="kjcEB1m4mIuY1Sf1e87H", idx="15", mood="shocked",
         text="", lang="none", pack_title="Umamusume: Pretty Derby MIX!", pack_author="Noxtura",
         pack_slug="umamusume%3A-pretty-derby-mix!", cdn="https://cdn2.cdnstep.com/kjcEB1m4mIuY1Sf1e87H/15-1.png",
         why="Чиби Найс Нейчур с вытаращенными глазами и зелёным «!» — удивление/шок. Чисто, почти без текста; 305px, прозрачный фон (лучший по качеству из SigStick)."),
    dict(id="rice_shower", name="sigstick_with_feeling_en.png", pack="ZrXVHNMJ4TmMotPR1ZyR", idx="00", mood="determined",
         text="With feeling!", lang="en", pack_title="Umamusume Stamps", pack_author="SigStick",
         pack_slug="umamusume-stamps", cdn="https://cdn2.cdnstep.com/ZrXVHNMJ4TmMotPR1ZyR/0-1.png",
         why="Чиби Райс Шауэр в шляпке с синей розой, решительно вскидывает руку; «With feeling!» (с чувством!). Чисто, EN-версия; ~180px, белый фон."),
]
REVIEW = [
    dict(id="meisho_doto", name="_sigstick_doto_confused.png", pack="uim3c9jpEVv8LdIZ81To", idx="01", mood="confused",
         text="?", lang="none", pack_title="Umamusume: Pretty Derby 2nd Race", pack_author="lyly",
         pack_slug="umamusume%3A-pretty-derby-2nd-race", cdn="https://cdn2.cdnstep.com/uim3c9jpEVv8LdIZ81To/1-1.png",
         why="Чиби с большим зелёным «?»: коричневые волосы, бело-зелёное украшение-цветок как у Мэйшо Дото, но цвет глаз на стикере янтарный (у Дото по артам — фиолетовый). Атрибуция под вопросом (~80%). Файл 176x175."),
]

def main():
    man = json.load(open(MAN, encoding="utf-8"))
    total_new = 0
    for p in PICKS:
        src = os.path.join(SIG, p["pack"], p["idx"] + ".png")
        dst = os.path.join(ROOT, p["id"], p["name"])
        shutil.copyfile(src, dst)
        (w, h), mode = dims(dst)
        page = f"https://www.sigstick.com/pack/{p['pack']}-{p['pack_slug']}"
        item = {
            "file": f"{p['id']}/{p['name']}", "kind": "in-game", "bucket": "candidate", "style_ok": True,
            "mood": p["mood"], "lang": p["lang"], "text": p["text"], "notes": p["why"],
            "origin": f"SigStick pack \"{p['pack_title']}\" by {p['pack_author']} (#{int(p['idx'])}; fan re-upload of official stamp art)",
            "official": True, "attribution_confidence": "high",
            "source_url": p["cdn"], "page_url": page, "sigstick_pack": p["pack"], "sigstick_index": int(p["idx"]),
            "dims": [w, h], "mode": mode,
        }
        # avoid duplicates on re-run
        items = man["characters"][p["id"]]["items"]
        items[:] = [i for i in items if i["file"] != item["file"]]
        items.append(item)
        total_new += 1
        print("added", item["file"], [w, h], mode)
    os.makedirs(os.path.join(ROOT, "_review", "_sigstick"), exist_ok=True)
    for p in REVIEW:
        dst = os.path.join(ROOT, "_review", "_sigstick", p["name"])
        shutil.copyfile(os.path.join(SIG, p["pack"], p["idx"] + ".png"), dst)
        (w, h), mode = dims(dst)
        p["file"] = f"_review/_sigstick/{p['name']}"
        p["source_url"] = p["cdn"]
        p["page_url"] = f"https://www.sigstick.com/pack/{p['pack']}-{p['pack_slug']}"
        p["origin"] = f"SigStick pack \"{p['pack_title']}\" by {p['pack_author']} (#{int(p['idx'])})"
        p["dims"] = [w, h]
        p["official"] = True
        p["attribution_confidence"] = "medium"
        print("review", p["file"], [w, h])
    # recompute per-character counts & totals
    for cid, c in man["characters"].items():
        c["candidates_style_ok"] = sum(1 for i in c["items"] if i["style_ok"] and i["bucket"] == "candidate")
        c["rejected_style"] = sum(1 for i in c["items"] if not i["style_ok"])
    man["totals"]["candidates_style_ok"] = sum(c["candidates_style_ok"] for c in man["characters"].values())
    man["totals"]["rejected_official"] = sum(c["rejected_style"] for c in man["characters"].values())
    man["totals"]["sigstick_added"] = total_new
    man["sigstick_review"] = [{k: p[k] for k in ("id", "file", "mood", "text", "why", "source_url", "page_url", "dims", "attribution_confidence")} for p in REVIEW]
    man["updated"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    json.dump(man, open(MAN, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("manifest updated; candidates:", man["totals"]["candidates_style_ok"], "rejected:", man["totals"]["rejected_official"])

if __name__ == "__main__":
    main()
