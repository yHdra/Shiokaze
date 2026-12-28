> Обновление 1.1. Все 73 выбранные GIF уже лежат в личных наборах мира. Их поддерживают Kazusa и обновлённый адаптер Discord. Ниже сохранён отчёт этапа отбора.

# GIF-реакции Shiokaze: исследование Tenor

Дата: 2026-12-28. Зона: `art-sources/gifs-research/**` и этот файл (агент №6).
Мир `world/`, `art-sources/stickers-research`, `art-sources/cache` и другие docs не изменялись.

## 1. Итог

- **Собрано: 73 анимированных GIF** для всех **26** героинь (стартовая восьмёрка — по 4, остальные 18 — по 2–3).
- Все 73 — **256×256**, зациклены (`loop=0`), анимированы (≥ 6 кадров), длительность 0.76–4.0 с (средняя 2.61 с), вес 107–1255 КБ (средний 554 КБ, суммарно 39.53 МБ).
- **Только solo**: в каждом GIF в кадре только сама героиня (`characters_in_frame == [id]`, `solo_ok: true`); групповых, парных и «соседских» GIF в папках героинь нет.
- Источник всех 73 GIF — **Tenor** (открытые страницы поиска и просмотра, без API-ключа): исходный `mp4` оригинала (обычно 498 px по большей стороне) перекодирован в GIF через ffmpeg с собственной палитрой; для неквадратных исходников — вписывание в 256×256 с размытым фоном.
- Визуальная проверка: сначала контактные листы первых кадров (1073 кандидата), затем анимированные «полосы» из 5 кадров по шорт-листу (319 кандидатов) и финальные листы по готовым GIF (`_final-sheets/final_0..7.jpg`).
- Аудит (`_tools/audit.py`): 73 записи манифеста, 0 проблем (файлы на месте, 256×256, анимация, loop=0, 0.5–4.2 с, ≤ 2 МБ, лишних файлов в папках героинь нет, GIF вне папок героинь нет).

Куда что положить (в этом исследовании — только кандидаты):

```text
art-sources/gifs-research/
  manifest.json            # 73 принятых GIF: id, file, mood, description, kazusa_look, source_page, direct_url, origin=tenor, tenor_id,
                           # characters_in_frame, solo_ok, style_ok, duration_s, fps, frames, size_bytes, dims, loop, trim, notes, verified
  <id>/<mood>.gif          # 73 файла: 26 папок, только свои GIF (special_week/excited.gif, ...)
  _final-sheets/final_*.jpg  # финальные листы для глазной проверки (по 4 кадра из каждого готового GIF)
  _review/                 # пусто: сомнительных GIF в боевой набор не брали (см. §5)
  _raw/search|search-кэш, cands/, sheets/, strips/, media/  # рабочий кэш и доказательства отбора
  _tools/                  # gather.py, pipeline.py, sheets.py, stage_b.py, finalize.py, review_final.py, audit.py, ...
```

## 2. Как искали и отбирали

1. **Сбор.** `gather.py` — 60 поисковых запросов Tenor (по 2–3 на героиню: `<name> umamusume`, `<name>`, варианты написания). Публичная страница `https://tenor.com/search/<запрос>-gifs` содержит `<script id="store-cache" type="text/x-cache">` с JSON: `id`, `itemurl` (страница GIF), `media_formats.{mp4,gif,webp,...}` (прямые ссылки, размеры, длительность), `tags`, `content_description`. API-ключ не использовался; ничего не покупалось и не обходилось.
2. **Прямая ссылка.** Со страницы просмотра `https://tenor.com/view/<slug>-gif-<id>` прямые ссылки видны в `og:video` (mp4) и `og:image` (gif); в `store-cache` — полный набор форматов. В манифесте для каждого GIF сохранены `source_page` (страница Tenor), `direct_url` (использованный mp4 оригинала) и `direct_gif_url` (gif-версия Tenor).
3. **Фильтр по метаданным.** `pipeline.py`: 1883 уникальных результата → 1073 кандидата в первом контактном листе (отброшены не-умамусумные, длинные > 9 с, с явными маркерами мемов/NSFW/групповых сцен в тегах и описании).
4. **Первый глазной просмотр.** `sheets.py`: листы первых кадров по 48 кандидатов (`_raw/sheets/`), 26 героинь — 31 лист. Отобраны 319 кандидатов в шорт-лист (`_tools/shortlists.py`).
5. **Проверка анимации.** `stage_b.py`: для шорт-листа скачаны оригинальные `mp4` и собраны полосы из 5 кадров по всей длительности (`_raw/strips/`). Это отсекло главную засаду Tenor — **GIF с «мем-хвостом»**: первые кадры чистые, а в конце вклеен кот, Леброн, Jerma, смеющийся человек или искажение лица (например, Огури `thinking`, Тэйо `smile`, Скарлет `eyes closed`, Голд Шип `wink`). Также отсеяны кадры, где в середине/конце появляется второй персонаж, рука, рыба перед лицом, текст на пол-кадра или «стрелка AWFUL».
6. **Финальная сборка.** `finalize.py`: 73 отобранных `mp4` → обрезка при необходимости (19 GIF подрезаны до ≤ 4 с) → ffmpeg `palettegen/paletteuse` (12 fps / 200 цветов; 10 fps для исходников с низким fps; один GIF на 8 fps) → 256×256, `loop=0`. Для квадратных исходников — прямое масштабирование, для вытянутых — вписывание с размытым фоном. Затем `verify` (PIL: кадры, длительность, loop, размер) и финальные листы (`_final-sheets/`).
7. **Аудит.** `audit.py` — независимая проверка манифеста и файлов (0 проблем).

Почему не Giphy/official: Tenor дал достаточно solo-материала на всех 26 героинь, а официальные видео (аниме/YouTube) потребовали бы скачивания и монтажа; собственных анимированных GIF «из официального арта» (`made-from-official-art`) делать не понадобилось. При переносе в мир стоит помнить, что это пользовательские загрузки Tenor с кадрами из аниме/Cinderella Gray и фанатскими 3D-рендерами (© Cygames).

## 3. Таблица по 26 героинам

«Найдено» — уникальные результаты Tenor по запросам героини; «лист» — кандидаты на первом контактном листе; «шорт» — проверено полосами анимации; «принято» — GIF в `<id>/`.

