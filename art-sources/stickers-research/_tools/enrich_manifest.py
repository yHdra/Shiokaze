# -*- coding: utf-8 -*-
import os, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
p = os.path.join(ROOT, "manifest.json")
m = json.load(open(p, encoding="utf-8"))

m["line_store_sets"] = [
    {"title": "ウマ娘 プリティーダービー 第1レース", "product_id": "25501", "page_url": "https://store.line.me/stickershop/product/25501/ja",
     "cover_file": "_line-store-covers/race1_25501.png", "cover_url": "https://stickershop.line-scdn.net/stickershop/v1/product/25501/LINEStorePC/main.png?v=1",
     "stamps": 24, "note": "Голосовые LINE-версии in-game стикеров; на обложке — Спешл Уик (арт 100001). Официальные LINE-версии in-game стикеров (JP)."},
    {"title": "ウマ娘 プリティーダービー 第2レース", "product_id": "27775", "page_url": "https://store.line.me/stickershop/product/27775/ja",
     "cover_file": "_line-store-covers/race2_27775.png", "cover_url": "https://stickershop.line-scdn.net/stickershop/v1/product/27775/LINEStorePC/main.png?v=1",
     "stamps": 24, "note": "Продолжение голосовых LINE-версий in-game стикеров; на обложке — Огури Кап (арт 100007)."},
    {"title": "ウマ娘 プリティーダービー 第3レース", "product_id": "30682", "page_url": "https://store.line.me/stickershop/product/30682/ja",
     "cover_file": "_line-store-covers/race3_30682.png", "cover_url": "https://stickershop.line-scdn.net/stickershop/v1/product/30682/LINEStorePC/main.png?v=1",
     "stamps": 24, "note": "На обложке — блондинка '頑張ります!' (не из списка 26)."},
    {"title": "ウマ娘プリティーダービー Season3", "product_id": "30585", "page_url": "https://store.line.me/stickershop/product/30585/ja",
     "cover_file": "_line-store-covers/anime_s3_30585.png", "cover_url": "https://stickershop.line-scdn.net/stickershop/v1/product/30585/LINEStorePC/main.png?v=1",
     "stamps": None, "note": "Аниме Season 3; на обложке — Китасан Блэк ('明るく、楽しく、あたらしく！', не из списка 26)."},
    {"title": "ウマ娘プリティーダービー Season2", "product_id": "23915", "page_url": "https://store.line.me/stickershop/product/23915/ja",
     "cover_file": "_line-store-covers/anime_s2_23915.png", "cover_url": "https://stickershop.line-scdn.net/stickershop/v1/product/23915/LINEStorePC/main.png?v=1",
     "stamps": 40, "note": "Аниме Season 2, 40 стикеров; на обложке — Токай Тэйо (id 413197347, 'がんばる！'). Диапазон sticker id 413197334–413197373."},
    {"title": "TVアニメ『ウマ娘 プリティーダービー』", "product_id": "4032199", "page_url": "https://store.line.me/stickershop/product/4032199/ja",
     "cover_file": "_line-store-covers/anime_s1_4032199.png", "cover_url": "https://stickershop.line-scdn.net/stickershop/v1/product/4032199/LINEStorePC/main.png?v=1",
     "stamps": 40, "note": "Аниме Season 1, 40 чиби-стикеров; на обложке — Спешл Уик (id 61500318, 'はーい'). Диапазон sticker id 61500318–61500357. Именно из этого набора большинство чистых чиби-LINE стикеров (JP)."},
    {"title": "「ぱかチューブっ!」スタンプ", "product_id": "5161474", "page_url": "https://store.line.me/stickershop/product/5161474/ja",
     "cover_file": "_line-store-covers/pakatube_5161474.png", "cover_url": "https://stickershop.line-scdn.net/stickershop/v1/product/5161474/LINEStorePC/main.png?v=1",
     "stamps": 40, "note": "Официальный канал Paka Tube; на обложке — Голд Шип (id 101009846, 'ピース'). Почти все стикеры набора — Голд Шип в аниме-стиле с крупными телоппами (отклонены), кроме 61500321/61500350 из S1."},
]
m["line_store_note"] = ("Превью-листы на store.line.me отдаются только через JS и в нашем регионе/без входа не показываются (страница пишет 'не отображаются/не продаются'); "
                        "официальные обложки main.png (240x240) скачаны с LINE CDN. Индивидуальные LINE-стикеры взяты с официального LINE CDN "
                        "в максимальном качестве 2x: https://stickershop.line-scdn.net/stickershop/v1/sticker/<stickerId>/iphone/sticker@2x.png (370x320, прозрачный фон) — "
                        "stickerId совпадает с именем файла в секции LINE stamp на umamusu.wiki. Список наборов сверен по subestamp.com/tag/ウマ娘.")
m["sigstick"] = {
    "findings_file": "_sigstick/findings.json",
    "picked": 7,
    "review_pending": ["_review/_sigstick/_sigstick_doto_confused.png (Meisho Doto?, medium confidence)"],
    "note": "SigStick использован только как резерв: 7 официальных по арту чиби-стикеров (EN/JP), отсутствующих в вики-галереях, но качество ниже (170–190px, часть на белом фоне).",
}
m["shared_in_game"] = {
    "dir": "shared-in-game/", "manifest": "shared-in-game/manifest.json",
    "note": "ТОЛЬКО СПРАВОЧНЫЙ КАТАЛОГ. Не является общим пакетом для использования разными героинями: каждый стикер остаётся персональным стикером своей героини. См. docs/STICKERS-RESEARCH.md.",
}
json.dump(m, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("enriched; keys:", list(m.keys()))
