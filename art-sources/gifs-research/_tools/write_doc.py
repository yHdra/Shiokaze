"""Generate docs/GIFS-RESEARCH.md from manifest.json + audit stats."""
import os, sys, json

ROOT = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze\art-sources\gifs-research"
SHIO = r"C:\Users\Me\Documents\Codex\2026-12-27\https-kazusa-openrp-ai\outputs\Shiokaze"
DOC = os.path.join(SHIO, "docs", "GIFS-RESEARCH.md")
sys.path.insert(0, os.path.join(ROOT, "_tools"))
from shortlists import SHORTLISTS

man = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))
items = man["items"]
chars = json.load(open(os.path.join(SHIO, "data", "characters.json"), encoding="utf-8"))
chars_by = {c["id"]: c for c in chars}

NOTES = {
    "special_week": "4/4 solo; in-game 3D и аниме-кадр; всё чисто, без надписей.",
    "silence_suzuka": "`peace` — официальный 3D-рендер с коротким fade-переходом; `thinking` — пиксель-арт; `smile` подрезан с 8.3 с.",
    "oguri_cap": "Стиль Cinderella Gray (аниме) + один in-game кадр; все 4 чистые.",
    "tamamo_cross": "Cinderella Gray и 3D in-game; `laughing` подрезан с 6.0 с; `smile` — свитер «Umai».",
    "daitaku_helios": "3D in-game + аниме; `peace` — 3D-рендер с fade-переходом; `confident` на белом фоне.",
    "daiichi_ruby": "Аниме-кадр, chibi-волна и 3D `peace` (fade). Solo-материала мало: большинство GIF Руби в Tenor — пары с Гелиос.",
    "tm_opera_o": "3D in-game и аниме; все 4 solo, без текста.",
    "meisho_doto": "3D in-game; `hungry` — бургер с надутыми щёчками; все 4 solo.",
    "grass_wonder": "Аниме-кадр, in-game 3D и chibi-танец у джукбокса; `surprised` подрезан с 4.8 с.",
    "el_condor_pasa": "Только 2: у Пасы много мемов с текстом (Buenos Dias, «its futile», A huevo) и кадров с чужими руками/людьми — отклонены.",
    "tokai_teio": "2: `wave` и `dance` (подрезан с 4.8 с). Много кандидатов с мем-обрезками (кот, Леброн) и текстом — отклонены.",
    "mejiro_mcqueen": "2 аниме/3D-кадра + chibi-танец у джукбокса (подрезан с 5.6 с); `peace` (1.1 с) оставлен в резерве.",
    "mejiro_palmer": "2: `heart` (сердечко + подмигивание) и `wave`; подходящего solo-материала мало.",
    "gold_ship": "3: `happy` (подрезан с 4.4 с), `smug`, chibi-танец (подрезан с 4.3 с); `peace` (1.0 с) в резерве.",
    "hishi_amazon": "2: `peace` (3D, fade-переход) и `eating` (0.9 с, бургер); chibi-танец в резерве.",
    "symboli_rudolf": "2: `think` (подрезан с 6.7 с) и chibi-танец (подрезан с 4.5 с, исходник 204 px).",
    "air_groove": "2: `heart` (0.76 с) и `eating` (рамен). Кандидаты с котом-каракалом, фильтром «рыбьих глаз» и мем-обрезками отклонены.",
    "daiwa_scarlet": "2: `wave` и `pout` (цундэрэ). Два кандидата с искажением лица и смеющимся человеком в конце отклонены.",
    "vodka": "2: `smile` и `shy`; `confident`/`excited`/`heart` — в резерве.",
    "inari_one": "2: `smile` (0.9 с) и `wave` (подрезан с 4.1 с); chibi с подарком в резерве.",
    "winning_ticket": "2: `excited` (в футболке WIN и красной кепке) и `happy` (подрезан с 4.2 с); много текстовых мемов отклонено.",
    "nice_nature": "2: `smile` и `wave` (подрезан с 4.6 с); `shy`/`coffee`/`sleepy` в резерве.",
    "rice_shower": "3: `wave`, `smile` (рука на сердце) и `cheer`; `surprised` в резерве.",
    "haru_urara": "3: `smile`, `thumbsup`, chibi-танец у джукбокса; ещё много хороших chibi-вариантов в резерве.",
    "admira_vega": "2: `smile` (подрезан с 4.5 с) и `sleepy` (овечка в облачке мыслей); `side-eye`/`sad` в резерве.",
    "agnes_tachyon": "2: `smile` (спокойная улыбка крупным планом) и chibi в лабораторном халате.",
}