| # | id | Героиня | Группа | Найдено | Лист | Шорт | Принято | Эмоции (mood) | Σ КБ | Источник | Заметки |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `special_week` | Спешл Уик (Special Week) | старт | 78 | 44 | 13 | **4** | excited, smile, wave, hungry | 1330 | Tenor | 4/4 solo; in-game 3D и аниме-кадр; всё чисто, без надписей. |
| 2 | `silence_suzuka` | Сайленс Сузука (Silence Suzuka) | старт | 81 | 47 | 12 | **4** | peace, smile, calm, thinking | 3302 | Tenor | `peace` — официальный 3D-рендер с коротким fade-переходом; `thinking` — пиксель-арт; `smile` подрезан с 8.3 с. |
| 3 | `oguri_cap` | Огури Кап (Oguri Cap) | старт | 79 | 52 | 15 | **4** | hungry, happy, sleepy, tea | 814 | Tenor | Стиль Cinderella Gray (аниме) + один in-game кадр; все 4 чистые. |
| 4 | `tamamo_cross` | Тамамо Кросс (Tamamo Cross) | старт | 77 | 44 | 12 | **4** | happy, laughing, shrug, smile | 2834 | Tenor | Cinderella Gray и 3D in-game; `laughing` подрезан с 6.0 с; `smile` — свитер «Umai». |
| 5 | `daitaku_helios` | Дайтаку Гелиос (Daitaku Helios) | старт | 82 | 55 | 12 | **4** | happy, confident, laugh, peace | 2635 | Tenor | 3D in-game + аниме; `peace` — 3D-рендер с fade-переходом; `confident` на белом фоне. |
| 6 | `daiichi_ruby` | Дайичи Руби (Daiichi Ruby) | старт | 59 | 21 | 8 | **4** | smile, wave, clap, peace | 2721 | Tenor | Аниме-кадр, chibi-волна и 3D `peace` (fade). Solo-материала мало: большинство GIF Руби в Tenor — пары с Гелиос. |
| 7 | `tm_opera_o` | Т.М. Опера О (T.M. Opera O) | старт | 83 | 39 | 13 | **4** | sleepy, thinking, laughing, wink | 1946 | Tenor | 3D in-game и аниме; все 4 solo, без текста. |
| 8 | `meisho_doto` | Мэйшо Дото (Meisho Doto) | старт | 93 | 40 | 12 | **4** | hungry, smile, wave, shy | 1518 | Tenor | 3D in-game; `hungry` — бургер с надутыми щёчками; все 4 solo. |
| 9 | `grass_wonder` | Грасс Вондер (Grass Wonder) | расш. | 72 | 39 | 10 | **3** | excited, surprised, chibi-dance | 806 | Tenor | Аниме-кадр, in-game 3D и chibi-танец у джукбокса; `surprised` подрезан с 4.8 с. |
| 10 | `el_condor_pasa` | Эль Кондор Паса (El Condor Pasa) | расш. | 81 | 42 | 12 | **2** | surprised, dance | 961 | Tenor | Только 2: у Пасы много мемов с текстом (Buenos Dias, «its futile», A huevo) и кадров с чужими руками/людьми — отклонены. |
| 11 | `tokai_teio` | Токай Тэйо (Tokai Teio) | расш. | 70 | 40 | 12 | **2** | wave, dance | 1148 | Tenor | 2: `wave` и `dance` (подрезан с 4.8 с). Много кандидатов с мем-обрезками (кот, Леброн) и текстом — отклонены. |
| 12 | `mejiro_mcqueen` | Меджиро Маккуин (Mejiro McQueen) | расш. | 63 | 35 | 11 | **3** | wave, shy, chibi-dance | 2027 | Tenor | 2 аниме/3D-кадра + chibi-танец у джукбокса (подрезан с 5.6 с); `peace` (1.1 с) оставлен в резерве. |
| 13 | `mejiro_palmer` | Меджиро Палмер (Mejiro Palmer) | расш. | 63 | 22 | 12 | **2** | heart, wave | 1377 | Tenor | 2: `heart` (сердечко + подмигивание) и `wave`; подходящего solo-материала мало. |
| 14 | `gold_ship` | Голд Шип (Gold Ship) | расш. | 69 | 36 | 11 | **3** | happy, smug, chibi-dance | 2632 | Tenor | 3: `happy` (подрезан с 4.4 с), `smug`, chibi-танец (подрезан с 4.3 с); `peace` (1.0 с) в резерве. |
| 15 | `hishi_amazon` | Хиши Амазон (Hishi Amazon) | расш. | 59 | 37 | 12 | **2** | peace, eating | 1409 | Tenor | 2: `peace` (3D, fade-переход) и `eating` (0.9 с, бургер); chibi-танец в резерве. |
| 16 | `symboli_rudolf` | Симболи Рудольф (Symboli Rudolf) | расш. | 74 | 34 | 11 | **2** | think, chibi-dance | 2287 | Tenor | 2: `think` (подрезан с 6.7 с) и chibi-танец (подрезан с 4.5 с, исходник 204 px). |
| 17 | `air_groove` | Эйр Грув (Air Groove) | расш. | 65 | 39 | 13 | **2** | heart, eating | 349 | Tenor | 2: `heart` (0.76 с) и `eating` (рамен). Кандидаты с котом-каракалом, фильтром «рыбьих глаз» и мем-обрезками отклонены. |
| 18 | `daiwa_scarlet` | Дайва Скарлет (Daiwa Scarlet) | расш. | 72 | 35 | 12 | **2** | wave, pout | 1166 | Tenor | 2: `wave` и `pout` (цундэрэ). Два кандидата с искажением лица и смеющимся человеком в конце отклонены. |
| 19 | `vodka` | Водка (Vodka) | расш. | 60 | 37 | 12 | **2** | smile, shy | 507 | Tenor | 2: `smile` и `shy`; `confident`/`excited`/`heart` — в резерве. |
| 20 | `inari_one` | Инари Ван (Inari One) | расш. | 61 | 40 | 13 | **2** | smile, wave | 1376 | Tenor | 2: `smile` (0.9 с) и `wave` (подрезан с 4.1 с); chibi с подарком в резерве. |
| 21 | `winning_ticket` | Уининг Тикет (Winning Ticket) | расш. | 66 | 47 | 13 | **2** | excited, happy | 1655 | Tenor | 2: `excited` (в футболке WIN и красной кепке) и `happy` (подрезан с 4.2 с); много текстовых мемов отклонено. |
| 22 | `nice_nature` | Найс Нейчур (Nice Nature) | расш. | 71 | 45 | 14 | **2** | smile, wave | 1168 | Tenor | 2: `smile` и `wave` (подрезан с 4.6 с); `shy`/`coffee`/`sleepy` в резерве. |
| 23 | `rice_shower` | Райс Шауэр (Rice Shower) | расш. | 69 | 44 | 13 | **3** | wave, smile, cheer | 1322 | Tenor | 3: `wave`, `smile` (рука на сердце) и `cheer`; `surprised` в резерве. |
| 24 | `haru_urara` | Хару Урара (Haru Urara) | расш. | 88 | 53 | 16 | **3** | smile, thumbsup, chibi-dance | 1174 | Tenor | 3: `smile`, `thumbsup`, chibi-танец у джукбокса; ещё много хороших chibi-вариантов в резерве. |
| 25 | `admira_vega` | Адмайр Вега (Admire Vega) | расш. | 68 | 53 | 14 | **2** | smile, sleepy | 1089 | Tenor | 2: `smile` (подрезан с 4.5 с) и `sleepy` (овечка в облачке мыслей); `side-eye`/`sad` в резерве. |
| 26 | `agnes_tachyon` | Агнес Тахион (Agnes Tachyon) | расш. | 80 | 53 | 11 | **2** | smile, chibi | 921 | Tenor | 2: `smile` (спокойная улыбка крупным планом) и chibi в лабораторном халате. |

