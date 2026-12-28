"""Finalize curated GIFs: trim/scale/convert to 256x256 animated GIF (<= ~2 MB), verify, build manifest + review sheets."""
import os, sys, json, subprocess, time, math, shutil
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
RAW = os.path.join(ROOT, "_raw")
MEDIA = os.path.join(RAW, "media")
STRIPS = os.path.join(RAW, "strips")
CANDS = os.path.join(RAW, "cands")
FINAL_SHEETS = os.path.join(ROOT, "_final-sheets")
os.makedirs(FINAL_SHEETS, exist_ok=True)
sys.path.insert(0, os.path.join(ROOT, "_tools"))
from final_picks import FINAL_PICKS
from gather import QUERIES

FFMPEG = r"C:\ffmpeg\bin\ffmpeg.exe"
FFPROBE = r"C:\ffmpeg\bin\ffprobe.exe"
NAMES = {
    "special_week": ("Special Week", "Спешл Уик"), "silence_suzuka": ("Silence Suzuka", "Сайленс Сузука"),
    "oguri_cap": ("Oguri Cap", "Огури Кап"), "tamamo_cross": ("Tamamo Cross", "Тамамо Кросс"),
    "daitaku_helios": ("Daitaku Helios", "Дайтаку Гелиос"), "daiichi_ruby": ("Daiichi Ruby", "Дайичи Руби"),
    "tm_opera_o": ("T.M. Opera O", "Т.М. Опера О"), "meisho_doto": ("Meisho Doto", "Мэйшо Дото"),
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
CORE = ["special_week", "silence_suzuka", "oguri_cap", "tamamo_cross", "daitaku_helios", "daiichi_ruby", "tm_opera_o", "meisho_doto"]


def load_cands(cid):
    return {c["id"]: c for c in json.load(open(os.path.join(CANDS, cid + ".json"), encoding="utf-8"))}


def strip_map(cid):
    m = {}
    for f in os.listdir(STRIPS):
        if f.startswith(cid + "_") and f.endswith(".json"):
            for x in json.load(open(os.path.join(STRIPS, f), encoding="utf-8")):
                m[x["n"]] = x
    return m


def src_probe(path):
    out = subprocess.run([FFPROBE, "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height,avg_frame_rate:format=duration", "-of", "json", path],
                         capture_output=True, text=True, timeout=30).stdout
    d = json.loads(out or "{}")
    st = (d.get("streams") or [{}])[0]
    fr = st.get("avg_frame_rate") or "0/1"
    try:
        n, den = fr.split("/")
        fps = float(n) / float(den) if float(den) else 0.0
    except Exception:
        fps = 0.0
    return int(st.get("width") or 0), int(st.get("height") or 0), fps


def build_filter(w, h, fps, colors, bayer):
    aspect = w / h if h else 1.0
    tail = (f"[0:v]fps={fps},")
    if 0.85 <= aspect <= 1.18:
        fc = (f"[0:v]fps={fps},scale=256:256:flags=lanczos,split[s0][s1];"
              f"[s0]palettegen=max_colors={colors}:stats_mode=diff[p];"
              f"[s1][p]paletteuse=dither=bayer:bayer_scale={bayer}:diff_mode=rectangle[out]")
    else:
        fc = (f"[0:v]fps={fps},split=2[bg][fg];"
              f"[bg]scale=256:256:force_original_aspect_ratio=increase,crop=256:256,gblur=sigma=12,eq=brightness=-0.08:saturation=0.85[bgb];"
              f"[fg]scale=256:256:force_original_aspect_ratio=decrease:flags=lanczos[fgs];"
              f"[bgb][fgs]overlay=(W-w)/2:(H-h)/2:format=auto,split[s0][s1];"
              f"[s0]palettegen=max_colors={colors}:stats_mode=diff[p];"
              f"[s1][p]paletteuse=dither=bayer:bayer_scale={bayer}:diff_mode=rectangle[out]")
    return fc


def convert(src, dst, w, h, src_fps, trim):
    fps0 = int(round(src_fps)) if src_fps and src_fps >= 8 else 12
    fps0 = max(8, min(12, fps0))
    attempts = [(fps0, 200, 5), (max(8, fps0 - 2), 160, 5), (8, 128, 6), (8, 96, 6)]
    best = None
    for fps, colors, bayer in attempts:
        fc = build_filter(w, h, fps, colors, bayer)
        cmd = [FFMPEG, "-y", "-v", "error"]
        if trim:
            cmd += ["-ss", f"{trim[0]:.3f}", "-t", f"{trim[1]:.3f}"]
        cmd += ["-i", src, "-filter_complex", fc, "-map", "[out]", "-loop", "0", "-an", dst]
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        if not os.path.exists(dst) or os.path.getsize(dst) < 500:
            print("   ffmpeg failed:", r.stderr[:300])
            continue
        size = os.path.getsize(dst)
        best = (fps, colors, bayer, size)
        if size <= 1_900_000:
            break
    return best


def verify(path):
    im = Image.open(path)
    n = getattr(im, "n_frames", 1)
    durations = []
    loop = im.info.get("loop")
    for i in range(n):
        im.seek(i)
        durations.append(im.info.get("duration", 0))
    total_ms = sum(durations)
    return {"frames": n, "width": im.width, "height": im.height, "loop": loop,
            "duration_s": round(total_ms / 1000.0, 2), "avg_fps": round(n / (total_ms / 1000.0), 1) if total_ms else 0,
            "animated": n > 1, "min_frame_ms": min(durations), "max_frame_ms": max(durations)}


def main():
    items = []
    for cid, picks in FINAL_PICKS.items():
        smap = strip_map(cid)
        cands = load_cands(cid)
        outdir = os.path.join(ROOT, cid)
        os.makedirs(outdir, exist_ok=True)
        for mood, n, desc, look, trim, notes in picks:
            st = smap[n]
            gid = st["id"]
            c = cands[gid]
            src = os.path.join(MEDIA, gid + ".mp4")
            kind = "mp4"
            if not os.path.exists(src):
                src = os.path.join(MEDIA, gid + ".gif")
                kind = "gif"
            if not os.path.exists(src):
                print("MISSING media", cid, mood, gid)
                continue
            w, h, sfps = src_probe(src)
            dst = os.path.join(outdir, mood + ".gif")
            res = convert(src, dst, w, h, sfps, trim)
            v = verify(dst)
            size = os.path.getsize(dst)
            rec = {
                "id": cid, "name_en": NAMES[cid][0], "name_ru": NAMES[cid][1], "group": "core" if cid in CORE else "expansion",
                "mood": mood, "file": f"{cid}/{mood}.gif", "source_page": c["itemurl"], "direct_url": c.get("mp4_url") or c.get("gif_url"),
                "direct_gif_url": c.get("gif_url"), "origin": "tenor", "tenor_id": gid,
                "description": desc, "characters_in_frame": [cid], "solo_ok": True, "style_ok": True,
                "kazusa_look": look,
                "duration_s": v["duration_s"], "fps": v["avg_fps"], "frames": v["frames"], "size_bytes": size,
                "size_kb": round(size / 1024), "dims": [v["width"], v["height"]], "loop": v["loop"], "animated": v["animated"],
                "source_media": kind, "source_dims": [w, h], "source_fps": round(sfps, 1),
                "trim": {"start": trim[0], "duration": trim[1]} if trim else None,
                "encode": {"fps": res[0], "colors": res[1], "bayer": res[2]} if res else None,
                "tenor_tags": c.get("tags", []), "tenor_user": c.get("user"),
                "notes": notes, "verified": bool(v["animated"] and 0.4 <= v["duration_s"] <= 4.3 and v["width"] == 256 and v["height"] == 256 and v["loop"] == 0 and size <= 2_200_000),
            }
            print(f"{cid:15s} {mood:12s} {gid:>20s} src {w}x{h}@{sfps:.1f} -> {v['frames']}f {v['duration_s']}s {v['avg_fps']}fps {round(size/1024)}KB enc={res[:3] if res else None} ok={rec['verified']}")
            items.append(rec)
    json.dump(items, open(os.path.join(RAW, "final_items.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("TOTAL", len(items), "verified", sum(1 for x in items if x["verified"]))


if __name__ == "__main__":
    main()