RESERVE = [
    ("special_week", "annoyed", "2428017145096781237", "хмурый/недовольный крупный план (аниме), 2.7 с"),
    ("special_week", "worried", "14576913273624941440", "взволнованный крупный план, 2.2 с"),
    ("silence_suzuka", "drink", "2700100752754880572", "пьёт воду через трубочку, 3.3 с"),
    ("oguri_cap", "confused", "11133084150861823273", "chibi с «???», 5.0 с (обрезать до 4 с)"),
    ("oguri_cap", "flustered", "8634391031511733379", "раскрасневшаяся, удивлённая, 2.6 с"),
    ("tamamo_cross", "sleepy", "5659630031631082844", "спит с эскимо у вентилятора, 6.0 с (обрезать)"),
    ("tamamo_cross", "surprised", "8289342489923800361", "удивление на улице, 2.6 с"),
    ("daitaku_helios", "surprised", "5761387434835145220", "удивлённое лицо, 2.2 с"),
    ("daitaku_helios", "love", "4603384861600662393", "руки у сердца, 1.5 с"),
    ("daiichi_ruby", "clap", "6950465565316008943", "уже взят как `clap`; резерв не нужен"),
    ("tm_opera_o", "shrug", "17247224860294438221", "пожимает плечами, 1.7 с"),
    ("tm_opera_o", "thumbs-up", "6576353912920094674", "большой палец вверх, 4.6 с (fade)"),
    ("grass_wonder", "smile", "8608202357635003503", "улыбка на концерте, 1.1 с"),
    ("mejiro_mcqueen", "peace", "14722955232744289246", "peace sign, 1.1 с"),
    ("gold_ship", "peace", "6272431221060759689", "peace sign, 1.0 с"),
    ("hishi_amazon", "chibi-dance", "1257235445155201487", "chibi-танец у джукбокса, 2.7 с"),
    ("symboli_rudolf", "confident", "3946860864282834433", "указывает вверх, 2.2 с"),
    ("air_groove", "wink", "7014463357417129691", "подмигивает, 1.1 с"),
    ("daiwa_scarlet", "shy", "7668109615082184507", "смущённая, 2.1 с"),
    ("vodka", "confident", "11782099053471349674", "уверенная поза, 2.3 с"),
    ("vodka", "heart", "1382905054637115402", "сердечко руками, 1.2 с"),
    ("inari_one", "annoyed", "1968335259607162984", "«huh?» с сердитой гримасой, 1.1 с"),
    ("winning_ticket", "heart", "13679170624500008823", "сердечко руками, 1.2 с"),
    ("nice_nature", "shy", "6967484245090895472", "«awawawa», 5.9 с (обрезать)"),
    ("rice_shower", "surprised", "9044755062659420644", "испуганно-удивлённое лицо, 2.0 с"),
    ("haru_urara", "cheer", "2768515804267694042", "бежит с поднятыми руками, 5.7 с (обрезать)"),
    ("admira_vega", "side-eye", "3398036362013951739", "недоверчивый взгляд искоса, 1.1 с"),
    ("agnes_tachyon", "reading", "5482373500376017858", "читает книгу, 2.0 с"),
]

lines = []
A = lines.append

