"""Rebuild manifest.json + final review sheets from _raw/final_items.json and final GIF files."""
import os, sys, json, collections
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
RAW = os.path.join(ROOT, "_raw")
SHEETS = os.path.join(ROOT, "_final-sheets")
os.makedirs(SHEETS, exist_ok=True)
sys.path.insert(0, os.path.join(ROOT, "_tools"))
from final_picks import FINAL_PICKS
from gather import QUERIES

ITEMS = json.load(open(os.path.join(RAW, "final_items.json"), encoding="utf-8"))
CORE = ["special_week", "silence_suzuka", "oguri_cap", "tamamo_cross", "daitaku_helios", "daiichi_ruby", "tm_opera_o", "meisho_doto"]
NAMES = {
    "special_week": ("Special Week", "Спешл Уик"), "silence_suzuka": ("Silence Suzuka", "Сайленс Сузука"),
    "oguri_cap": ("Oguri Cap", "Огури Кап"), "tamamo_cross": ("Tamamo Cross", "Тамамо Кросс"),
    "daitaku_helios": ("Daitaku Helios", "Дайтаку Гелиос"), "daiichi_ruby": ("Daiichi Ruby", "Дайичи Руби"),
    "tm_opera_o": ("T.M. Opera O", "Т.М. Опера О"), "meisho_doto": ("Meisho Doto", "Мэйшо Доto"),
    "grass_wonder": ("Grass Wonder", "Грасс Вондер"), "el_condor_pasa": ("El Condor Pasa", "Эль Кондор Паса"),
    "tokai_teio": ("Tokai Teio", "Токай Тэйо"), "mejiro_mcqueen": ("Mejiro McQueen", "Меджиро Маккуин"),
    "mejiro_palmer": ("Mejiro Palmer", "Меджиро Палмер"), "gold_ship": ("Gold Ship", "Голд Шип"),
    "hishi_amazon": ("Hishi Amazon", "Хиши Амазон"), "symboli_rudolf": ("Symboli Rudolf", "Симболи Рудольф"),
    "air_groove": ("Air Groove", "Эйр Грув"), "daiwa_scarlet": ("Daiwa Scarlet", "Дайва Скарлет"),
    "vodka": ("Vodka", "Водка"), "inari_one": ("Inari One", "Инари Ван"),
    "winning_ticket": ("Winning Ticket", "Уининг Тикет"), "nice_nature": ("Nice Nature", "Найс Нейчур"),
    "rice_shower": ("Rice Shower", "Райс Шауэр"), "haru_urara": ("Haru Urara", "Хару Урара"),
    "admira_vega": ("Admire Vega", "Адмайр Вега"), "agnes_tachyon": ("Agnes Tachyon", "Агнес Тахион"),
}
NAMES["meisho_doto"] = ("Meisho Doto", "Мэйшо Дото")

FRAME = 112
LABEL_W = 150
ROWS = 10
FONT = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 13)
FONT_S = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 11)


def sheet():
    for old in os.listdir(SHEETS):
        os.remove(os.path.join(SHEETS, old))
    for si in range(0, len(ITEMS), ROWS):
        chunk = ITEMS[si:si + ROWS]
        W = LABEL_W + FRAME * 4
        H = len(chunk) * (FRAME + 4)
        im = Image.new("RGB", (W, H), (18, 18, 22))
        dr = ImageDraw.Draw(im)
        for r, it in enumerate(chunk):
            p = os.path.join(ROOT, it["file"])
            g = Image.open(p)
            n = g.n_frames
            idxs = [0, n // 3, (2 * n) // 3, n - 1]
            y = r * (FRAME + 4)
            dr.text((4, y + 8), it["id"], fill=(255, 220, 60), font=FONT)
            dr.text((4, y + 26), it["mood"], fill=(255, 255, 255), font=FONT)
            dr.text((4, y + 44), f"{it['duration_s']:.2f}s {it['fps']}fps {it['frames']}f", fill=(190, 190, 190), font=FONT_S)
            dr.text((4, y + 60), f"{it['size_kb']} KB", fill=(160, 220, 160), font=FONT_S)
            dr.text((4, y + 76), f"{it['dims'][0]}x{it['dims'][1]} loop={it['loop']}", fill=(160, 160, 160), font=FONT_S)
            for i, fi in enumerate(idxs):
                g.seek(fi)
                fr = g.convert("RGB").resize((FRAME, FRAME), Image.LANCZOS)
                im.paste(fr, (LABEL_W + i * FRAME, y))
        outp = os.path.join(SHEETS, f"final_{si // ROWS}.jpg")
        im.save(outp, quality=86)
    print("sheets:", len([f for f in os.listdir(SHEETS) if f.endswith('.jpg')]))


def manifest():
    by_char = collections.OrderedDict()
    for cid in QUERIES:
        by_char[cid] = {"id": cid, "name_en": NAMES[cid][0], "name_ru": NAMES[cid][1],
                        "group": "core" if cid in CORE else "expansion", "gifs": []}
    for it in ITEMS:
        by_char[it["id"]]["gifs"].append({k: it[k] for k in (
            "mood", "file", "description", "kazusa_look", "source_page", "direct_url", "direct_gif_url", "origin",
            "tenor_id", "characters_in_frame", "solo_ok", "style_ok", "duration_s", "fps", "frames", "size_bytes",
            "size_kb", "dims", "loop", "animated", "source_media", "source_dims", "trim", "encode", "tenor_tags",
            "tenor_user", "notes", "verified")})
    total_bytes = sum(i["size_bytes"] for i in ITEMS)
    man = {
        "project": "Shiokaze — GIF reactions research (agent #6)",
        "generated": "2026-12-28",
        "rules": {
            "personal_only": "Only solo GIFs of the heroine herself: characters_in_frame == [id], solo_ok == true. No shared pack, no group/other-character GIFs in <id>/.",
            "filter": "cute/clean/readable emotions; recognizable heroine; no big text overlays, no memes/weird/lewd/scary frames; animated (not a still frame); 256x256; ~0.5-4 s; looped; <= ~2 MB.",
            "placement": "art-sources/gifs-research/<id>/<mood>.gif; in Kazusa: workspaces/<id>/stickers/gif-<mood>.gif + stickers.json look = kazusa_look.",
        },
        "totals": {
            "gifs": len(ITEMS),
            "characters_with_gifs": sum(1 for c in by_char.values() if c["gifs"]),
            "core": sum(1 for i in ITEMS if i["group"] == "core"),
            "expansion": sum(1 for i in ITEMS if i["group"] == "expansion"),
            "verified": sum(1 for i in ITEMS if i["verified"]),
            "solo_ok": sum(1 for i in ITEMS if i["solo_ok"]),
            "animated": sum(1 for i in ITEMS if i["animated"]),
            "total_bytes": total_bytes,
            "total_mb": round(total_bytes / 1048576, 2),
            "min_kb": min(i["size_kb"] for i in ITEMS), "max_kb": max(i["size_kb"] for i in ITEMS),
            "min_duration_s": min(i["duration_s"] for i in ITEMS), "max_duration_s": max(i["duration_s"] for i in ITEMS),
        },
        "characters": list(by_char.values()),
        "items": ITEMS,
    }
    json.dump(man, open(os.path.join(ROOT, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(man["totals"], ensure_ascii=False))
    for c in by_char.values():
        print(f"  {c['id']:16s} {len(c['gifs'])} : {', '.join(g['mood'] for g in c['gifs'])}")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "sheet":
        sheet()
    else:
        sheet()
        manifest()