Эмоции по всем 73 GIF: `smile` ×12, `wave` ×10, `chibi-dance` ×5, `happy` ×5, `peace` ×4, `excited` ×3, `hungry` ×3, `shy` ×3, `sleepy` ×3, `dance` ×2, `eating` ×2, `heart` ×2, `laughing` ×2, `surprised` ×2, `thinking` ×2, `calm` ×1, `cheer` ×1, `chibi` ×1, `clap` ×1, `confident` ×1, `laugh` ×1, `pout` ×1, `shrug` ×1, `smug` ×1, `tea` ×1, `think` ×1, `thumbsup` ×1, `wink` ×1.

## 4. Все принятые GIF

Файлы — в `art-sources/gifs-research/<id>/<mood>.gif`; подробности (прямые ссылки, теги Tenor, параметры кодирования) — в `manifest.json`.

### Спешл Уик · `special_week` (4)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `special_week/excited.gif` | `excited` | pumps her fist with a bright smile, bouncing happily (in-game cafeteria scene) | 1.41 | 17 / 12.1 | 456 | [16658376233446441644](https://tenor.com/view/uma-musume-pretty-derby-umamusume-special-week-happy-gif-16658376233446441644) |
| `special_week/smile.gif` | `smile` | smiles brightly with eyes closed and hands clasped, hopping in place | 1.41 | 17 / 12.1 | 403 | [3976932839472280417](https://tenor.com/view/uma-musume-uma-musume-pretty-derby-jumping-spe-special-week-gif-3976932839472280417) |
| `special_week/wave.gif` | `wave` | waves both hands excitedly, eyes squeezed shut in a cheerful grin (red-and-white tracksuit) | 1.08 | 13 / 12.0 | 262 | [10109990634365544458](https://tenor.com/view/uma-musume-special-week-waving-hands-yelling-gif-10109990634365544458) |
| `special_week/hungry.gif` | `hungry` | happily eats a big bite with chopsticks, eyes shining over a tray of food | 1.20 | 12 / 10.0 | 209 | [11014136059384502361](https://tenor.com/view/uma-musume-special-week-gif-26996861) |

### Сайленс Сузука · `silence_suzuka` (4)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `silence_suzuka/peace.gif` | `peace` | makes a peace sign under a clear blue sky with a calm smile (official 3D render; brief black transition frame) | 4.00 | 40 / 10.0 | 964 | [11162682440295459415](https://tenor.com/view/umamusume-uma-uma-musume-umamusume-meme-peace-gif-11162682440295459415) |
| `silence_suzuka/smile.gif` | `smile` | smiles gently and winks against a pink polka-dot background | 4.00 | 48 / 12.0 | 1233 | [7559835770107053944](https://tenor.com/view/uma-musume-silence-suzuka-cute-winking-swaying-gif-7559835770107053944) |
| `silence_suzuka/calm.gif` | `calm` | calm close-up, blinking slowly with a composed, quiet gaze | 3.50 | 35 / 10.0 | 107 | [17655827189392794219](https://tenor.com/view/silence-suzuka-gif-17655827189392794219) |
| `silence_suzuka/thinking.gif` | `thinking` | pixel-art Suzuka rests her chin on her hand, thinking (pixel-art style) | 4.00 | 48 / 12.0 | 998 | [9791542477318052108](https://tenor.com/view/umamusume-silence-suzuka-umaviewer-shulldreamer-gif-9791542477318052108) |

### Огури Кап · `oguri_cap` (4)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `oguri_cap/hungry.gif` | `hungry` | eats with puffed cheeks and starry eyes, savoring every bite (Cinderella Gray) | 2.16 | 26 / 12.0 | 135 | [16060731915886780886](https://tenor.com/view/uma-musume-oguri-cap-eating-anime-cheeks-gif-16060731915886780886) |
| `oguri_cap/happy.gif` | `happy` | warm, gentle smile in golden light (Cinderella Gray) | 1.91 | 23 / 12.0 | 124 | [4234175096537380299](https://tenor.com/view/oguri-cap-oguri-cute-happy-uma-musume-gif-4234175096537380299) |
| `oguri_cap/sleepy.gif` | `sleepy` | sits up in bed, sleepy-eyed and groggy, just waking up | 1.50 | 18 / 12.0 | 143 | [897563903555834598](https://tenor.com/view/sleepy-uma-musume-oguri-cap-waking-up-cinderella-gray-gif-897563903555834598) |
| `oguri_cap/tea.gif` | `tea` | holds a cup of tea with both hands, calm and content | 3.66 | 44 / 12.0 | 412 | [2788269171590986961](https://tenor.com/view/oguri-cap-oguri-cap-gs-ep7-gif-2788269171590986961) |

### Тамамо Кросс · `tamamo_cross` (4)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `tamamo_cross/happy.gif` | `happy` | beams over a bowl of rice, then throws both hands up in delight (3D in-game scene) | 1.66 | 20 / 12.0 | 485 | [16615579396360926091](https://tenor.com/view/uma-musume-tamamo-cross-gif-16615579396360926091) |
| `tamamo_cross/laughing.gif` | `laughing` | points and laughs heartily, eyes squeezed shut with joy (Cinderella Gray) | 3.80 | 38 / 10.0 | 1255 | [9951131916429600313](https://tenor.com/view/tamamo-cross-tamamo-uma-umamusume-uma-musume-gif-9951131916429600313) |
| `tamamo_cross/shrug.gif` | `shrug` | shrugs with her palms up and a carefree grin | 2.91 | 35 / 12.0 | 489 | [10601137585754756523](https://tenor.com/view/umamusume-uma-musume-tamamo-cross-shrug-tamamo-gif-10601137585754756523) |
| `tamamo_cross/smile.gif` | `smile` | walks through town in her 'Umai' sweater, turning with a bright smile | 3.60 | 36 / 10.0 | 605 | [13169793450090049517](https://tenor.com/view/tamamo-cross-umamusume-uma-musume-%E3%82%BF%E3%83%9E%E3%83%A2%E3%82%AF%E3%83%AD%E3%82%B9-%E3%82%A6%E3%83%9E%E5%A8%98-gif-13169793450090049517) |

### Дайтаку Гелиос · `daitaku_helios` (4)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `daitaku_helios/happy.gif` | `happy` | bobs and dances in place with a big gyaru grin (in-game scene) | 1.66 | 20 / 12.0 | 618 | [6893817429869609677](https://tenor.com/view/daitaku-helios-umamusume-bounce-happy-dance-gif-6893817429869609677) |
| `daitaku_helios/confident.gif` | `confident` | stands with hands on her hips and a confident, cheeky smile (white background) | 1.58 | 19 / 12.0 | 299 | [3464731491912373770](https://tenor.com/view/daitaku-helios-uma-musume-helios-gif-3464731491912373770) |
| `daitaku_helios/laugh.gif` | `laugh` | hands on hips, then bursts into a hearty laugh on the track | 2.50 | 30 / 12.0 | 475 | [5809514854771290831](https://tenor.com/view/laugh-daitaku-helios-uma-musume-umamusume-umamusume-pretty-derby-gif-5809514854771290831) |
| `daitaku_helios/peace.gif` | `peace` | flashes a peace sign under a blue sky (official 3D render; brief black transition frame) | 4.00 | 40 / 10.0 | 1243 | [12176906249534023295](https://tenor.com/view/helios-daitaku-daitaku-helios-umamusume-uma-gif-12176906249534023295) |

### Дайичи Руби · `daiichi_ruby` (4)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `daiichi_ruby/smile.gif` | `smile` | sits on a bench, cupping her cheeks with a serene, eyes-closed smile | 1.00 | 12 / 12.0 | 267 | [13443664904008186212](https://tenor.com/view/daiichi-ruby-daiichi-ruby-uma-uma-musume-gif-13443664904008186212) |
| `daiichi_ruby/wave.gif` | `wave` | chibi Ruby turns around and waves cheerfully | 4.00 | 48 / 12.0 | 544 | [1751706165868852616](https://tenor.com/view/chibi-uma-musume-daiichi-ruby-waving-uma-musume-pretty-derby-gif-1751706165868852616) |
| `daiichi_ruby/clap.gif` | `clap` | close-up of Ruby clapping gracefully | 3.00 | 36 / 12.0 | 705 | [6950465565316008943](https://tenor.com/view/daiichi-ruby-%E6%8B%8D%E6%89%8B-clap-uma-musume-gif-6950465565316008943) |
| `daiichi_ruby/peace.gif` | `peace` | in her purple dress, flashes a peace sign under a blue sky (official 3D render; brief black transition frame) | 4.00 | 40 / 10.0 | 1205 | [898686771209067096](https://tenor.com/view/umamusume-uma-peace-peace-out-ruby-gif-898686771209067096) |

### Т.М. Опера О · `tm_opera_o` (4)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `tm_opera_o/sleepy.gif` | `sleepy` | eyes closed, dozing off with a serene face | 3.16 | 38 / 12.0 | 816 | [17760643427267435393](https://tenor.com/view/tm-opera-o-uma-musume-umamusume-sleeping-sleepy-gif-17760643427267435393) |
| `tm_opera_o/thinking.gif` | `thinking` | rests her chin on her hand, pondering deeply | 2.00 | 24 / 12.0 | 214 | [6107244633190187926](https://tenor.com/view/tm-opera-o-umamusume-uma-musume-thinking-think-gif-6107244633190187926) |
| `tm_opera_o/laughing.gif` | `laughing` | throws her head back in a hearty, royal laugh (red-and-white tracksuit) | 3.16 | 38 / 12.0 | 653 | [8578098772917498051](https://tenor.com/view/umamusume-tm-opera-o-uma-musume-tmoperao-laughing-gif-8578098772917498051) |
| `tm_opera_o/wink.gif` | `wink` | close-up wink and smile under stage lights | 1.08 | 13 / 12.0 | 263 | [16055715838949475330](https://tenor.com/view/tm-opera-o-tm-opera-o-looking-opera-o-umamusume-rynrynsignal-gif-16055715838949475330) |

### Мэйшо Дото · `meisho_doto` (4)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `meisho_doto/hungry.gif` | `hungry` | munches a burger with puffed cheeks, eyes wide and happy | 1.16 | 14 / 12.1 | 265 | [15853247888521262160](https://tenor.com/view/meisho-doto-gif-15853247888521262160) |
| `meisho_doto/smile.gif` | `smile` | close-up of Doto with sparkling eyes and a soft, hopeful smile | 2.41 | 29 / 12.0 | 289 | [1312300571312039534](https://tenor.com/view/meisho-doto-doto-uma-musume-umamusume-uma-gif-1312300571312039534) |
| `meisho_doto/wave.gif` | `wave` | waves hello in the classroom, shy and polite | 2.08 | 25 / 12.0 | 531 | [11158453935725948414](https://tenor.com/view/%E3%82%A6%E3%83%9E%E5%A8%98-uma-musume-meisho-doto-wave-%E3%83%A1%E3%82%A4%E3%82%B7%E3%83%A7%E3%82%A6%E3%83%89%E3%83%88%E3%82%A6-gif-11158453935725948414) |
| `meisho_doto/shy.gif` | `shy` | fidgets with her fingers, shy and nervous | 2.58 | 31 / 12.0 | 433 | [13054979086460785919](https://tenor.com/view/fingers-touching-uma-musume-uma-musume-pretty-derby-doto-meisho-doto-gif-13054979086460785919) |

### Грасс Вондер · `grass_wonder` (3)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `grass_wonder/excited.gif` | `excited` | eyes light up with excitement, hands clasped (anime scene) | 2.50 | 30 / 12.0 | 138 | [7029886955536584654](https://tenor.com/view/fanfare-grass-chan-grass-wonder-excited-umamusume-pretty-derby-gif-7029886955536584654) |
| `grass_wonder/surprised.gif` | `surprised` | covers her mouth with one hand, pleasantly surprised | 4.00 | 48 / 12.0 | 303 | [12215041451776168480](https://tenor.com/view/grass-wonder-uma-uma-musume-horsey-gif-12215041451776168480) |
| `grass_wonder/chibi-dance.gif` | `chibi-dance` | chibi Grass dances by a jukebox, eyes closed and smiling | 2.00 | 20 / 10.0 | 365 | [4358577198106207050](https://tenor.com/view/grass-wonder-uma-musume-umamusume-gif-4358577198106207050) |

### Эль Кондор Паса · `el_condor_pasa` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `el_condor_pasa/surprised.gif` | `surprised` | wide-eyed gasp behind her glasses, caught off guard | 1.83 | 22 / 12.0 | 362 | [1329426747827869360](https://tenor.com/view/el-condor-pasa-el-condor-pasa-uma-musume-uma-musume-umamusume-el-condor-pasa-umamusume-gif-1329426747827869360) |
| `el_condor_pasa/dance.gif` | `dance` | dances a lively flamenco-style step in her purple-and-white dress | 2.16 | 26 / 12.0 | 599 | [16937186637125773014](https://tenor.com/view/umamusume-dance-flamenco-el-condor-pasa-gif-16937186637125773014) |

### Токай Тэйо · `tokai_teio` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `tokai_teio/wave.gif` | `wave` | waves hello with a big grin in the classroom | 1.80 | 18 / 10.0 | 392 | [10102890118689058271](https://tenor.com/view/tokai-teio-uma-musume-wave-hi-hi-chat-gif-10102890118689058271) |
| `tokai_teio/dance.gif` | `dance` | dances an upbeat routine, full of energy (white background) | 4.00 | 48 / 12.0 | 756 | [7626840120675561813](https://tenor.com/view/tokai-teio-dance-uma-musume-teio-teio-teio-gif-7626840120675561813) |

### Меджиро Маккуин · `mejiro_mcqueen` (3)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `mejiro_mcqueen/wave.gif` | `wave` | waves politely with a gentle, refined smile | 2.08 | 25 / 12.0 | 449 | [14540425859279139047](https://tenor.com/view/uma-musume-mejiro-mcqueen-wave-smile-sweet-gif-14540425859279139047) |
| `mejiro_mcqueen/shy.gif` | `shy` | fidgets nervously, looking away with a shy, uneasy expression | 3.83 | 46 / 12.0 | 766 | [6065355614242873893](https://tenor.com/view/nervous-uma-umamusume-uma-musume-pretty-derby-mejiro-gif-6065355614242873893) |
| `mejiro_mcqueen/chibi-dance.gif` | `chibi-dance` | chibi McQueen sways and dances beside a jukebox | 4.00 | 48 / 12.0 | 812 | [3534507675287266535](https://tenor.com/view/uma-musume-mejiro-mcqueen-gif-23925364) |

### Меджиро Палмер · `mejiro_palmer` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `mejiro_palmer/heart.gif` | `heart` | makes a heart with her fingers and winks in her red jacket | 1.08 | 13 / 12.0 | 426 | [3274309761383726710](https://tenor.com/view/mejiro-palmer-pamachin-umamusume-wink-gif-3274309761383726710) |
| `mejiro_palmer/wave.gif` | `wave` | smiles and waves from a green-rimmed frame | 3.16 | 38 / 12.0 | 951 | [17146212868279751472](https://tenor.com/view/uma-musume-mejiro-palmer-waving-mejiro-palmer-gif-17146212868279751472) |

### Голд Шип · `gold_ship` (3)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `gold_ship/happy.gif` | `happy` | smiles brightly with eyes closed, swaying happily | 4.00 | 48 / 12.0 | 780 | [5303569921182286113](https://tenor.com/view/golshi-gold-ship-horse-uma-umamusume-gif-5303569921182286113) |
| `gold_ship/smug.gif` | `smug` | smirks with a finger to her lips, scheming and smug | 3.90 | 39 / 10.0 | 1049 | [399282898089052067](https://tenor.com/view/uma-musume-umamusume-uma-musume-pretty-derby-umamusumeprettyderby-goldship-gif-399282898089052067) |
| `gold_ship/chibi-dance.gif` | `chibi-dance` | chibi Gold Ship dances beside a jukebox | 4.00 | 48 / 12.0 | 803 | [8107532327957041509](https://tenor.com/view/gold-ship-gold-ship-dance-umamusume-dance-golshi-gold-ship-jukebox-gif-8107532327957041509) |

### Хиши Амазон · `hishi_amazon` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `hishi_amazon/peace.gif` | `peace` | flashes a confident peace sign under a blue sky (official 3D render; brief black transition frame) | 4.00 | 40 / 10.0 | 1122 | [16474189618093942250](https://tenor.com/view/hishi-amazon-hishi-amazon-hishiama-peace-gif-16474189618093942250) |
| `hishi_amazon/eating.gif` | `eating` | takes a big bite of a burger, looking pleased | 0.91 | 11 / 12.1 | 287 | [9976263535315578407](https://tenor.com/view/hishi-amazon-hishiama-uma-musume-gif-9976263535315578407) |

### Симболи Рудольф · `symboli_rudolf` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `symboli_rudolf/think.gif` | `think` | hand on chin, eyes closed, nodding thoughtfully ('mhm') | 3.83 | 46 / 12.0 | 1255 | [5555082041111088008](https://tenor.com/view/uma-musume-symboli-rudolf-ok-uh-huh-mhm-gif-5555082041111088008) |
| `symboli_rudolf/chibi-dance.gif` | `chibi-dance` | chibi Rudolf dances cheerfully beside a jukebox | 4.00 | 48 / 12.0 | 1032 | [5773461104151647778](https://tenor.com/view/umamusume-symboli-rudolf-uma-musume-umamusume-rudolf-umamusume-emperor-gif-5773461104151647778) |

### Эйр Грув · `air_groove` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `air_groove/heart.gif` | `heart` | forms a heart with her hands and smiles warmly | 0.76 | 6 / 7.9 | 175 | [1924577162842507104](https://tenor.com/view/air-groove-umamusume-uma-musume-pretty-derby-air-groove-uma-gif-1924577162842507104) |
| `air_groove/eating.gif` | `eating` | eats a bowl of ramen with chopsticks, eyes closed in satisfaction | 1.20 | 12 / 10.0 | 174 | [14365809525259692831](https://tenor.com/view/air-groove-uma-musume-gif-26959919) |

### Дайва Скарлет · `daiwa_scarlet` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `daiwa_scarlet/wave.gif` | `wave` | waves energetically with a bright, confident smile | 1.66 | 20 / 12.0 | 658 | [7197676998088435513](https://tenor.com/view/uma-musume-dance-daiwa-scarlet-gif-7197676998088435513) |
| `daiwa_scarlet/pout.gif` | `pout` | pouts and complains, classic tsundere frown | 2.08 | 25 / 12.0 | 508 | [15429467066174935218](https://tenor.com/view/daiwa-scarlet-umamusume-tsundere-gif-15429467066174935218) |

### Водка · `vodka` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `vodka/smile.gif` | `smile` | smiles warmly on the track, adjusting her collar | 1.40 | 14 / 10.0 | 228 | [3115620428356863182](https://tenor.com/view/vodka-uma-musume-umamusume-pretty-derby-horse-racing-gif-3115620428356863182) |
| `vodka/shy.gif` | `shy` | touches her hair and glances away, flustered and shy | 1.50 | 15 / 10.0 | 279 | [11438593255260155158](https://tenor.com/view/vodka-uma-musume-umamusume-pretty-derby-horse-racing-gif-11438593255260155158) |

### Инари Ван · `inari_one` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `inari_one/smile.gif` | `smile` | smiles brightly in a purple tank top, cheerful and lively | 0.91 | 11 / 12.1 | 332 | [1626592373350789042](https://tenor.com/view/inari-one-uma-musume-gif-25920867) |
| `inari_one/wave.gif` | `wave` | waves cheerfully in her red-and-white tracksuit | 4.00 | 48 / 12.0 | 1044 | [4567196799073697612](https://tenor.com/view/inari-one-uma-musume-gif-25920866) |

### Уининг Тикет · `winning_ticket` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `winning_ticket/excited.gif` | `excited` | throws her arms up in triumph in her 'WIN' T-shirt and red hat | 2.41 | 29 / 12.0 | 769 | [11834493213293437913](https://tenor.com/view/uma-musume-winning-ticket-gif-24502499) |
| `winning_ticket/happy.gif` | `happy` | cheers with a raised arm on the field, eyes shining | 4.00 | 48 / 12.0 | 886 | [5115651147046998744](https://tenor.com/view/winning-ticket-%E3%82%A6%E3%82%A4%E3%83%8B%E3%83%B3%E3%82%B0%E3%83%81%E3%82%B1%E3%83%83%E3%83%88-cry-umamusume-uma-musume-gif-5115651147046998744) |

### Найс Нейчур · `nice_nature` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `nice_nature/smile.gif` | `smile` | smiles with eyes closed and hands out, relaxed and happy | 1.41 | 17 / 12.1 | 349 | [15743640433164094923](https://tenor.com/view/uma-musume-nice-nature-natie-uma-musume-gif-15743640433164094923) |
| `nice_nature/wave.gif` | `wave` | waves cheerfully in her purple-and-white dress (anime scene) | 4.00 | 48 / 12.0 | 819 | [9442447728402830693](https://tenor.com/view/nice-nature-uma-musume-nervous-dance-gif-27625228) |

### Райс Шауэр · `rice_shower` (3)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `rice_shower/wave.gif` | `wave` | waves hello softly in her blue dress and hat | 1.91 | 23 / 12.0 | 558 | [18103664961593901791](https://tenor.com/view/rice-shower-uma-musume-hello-wave-hi-gif-23563158) |
| `rice_shower/smile.gif` | `smile` | shy, gentle smile with a hand over her heart | 1.33 | 16 / 12.0 | 266 | [9207543112949177248](https://tenor.com/view/rice-shower-umamusume-shy-cute-gif-9207543112949177248) |
| `rice_shower/cheer.gif` | `cheer` | raises both arms in a happy cheer on the track | 1.75 | 21 / 12.0 | 498 | [13295181261403134766](https://tenor.com/view/rice-shower-uma-musume-dance-rice-rice-dance-gif-13295181261403134766) |

### Хару Урара · `haru_urara` (3)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `haru_urara/smile.gif` | `smile` | smiles sweetly with big sparkling eyes on a pink background (anime 3D) | 2.70 | 27 / 10.0 | 155 | [915970055813302831](https://tenor.com/view/urara-umamusume-uma-musume-haru-urara-gif-915970055813302831) |
| `haru_urara/thumbsup.gif` | `thumbsup` | gives an enthusiastic thumbs up in her overalls | 3.16 | 38 / 12.0 | 527 | [3711858341677861510](https://tenor.com/view/haru-urara-urara-haru-thumb-thumbs-up-gif-3711858341677861510) |
| `haru_urara/chibi-dance.gif` | `chibi-dance` | chibi Urara dances and twirls beside a jukebox with music notes | 3.00 | 30 / 10.0 | 492 | [11501932734978681774](https://tenor.com/view/haru-urara-haru-urara-uma-musume-umamusume-gif-11501932734978681774) |

### Адмайр Вега · `admira_vega` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `admira_vega/smile.gif` | `smile` | turns toward you with a rare, soft smile | 4.00 | 48 / 12.0 | 629 | [343008781984094657](https://tenor.com/view/%E3%82%A6%E3%83%9E%E5%A8%98-uma-musume-umamusume-admire-vega-gif-343008781984094657) |
| `admira_vega/sleepy.gif` | `sleepy` | sleeps in bed with a dream bubble of a little sheep | 2.50 | 25 / 10.0 | 460 | [16672385920494348892](https://tenor.com/view/admire-vega-ayabe-umamusume-uma-musume-sleeping-gif-16672385920494348892) |

### Агнес Тахион · `agnes_tachyon` (2)

| Файл | Настроение | Что происходит | Длит., с | Кадров / fps | КБ | Tenor ID / страница |
|---|---|---|---|---|---|---|
| `agnes_tachyon/smile.gif` | `smile` | close-up with a calm, knowing little smile | 3.30 | 33 / 10.0 | 327 | [8152116534251894329](https://tenor.com/view/agnes-tachyon-agnes-tachyon-stare-umamusume-stare-gif-8152116534251894329) |
| `agnes_tachyon/chibi.gif` | `chibi` | chibi Tachyon in her lab coat on a bright cyan background, sparkling with a smug look | 3.50 | 35 / 10.0 | 594 | [11274879280243872201](https://tenor.com/view/agnes-tachyon-uma-musume-tachyon-gif-11274879280243872201) |

## 5. Сомнительное, отклонённое и резерв

**Что стоит знать о принятых GIF:**

- **Fade-переход в `peace`-серии.** У `silence_suzuka/peace`, `daitaku_helios/peace`, `daiichi_ruby/peace`, `hishi_amazon/peace` в середине есть короткий плавный переход через затемнение между двумя ракурсами официального 3D-рендера (это особенность исходных GIF Tenor из серии «peace out»). Это не битый кадр; если такой переход не нравится — можно вырезать только вторую половину (крупный план с peace sign) или заменить резервом.
- **Пиксель-арт.** `silence_suzuka/thinking` — пиксельная стилизация (милая, solo, 4.5 с → 4.0 с). Если нужен строго «аниме»-стиль, это единственный такой GIF в наборе.
- **Chibi-танец у джукбокса** (`grass_wonder`, `mejiro_mcqueen`, `gold_ship`, `symboli_rudolf`, `haru_urara`) — популярный в Tenor цикл 3D-чиби-анимаций; чисто, мило, solo, но стиль отличается от официального арта. У `symboli_rudolf/chibi-dance` исходник всего 204×204 (апскейл до 256).
- **Разные исходники в одном наборе:** аниме-кадры (Cinderella Gray, 2–3 сезон), 3D in-game сцены и фанатские 3D-ренды/чиби. Это нормально для реакций, но `look` в Kazusa должен описывать именно то, что видно.
- **Подрезанные GIF (19 шт.)** — в манифесте есть поле `trim` (`start`, `duration`), в `notes` — исходная длительность.
- **`_review/` пуст:** спорные по личности героини или solo-составу кандидаты в набор не попали (все спорные кадры отсеяны ещё на полосах).

**Типичные причины отклонения (примеры, чтобы не наступить снова):**

- мем-хвост в конце GIF: `oguri_cap` thinking (кот), `daiichi_ruby` thinking (смеющийся человек + искажение лица), `tokai_teio` smile (кот, Леброн), `daiwa_scarlet` (искажение лица + человек), `gold_ship` (Jerma), `air_groove` eating-рамен (каракал), `oguri_cap` 2.6–3.0 с (кот);
- текст/подписи на пол-кадра: «AWFUL» со стрелкой, «its futile», «Buenos Dias», «OMG BRUH», «It's X Tuesday», «live reaction» и т. п.;
- второй персонаж в кадре: пары Руби+Гелиос, Хиши + другая девушка, Огури на руках у другой героини, групповые «picmix»;
- странное/пошлое/страшное: fnaf-скример Спешл Уик, «chud/burning»-эдиты, купальники/бикини, рожицы с искажениями;
- низкое разрешение/качество: чиби-циклы у Спешл Уик 132–240 px (джукбокс), 150×150 у Огури, 164×164 у Веги.

**Резерв (проверены полосами, solo, но не вошли в 73 — можно дособрать тем же `finalize.py`):**

| id | mood | Tenor ID | Что на кадре |
|---|---|---|---|
| `special_week` | `annoyed` | `2428017145096781237` | хмурый/недовольный крупный план (аниме), 2.7 с |
| `special_week` | `worried` | `14576913273624941440` | взволнованный крупный план, 2.2 с |
| `silence_suzuka` | `drink` | `2700100752754880572` | пьёт воду через трубочку, 3.3 с |
| `oguri_cap` | `confused` | `11133084150861823273` | chibi с «???», 5.0 с (обрезать до 4 с) |
| `oguri_cap` | `flustered` | `8634391031511733379` | раскрасневшаяся, удивлённая, 2.6 с |
| `tamamo_cross` | `sleepy` | `5659630031631082844` | спит с эскимо у вентилятора, 6.0 с (обрезать) |
| `tamamo_cross` | `surprised` | `8289342489923800361` | удивление на улице, 2.6 с |
| `daitaku_helios` | `surprised` | `5761387434835145220` | удивлённое лицо, 2.2 с |
| `daitaku_helios` | `love` | `4603384861600662393` | руки у сердца, 1.5 с |
| `tm_opera_o` | `shrug` | `17247224860294438221` | пожимает плечами, 1.7 с |
| `tm_opera_o` | `thumbs-up` | `6576353912920094674` | большой палец вверх, 4.6 с (fade) |
| `grass_wonder` | `smile` | `8608202357635003503` | улыбка на концерте, 1.1 с |
| `mejiro_mcqueen` | `peace` | `14722955232744289246` | peace sign, 1.1 с |
| `gold_ship` | `peace` | `6272431221060759689` | peace sign, 1.0 с |
| `hishi_amazon` | `chibi-dance` | `1257235445155201487` | chibi-танец у джукбокса, 2.7 с |
| `symboli_rudolf` | `confident` | `3946860864282834433` | указывает вверх, 2.2 с |
| `air_groove` | `wink` | `7014463357417129691` | подмигивает, 1.1 с |
| `daiwa_scarlet` | `shy` | `7668109615082184507` | смущённая, 2.1 с |
| `vodka` | `confident` | `11782099053471349674` | уверенная поза, 2.3 с |
| `vodka` | `heart` | `1382905054637115402` | сердечко руками, 1.2 с |
| `inari_one` | `annoyed` | `1968335259607162984` | «huh?» с сердитой гримасой, 1.1 с |
| `winning_ticket` | `heart` | `13679170624500008823` | сердечко руками, 1.2 с |
| `nice_nature` | `shy` | `6967484245090895472` | «awawawa», 5.9 с (обрезать) |
| `rice_shower` | `surprised` | `9044755062659420644` | испуганно-удивлённое лицо, 2.0 с |
| `haru_urara` | `cheer` | `2768515804267694042` | бежит с поднятыми руками, 5.7 с (обрезать) |
| `admira_vega` | `side-eye` | `3398036362013951739` | недоверчивый взгляд искоса, 1.1 с |
| `agnes_tachyon` | `reading` | `5482373500376017858` | читает книгу, 2.0 с |

## 6. Как встраивать в Kazusa (инструкция для следующего шага)

1. **Файлы.** Скопировать принятый GIF в `world/shiokaze/workspaces/<id>/stickers/gif-<mood>.gif` (имя = `gif-` + mood из манифеста). Например: `workspaces/special_week/stickers/gif-excited.gif`, `workspaces/oguri_cap/stickers/gif-hungry.gif`.
2. **`stickers.json`.** В `workspaces/<id>/stickers/stickers.json` добавить запись `"gif-<mood>": { "look": "<kazusa_look>" }` — готовые строки `kazusa_look` лежат в `manifest.json` у каждого GIF (шаблон: `animated GIF reaction: <Name> <что делает>`). Пример для Спешл Уик:

```json
{
  "stickers": {
    "thanks": { "look": "thanks, beaming with eyes squeezed shut and both fists raised, saying 'Thank you!' with sparkles" },
    "gif-excited": { "look": "animated GIF reaction: Special Week pumps her fist with a bright, beaming smile and bounces happily" },
    "gif-smile": { "look": "animated GIF reaction: Special Week smiles with her eyes closed and hands clasped, hopping happily" },
    "gif-wave": { "look": "animated GIF reaction: Special Week waves both hands excitedly with a big cheerful grin" },
    "gif-hungry": { "look": "animated GIF reaction: Special Week happily digs into a meal with chopsticks, beaming over her food" }
  }
}
```

3. **`outfits`.** Префикс `gif-` не объявлять в `outfits` (не привязывать к нарядам) — тогда стикер доступен героине всегда, как обычные настроения.
4. **Движок.** Kazusa принимает `image/gif` и показывает такие стикеры в чате анимированно; 256×256 и ≤ 1.3 МБ на файл выбраны, чтобы не упираться в лимиты вложения и не тормозить чат (суммарно все 73 — 39.5 МБ).
5. **Персональность.** В папке героини — только её GIF (`solo_ok: true`). Общего пака GIF нет; в `shared/` их класть не нужно. Если хочется общий справочник для инструментов — только в `art-sources/`.
6. **Рекомендуемый способ переноса (когда придёт время):** небольшим скриптом из `manifest.json` — для каждой записи `items[]`: `copy(art-sources/gifs-research/<file>, world/shiokaze/workspaces/<id>/stickers/gif-<mood>.gif)` и `stickers.json[id].stickers["gif-<mood>"] = { "look": kazusa_look }`. В рамках этого исследования `world/` не изменялся.
7. **Если движок/UI не покажет GIF** (например, ограничение размера или превью): запасной вариант — взять из манифеста `direct_url` (mp4 Tenor) или перекодировать готовый GIF в WebP/MP4; исходники и `_tools/finalize.py` это позволяют.

## 7. Рекомендации: что перенести в боевой набор

1. **В первую очередь — все 32 GIF стартовой восьмёрки** (по 4 на героиню, 32 файлов ≈ 16.7 МБ): это ядро мира, и наборы получились ровными:
   - `special_week`: `excited`, `smile`, `wave`, `hungry` — самые «спешловские» и самые лёгкие (209–456 КБ).
   - `oguri_cap`: `hungry`, `happy`, `sleepy`, `tea` — идеально под характер (вечно голодная, спокойная, чай).
   - `meisho_doto`: `hungry`, `smile`, `wave`, `shy` — стеснительность и еда, без кринжа.
   - `tm_opera_o`: `sleepy`, `thinking`, `laughing`, `wink` — королевский характер читается.
   - `daitaku_helios`: `happy`, `confident`, `laugh`, `peace`; `daiichi_ruby`: `smile`, `wave`, `clap`, `peace`; `tamamo_cross`: `happy`, `laughing`, `shrug`, `smile`; `silence_suzuka`: `peace`, `smile`, `calm`, `thinking`.
2. **Остальные 18 — по 2–3 GIF (41 файлов ≈ 22.8 МБ)**: тоже можно переносить целиком; если нужен минимальный шаг — начать с `grass_wonder`, `tokai_teio`, `mejiro_mcqueen`, `gold_ship`, `rice_shower`, `haru_urara`, `winning_ticket`, `admira_vega`, `agnes_tachyon` (там самые выразительные наборы).
3. **Резерв** (§5) добирать точечно: например, `special_week/annoyed` и `worried`, `oguri_cap/confused`, `daiwa_scarlet/shy`, `admira_vega/side-eye`, `inari_one/annoyed` — если захочется больше эмоций сверх 73.
4. **Чего не делать:** не смешивать наборы (GIF другой героини в папку не класть), не брать отклонённых кандидатов с мем-хвостами/текстом, не добавлять `gif-` в `outfits`.

## 8. Воспроизводимость

```text
py _tools/gather.py                 # поисковые страницы Tenor -> _raw/search/*.json
py _tools/pipeline.py               # кандидаты и метаданные -> _raw/cands/*.json
py _tools/sheets.py <id...>         # контактные листы первых кадров -> _raw/sheets/
py _tools/stage_b.py <id...>        # mp4 + полосы из 5 кадров -> _raw/strips/
py _tools/finalize.py               # сборка 256x256 GIF -> <id>/<mood>.gif + _raw/final_items.json
py _tools/review_final.py           # manifest.json + _final-sheets/
py _tools/audit.py                  # независимая проверка (0 проблем)
```

- `_tools/shortlists.py` — шорт-лист по номерам полос; `_tools/final_picks.py` — финальный выбор (mood, № полосы, описание, `kazusa_look`, обрезка, заметки).
- `_raw/search/` (60 JSON), `_raw/cands/` (26 JSON), `_raw/sheets/` (31 лист), `_raw/strips/` (51 лист), `_raw/media/` (319 исходных mp4) сохранены для перепроверки; тяжёлые кэши предпросмотров и кадров удалены.
- Итоговые цифры: 1883 уникальных кандидата → 1073 на первом листе → 319 в шорт-листе → 73 принято; все 73 — Tenor, mp4-оригиналы; 53 GIF на 12 fps / 200 цветов, 19 — на 10 fps, 1 — на 8 fps.