A("# GIF-реакции Shiokaze: исследование Tenor")
A("")
A("Дата: 2026-12-28. Зона: `art-sources/gifs-research/**` и этот файл (агент №6).")
A("Мир `world/`, `art-sources/stickers-research`, `art-sources/cache` и другие docs не изменялись.")
A("")
A("## 1. Итог")
A("")
A(f"- **Собрано: {man['totals']['gifs']} анимированных GIF** для всех **26** героинь (стартовая восьмёрка — по 4, остальные 18 — по 2–3).")
A(f"- Все {man['totals']['gifs']} — **256×256**, зациклены (`loop=0`), анимированы (≥ 6 кадров), длительность "
  f"{man['totals']['min_duration_s']}–{man['totals']['max_duration_s']} с (средняя {round(sum(i['duration_s'] for i in items)/len(items), 2)} с), "
  f"вес {man['totals']['min_kb']}–{man['totals']['max_kb']} КБ (средний {round(sum(i['size_kb'] for i in items)/len(items))} КБ, суммарно {man['totals']['total_mb']} МБ).")
A("- **Только solo**: в каждом GIF в кадре только сама героиня (`characters_in_frame == [id]`, `solo_ok: true`); групповых, парных и «соседских» GIF в папках героинь нет.")
A("- Источник всех 73 GIF — **Tenor** (открытые страницы поиска и просмотра, без API-ключа): исходный `mp4` оригинала (обычно 498 px по большей стороне) перекодирован в GIF через ffmpeg с собственной палитрой; для неквадратных исходников — вписывание в 256×256 с размытым фоном.")
A("- Визуальная проверка: сначала контактные листы первых кадров (1073 кандидата), затем анимированные «полосы» из 5 кадров по шорт-листу (319 кандидатов) и финальные листы по готовым GIF (`_final-sheets/final_0..7.jpg`).")
A("- Аудит (`_tools/audit.py`): 73 записи манифеста, 0 проблем (файлы на месте, 256×256, анимация, loop=0, 0.5–4.2 с, ≤ 2 МБ, лишних файлов в папках героинь нет, GIF вне папок героинь нет).")
A("")
A("Куда что положить (в этом исследовании — только кандидаты):")
A("")
A("```text")
A("art-sources/gifs-research/")
A("  manifest.json            # 73 принятых GIF: id, file, mood, description, kazusa_look, source_page, direct_url, origin=tenor, tenor_id,")
A("                           # characters_in_frame, solo_ok, style_ok, duration_s, fps, frames, size_bytes, dims, loop, trim, notes, verified")
A("  <id>/<mood>.gif          # 73 файла: 26 папок, только свои GIF (special_week/excited.gif, ...)")
A("  _final-sheets/final_*.jpg  # финальные листы для глазной проверки (по 4 кадра из каждого готового GIF)")
A("  _review/                 # пусто: сомнительных GIF в боевой набор не брали (см. §5)")
A("  _raw/search|search-кэш, cands/, sheets/, strips/, media/  # рабочий кэш и доказательства отбора")
A("  _tools/                  # gather.py, pipeline.py, sheets.py, stage_b.py, finalize.py, review_final.py, audit.py, ...")
A("```")
A("")
A("## 2. Как искали и отбирали")
A("")
A("1. **Сбор.** `gather.py` — 60 поисковых запросов Tenor (по 2–3 на героиню: `<name> umamusume`, `<name>`, варианты написания). "
  "Публичная страница `https://tenor.com/search/<запрос>-gifs` содержит `<script id=\"store-cache\" type=\"text/x-cache\">` с JSON: "
  "`id`, `itemurl` (страница GIF), `media_formats.{mp4,gif,webp,...}` (прямые ссылки, размеры, длительность), `tags`, `content_description`. "
  "API-ключ не использовался; ничего не покупалось и не обходилось.")
A("2. **Прямая ссылка.** Со страницы просмотра `https://tenor.com/view/<slug>-gif-<id>` прямые ссылки видны в `og:video` (mp4) и `og:image` (gif); "
  "в `store-cache` — полный набор форматов. В манифесте для каждого GIF сохранены `source_page` (страница Tenor), `direct_url` (использованный mp4 оригинала) и `direct_gif_url` (gif-версия Tenor).")
A("3. **Фильтр по метаданным.** `pipeline.py`: 1883 уникальных результата → 1073 кандидата в первом контактном листе "
  "(отброшены не-умамусумные, длинные > 9 с, с явными маркерами мемов/NSFW/групповых сцен в тегах и описании).")
A("4. **Первый глазной просмотр.** `sheets.py`: листы первых кадров по 48 кандидатов (`_raw/sheets/`), 26 героинь — 31 лист. Отобраны 319 кандидатов в шорт-лист (`_tools/shortlists.py`).")
A("5. **Проверка анимации.** `stage_b.py`: для шорт-листа скачаны оригинальные `mp4` и собраны полосы из 5 кадров по всей длительности (`_raw/strips/`). "
  "Это отсекло главную засаду Tenor — **GIF с «мем-хвостом»**: первые кадры чистые, а в конце вклеен кот, Леброн, Jerma, смеющийся человек или искажение лица "
  "(например, Огури `thinking`, Тэйо `smile`, Скарлет `eyes closed`, Голд Шип `wink`). Также отсеяны кадры, где в середине/конце появляется второй персонаж, рука, рыба перед лицом, текст на пол-кадра или «стрелка AWFUL».")
A("6. **Финальная сборка.** `finalize.py`: 73 отобранных `mp4` → обрезка при необходимости (19 GIF подрезаны до ≤ 4 с) → ffmpeg `palettegen/paletteuse` "
  "(12 fps / 200 цветов; 10 fps для исходников с низким fps; один GIF на 8 fps) → 256×256, `loop=0`. Для квадратных исходников — прямое масштабирование, "
  "для вытянутых — вписывание с размытым фоном. Затем `verify` (PIL: кадры, длительность, loop, размер) и финальные листы (`_final-sheets/`).")
A("7. **Аудит.** `audit.py` — независимая проверка манифеста и файлов (0 проблем).")
A("")
A("Почему не Giphy/official: Tenor дал достаточно solo-материала на всех 26 героинь, а официальные видео (аниме/YouTube) потребовали бы скачивания и монтажа; "
  "собственных анимированных GIF «из официального арта» (`made-from-official-art`) делать не понадобилось. При переносе в мир стоит помнить, что это пользовательские загрузки Tenor с кадрами из аниме/Cinderella Gray и фанатскими 3D-рендерами (© Cygames).")
A("")
A("## 3. Таблица по 26 героинам")
A("")
A("«Найдено» — уникальные результаты Tenor по запросам героини; «лист» — кандидаты на первом контактном листе; «шорт» — проверено полосами анимации; «принято» — GIF в `<id>/`.")
A("")
A("| # | id | Героиня | Группа | Найдено | Лист | Шорт | Принято | Эмоции (mood) | Σ КБ | Источник | Заметки |")
A("|---|---|---|---|---|---|---|---|---|---|---|---|")
for i, c in enumerate(chars, 1):
    cid = c["id"]
    cands = json.load(open(os.path.join(ROOT, "_raw", "cands", cid + ".json"), encoding="utf-8"))
    uniq = len(cands); sa = sum(1 for x in cands if x["stage_a"]); sh = len(SHORTLISTS[cid])
    gi = [x for x in items if x["id"] == cid]
    moods = ", ".join(x["mood"] for x in gi)
    kb = sum(x["size_kb"] for x in gi)
    grp = "старт" if c["group"] == "core" else "расш."
    A(f"| {i} | `{cid}` | {c['name_ru']} ({c['name_en']}) | {grp} | {uniq} | {sa} | {sh} | **{len(gi)}** | {moods} | {kb} | Tenor | {NOTES[cid]} |")
A("")
moods_all = {}
for x in items:
    moods_all.setdefault(x["mood"], []).append(x["id"])
A("Эмоции по всем 73 GIF: " + ", ".join(f"`{m}` ×{len(v)}" for m, v in sorted(moods_all.items(), key=lambda kv: (-len(kv[1]), kv[0]))) + ".")
A("")
A("## 4. Все принятые GIF")
A("")
A("Файлы — в `art-sources/gifs-research/<id>/<mood>.gif`; подробности (прямые ссылки, теги Tenor, параметры кодирования) — в `manifest.json`.")
A("")
for c in chars:
    cid = c["id"]
    gi = [x for x in items if x["id"] == cid]
    A(f"### {c['name_ru']} · `{cid}` ({len(gi)})")
    A("")
    A("| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |")
    A("|---|---|---|---|---|---|---|")
    for x in gi:
        A(f"| `{x['file']}` | `{x['mood']}` | {x['description']} | {x['duration_s']:.2f} | {x['frames']} / {x['fps']} | {x['size_kb']} | [{x['tenor_id']}]({x['source_page']}) |")
    A("")
A("## 5. Сомнительное, отклонённое и резерв")
A("")
A("**Что стоит знать о принятых GIF:**")
A("")
A("- **Fade-переход в `peace`-серии.** У `silence_suzuka/peace`, `daitaku_helios/peace`, `daiichi_ruby/peace`, `hishi_amazon/peace` в середине есть короткий плавный переход через затемнение между двумя ракурсами официального 3D-рендера (это особенность исходных GIF Tenor из серии «peace out»). Это не битый кадр; если такой переход не нравится — можно вырезать только вторую половину (крупный план с peace sign) или заменить резервом.")
A("- **Пиксель-арт.** `silence_suzuka/thinking` — пиксельная стилизация (милая, solo, 4.5 с → 4.0 с). Если нужен строго «аниме»-стиль, это единственный такой GIF в наборе.")
A("- **Chibi-танец у джукбокса** (`grass_wonder`, `mejiro_mcqueen`, `gold_ship`, `symboli_rudolf`, `haru_urara`) — популярный в Tenor цикл 3D-чиби-анимаций; чисто, мило, solo, но стиль отличается от официального арта. У `symboli_rudolf/chibi-dance` исходник всего 204×204 (апскейл до 256).")
A("- **Разные исходники в одном наборе:** аниме-кадры (Cinderella Gray, 2–3 сезон), 3D in-game сцены и фанатские 3D-ренды/чиби. Это нормально для реакций, но `look` в Kazusa должен описывать именно то, что видно.")
A("- **Подрезанные GIF (19 шт.)** — в манифесте есть поле `trim` (`start`, `duration`), в `notes` — исходная длительность.")
A("- **`_review/` пуст:** спорные по личности героини или solo-составу кандидаты в набор не попали (все спорные кадры отсеяны ещё на полосах).")
A("")
A("**Типичные причины отклонения (примеры, чтобы не наступить снова):**")
A("")
A("- мем-хвост в конце GIF: `oguri_cap` thinking (кот), `daiichi_ruby` thinking (смеющийся человек + искажение лица), `tokai_teio` smile (кот, Леброн), `daiwa_scarlet` (искажение лица + человек), `gold_ship` (Jerma), `air_groove` eating-рамен (каракал), `oguri_cap` 2.6–3.0 с (кот);")
A("- текст/подписи на пол-кадра: «AWFUL» со стрелкой, «its futile», «Buenos Dias», «OMG BRUH», «It's X Tuesday», «live reaction» и т. п.;")
A("- второй персонаж в кадре: пары Руби+Гелиос, Хиши + другая девушка, Огури на руках у другой героини, групповые «picmix»;")
A("- странное/пошлое/страшное: fnaf-скример Спешл Уик, «chud/burning»-эдиты, купальники/бикини, рожицы с искажениями;")
A("- низкое разрешение/качество: чиби-циклы у Спешл Уик 132–240 px (джукбокс), 150×150 у Огури, 164×164 у Веги.")
A("")
A("**Резерв (проверены полосами, solo, но не вошли в 73 — можно дособрать тем же `finalize.py`):**")
A("")
A("| id | mood | Tenor ID | Что на кадре |")
A("|---|---|---|---|")
for cid, mood, gid, desc in RESERVE:
    if "резерв не нужен" in desc:
        continue
    A(f"| `{cid}` | `{mood}` | `{gid}` | {desc} |")
A("")
A("## 6. Как встраивать в Kazusa (инструкция для следующего шага)")
A("")
A("1. **Файлы.** Скопировать принятый GIF в `world/shiokaze/workspaces/<id>/stickers/gif-<mood>.gif` (имя = `gif-` + mood из манифеста). "
  "Например: `workspaces/special_week/stickers/gif-excited.gif`, `workspaces/oguri_cap/stickers/gif-hungry.gif`.")
A("2. **`stickers.json`.** В `workspaces/<id>/stickers/stickers.json` добавить запись `\"gif-<mood>\": { \"look\": \"<kazusa_look>\" }` — готовые строки `kazusa_look` лежат в `manifest.json` у каждого GIF "
  "(шаблон: `animated GIF reaction: <Name> <что делает>`). Пример для Спешл Уик:")
A("")
A("```json")
A("{")
A("  \"stickers\": {")
A("    \"thanks\": { \"look\": \"thanks, beaming with eyes squeezed shut and both fists raised, saying 'Thank you!' with sparkles\" },")
A("    \"gif-excited\": { \"look\": \"animated GIF reaction: Special Week pumps her fist with a bright, beaming smile and bounces happily\" },")
A("    \"gif-smile\": { \"look\": \"animated GIF reaction: Special Week smiles with her eyes closed and hands clasped, hopping happily\" },")
A("    \"gif-wave\": { \"look\": \"animated GIF reaction: Special Week waves both hands excitedly with a big cheerful grin\" },")
A("    \"gif-hungry\": { \"look\": \"animated GIF reaction: Special Week happily digs into a meal with chopsticks, beaming over her food\" }")
A("  }")
A("}")
A("```")
A("")
A("3. **`outfits`.** Префикс `gif-` не объявлять в `outfits` (не привязывать к нарядам) — тогда стикер доступен героине всегда, как обычные настроения.")
A("4. **Движок.** Kazusa принимает `image/gif` и показывает такие стикеры в чате анимированно; 256×256 и ≤ 1.3 МБ на файл выбраны, чтобы не упираться в лимиты вложения и не тормозить чат (суммарно все 73 — 39.5 МБ).")
A("5. **Персональность.** В папке героини — только её GIF (`solo_ok: true`). Общего пака GIF нет; в `shared/` их класть не нужно. Если хочется общий справочник для инструментов — только в `art-sources/`.")
A("6. **Рекомендуемый способ переноса (когда придёт время):** небольшим скриптом из `manifest.json` — для каждой записи `items[]`: `copy(art-sources/gifs-research/<file>, world/shiokaze/workspaces/<id>/stickers/gif-<mood>.gif)` и `stickers.json[id].stickers[\"gif-<mood>\"] = { \"look\": kazusa_look }`. "
  "В рамках этого исследования `world/` не изменялся.")
A("7. **Если движок/UI не покажет GIF** (например, ограничение размера или превью): запасной вариант — взять из манифеста `direct_url` (mp4 Tenor) или перекодировать готовый GIF в WebP/MP4; исходники и `_tools/finalize.py` это позволяют.")
A("")
A("## 7. Рекомендации: что перенести в боевой набор")
A("")
core_items = [x for x in items if x["group"] == "core"]
exp_items = [x for x in items if x["group"] == "expansion"]
A(f"1. **В первую очередь — все {len(core_items)} GIF стартовой восьмёрки** (по 4 на героиню, {len(core_items)} файлов ≈ {sum(x['size_kb'] for x in core_items)/1024:.1f} МБ): это ядро мира, и наборы получились ровными:")
A("   - `special_week`: `excited`, `smile`, `wave`, `hungry` — самые «спешловские» и самые лёгкие (209–456 КБ).")
A("   - `oguri_cap`: `hungry`, `happy`, `sleepy`, `tea` — идеально под характер (вечно голодная, спокойная, чай).")
A("   - `meisho_doto`: `hungry`, `smile`, `wave`, `shy` — стеснительность и еда, без кринжа.")
A("   - `tm_opera_o`: `sleepy`, `thinking`, `laughing`, `wink` — королевский характер читается.")
A("   - `daitaku_helios`: `happy`, `confident`, `laugh`, `peace`; `daiichi_ruby`: `smile`, `wave`, `clap`, `peace`; `tamamo_cross`: `happy`, `laughing`, `shrug`, `smile`; `silence_suzuka`: `peace`, `smile`, `calm`, `thinking`.")
A(f"2. **Остальные 18 — по 2–3 GIF ({len(exp_items)} файлов ≈ {sum(x['size_kb'] for x in exp_items)/1024:.1f} МБ)**: тоже можно переносить целиком; если нужен минимальный шаг — начать с `grass_wonder`, `tokai_teio`, `mejiro_mcqueen`, `gold_ship`, `rice_shower`, `haru_urara`, `winning_ticket`, `admira_vega`, `agnes_tachyon` (там самые выразительные наборы).")
A("3. **Резерв** (§5) добирать точечно: например, `special_week/annoyed` и `worried`, `oguri_cap/confused`, `daiwa_scarlet/shy`, `admira_vega/side-eye`, `inari_one/annoyed` — если захочется больше эмоций сверх 73.")
A("4. **Чего не делать:** не смешивать наборы (GIF другой героини в папку не класть), не брать отклонённых кандидатов с мем-хвостами/текстом, не добавлять `gif-` в `outfits`.")
A("")
A("## 8. Воспроизводимость")
A("")
A("```text")
A("py _tools/gather.py                 # поисковые страницы Tenor -> _raw/search/*.json")
A("py _tools/pipeline.py               # кандидаты и метаданные -> _raw/cands/*.json")
A("py _tools/sheets.py <id...>         # контактные листы первых кадров -> _raw/sheets/")
A("py _tools/stage_b.py <id...>        # mp4 + полосы из 5 кадров -> _raw/strips/")
A("py _tools/finalize.py               # сборка 256x256 GIF -> <id>/<mood>.gif + _raw/final_items.json")
A("py _tools/review_final.py           # manifest.json + _final-sheets/")
A("py _tools/audit.py                  # независимая проверка (0 проблем)")
A("```")
A("")
A("- `_tools/shortlists.py` — шорт-лист по номерам полос; `_tools/final_picks.py` — финальный выбор (mood, № полосы, описание, `kazusa_look`, обрезка, заметки).")
A("- `_raw/search/` (60 JSON), `_raw/cands/` (26 JSON), `_raw/sheets/` (31 лист), `_raw/strips/` (51 лист), `_raw/media/` (319 исходных mp4) сохранены для перепроверки; тяжёлые кэши предпросмотров и кадров удалены.")
A("- Итоговые цифры: 1883 уникальных кандидата → 1073 на первом листе → 319 в шорт-листе → 73 принято; все 73 — Tenor, mp4-оригиналы; 53 GIF на 12 fps / 200 цветов, 19 — на 10 fps, 1 — на 8 fps.")
A("")

open(DOC, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
print("written", DOC, len(lines), "lines")
