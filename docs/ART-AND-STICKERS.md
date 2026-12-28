# Арт, аватарки и стикеры Shiokaze

Личный некоммерческий фан-проект. Все аватарки и стикеры 26 канонических героинь
сделаны из официальных ассетов *Umamusume: Pretty Derby*, найденных на
[umamusu.wiki](https://umamusu.wiki) (MediaWiki API), официальном LINE CDN и в
качестве резерва — в перезаливах официальных in-game стикеров на SigStick
(см. `docs/STICKERS-RESEARCH.md`). Анимированные GIF-реакции — из
`art-sources/gifs-research` (агент №6, Tenor; см. `docs/GIFS-RESEARCH.md`).
Fandom, пиратские сборники и случайные картинки из поиска не использовались.

## Итог (ревизия 2026-12-28, с GIF агента №6)

| Что | Сколько | Где |
|-----|----------|-----|
| Аватарки | 26 (по одной на героиню) | `world/shiokaze/workspaces/<id>/avatar.png` — 512×512 RGBA PNG |
| PNG-стикеры | **97** | `world/shiokaze/workspaces/<id>/stickers/<mood>.png` — 256×256 RGBA PNG |
| GIF-реакции | **73** | `world/shiokaze/workspaces/<id>/stickers/gif-<mood>.gif` — 256×256 анимированные GIF, loop=0 |
| Всего файлов стикеров | **170** (97 PNG + 73 GIF) | `world/shiokaze/workspaces/<id>/stickers/` |
| Описания стикеров | 26 файлов | `world/shiokaze/workspaces/<id>/stickers/stickers.json` |
| Происхождение и лицензии | 1 манифест | `art-sources/manifest.json` (блоки `characters.<id>.stickers` и `characters.<id>.gifs`) |
| Оригиналы (кэш) | ~1000 файлов, ~171 МБ | `art-sources/cache/umamusu-wiki/` |
| Research-исходники агента №5 | `style_ok`-кандидаты | `art-sources/stickers-research/<id>/` |
| GIF-исходники агента №6 | 73 GIF, ~39.5 МБ | `art-sources/gifs-research/<id>/<mood>.gif` |
| Листы для глазной проверки | 26 шт. | `art-sources/contact-sheets/final_<id>.jpg` (PNG + первые кадры GIF) |

PNG-раскладка: стартовая восьмёрка — **4–6** PNG-стикеров (Спе 6, Сузука 4, Огури 5,
Тамамо 4, Гелиос 5, Руби 5, Опера 4, Дото 4), остальные 18 — **3–5** (обычно 3–4).
GIF-раскладка: стартовая восьмёрка — по **4** GIF (32), остальные 18 — по **2–3** GIF
(41). Итого по файлам в `stickers/`: от 5 (у 2-GIF героинь с 3 PNG) до 10 (Спешл Уик).

PNG по источникам: **26 in-game** (24 с вики: 19 EN + 5 JP; плюс 2 JP из research —
Гелиос и Руби), **30 LINE** (7 старых вики-версий 1× и 23 чистых чиби 2× с
официального LINE CDN), **6 SigStick-резервов** (EN/JP-версии официальных in-game
стикеров, которых нет в вики-галереях), **35 `Game Asset petit chr`** (официальные
чиби-спрайты с прозрачным фоном). GIF: **73** персональных анимированных реакции
Tenor (по 4 у стартовой восьмёрки, по 2–3 у остальных). Групповых/парных стикеров и
чужих персонажей нет: в каждом кадре только сама героиня.

## Что где лежит

```text
world/shiokaze/workspaces/<id>/
  avatar.png                     # 512×512, квадратный портрет (официальный (Icon).png)
  stickers/
    <mood>.png                   # 256×256 PNG RGBA; прозрачный фон или белая скруглённая карточка (SigStick)
    gif-<mood>.gif               # 256×256 анимированный GIF, loop=0, только её собственная GIF-реакция
    stickers.json                # { "stickers": { "<mood>": { "look": "..." }, "gif-<mood>": { "look": "..." } } }

art-sources/                     # рабочее, не для игрока
  manifest.json                  # по каждому id: аватар, PNG-стикеры, GIF (source_page/tenor_id/direct_url/look), официальный арт
  cache/umamusu-wiki/            # оригиналы с umamusu.wiki
    metadata.json                # что найдено на вики (роли файлов, imageinfo, stamps)
    gallery-html/<id>.html       # отрендеренные <Name>/Gallery (оттуда парсятся Stamps)
    files/<id>/...               # Main / Race / Stage / Proto / Alt / Icon / chara stand / petit chr
    stamps/<file>.png            # все стикеры из раздела Stamps (кэш по имени файла)
  stickers-research/             # research агента №5 (не перезаписывается этим пайплайном)
    manifest.json                # 76 style_ok-кандидатов + 120 отклонённых; origin, source_url, text, notes
    <id>/ingame_*.png, line_*.png, sigstick_*.png
    _review/…, shared-in-game/…  # только справочно/для аудита, в боевой набор не идут
  gifs-research/                 # research агента №6 (не перезаписывается этим пайплайном)
    manifest.json                # 73 GIF: id, file, mood, kazusa_look, description, source_page, direct_url, tenor_id, …
    <id>/<mood>.gif              # только её собственные GIF (solo_ok, characters_in_frame == [id])
    _final-sheets/…              # листы агента №6 для проверки анимаций
  contact-sheets/final_<id>.jpg  # аватар + PNG-стикеры + первые кадры gif-* на шахматном фоне

tools/art/
  fetch_art.py                   # тянет метаданные и оригиналы с umamusu.wiki в кэш
  picks.json                     # РУЧНОЙ выбор PNG: имя настроения, источник (stamp/petit/research), файл, look
  build_art.py                   # собирает avatar.png, PNG-стикеры, копирует GIF из gifs-research, stickers.json, manifest.json, листы
  verify_art.py                  # проверяет аватарки, PNG-стикеры, GIF (валидность, анимация, loop, solo, байты), лимиты, stickers.json, manifest
  requirements.txt               # Pillow
  README.md                      # краткий рецепт
```

## Источники и лицензии

- **Основной источник — [umamusu.wiki](https://umamusu.wiki)**, MediaWiki API
  `https://umamusu.wiki/w/api.php`:
  - страница героини `https://umamusu.wiki/wiki/<Name>` → `Main`, `Race`, `Stage`, `Proto`
    (полноростовые официальные арты с прозрачным фоном);
  - `https://umamusu.wiki/wiki/<Name>/Gallery` → секции **Stamps** (`In-game stamp`,
    `In-game stamp (EN)`, `LINE stamp`) и **Game Assets** (`Game Asset petit chr ...`,
    `Game Asset chara stand ...`);
  - `File:<Name> (Icon).png` — официальный квадратный портрет 680×680 (у Дото 600×600),
    он и стал аватаркой (уменьшен до 512×512 без искажений).
- **LINE CDN (2× LINE-чиби):** `https://stickershop.line-scdn.net/stickershop/v1/sticker/<id>/iphone/sticker@2x.png`
  (370×320, прозрачный PNG) — те же официальные LINE-стикеры из наборов «ТВ-аниме Умамусу
  Спешл Уик» (product `4032199`), что и на вики, но в 2× качестве. Используются для
  новых/обновлённых LINE-чиби; источник и `page_url` — в манифесте (`origin: LINE STORE official`).
- **SigStick (резерв):** `https://www.sigstick.com/topic/uma-musume` — 6 файлов
  (`oguri_cap/sigstick_hungry.png`, `daiwa_scarlet/sigstick_charging_en.png`,
  `inari_one/sigstick_tehee_en.png`, `inari_one/sigstick_love_jp.png`,
  `nice_nature/sigstick_shocked.png`, `rice_shower/sigstick_with_feeling_en.png`).
  Это перезаливы официальных in-game стикеров (преимущественно EN-версии, которых нет
  в вики-галереях), 170–305 px. Файлы с белым непрозрачным фоном оформлены как белая
  скруглённая карточка на прозрачном квадрате 256×256 (углы прозрачные); прозрачные —
  вписаны как есть с обрезкой пустых полей.
- **Полное исследование агента №5:** `docs/STICKERS-RESEARCH.md`,
  `art-sources/stickers-research/manifest.json` (поля `file, kind, style_ok, mood, lang, text, notes, origin, official, source_url, page_url, dims`).
- **GIF-реакции (агент №6):** `docs/GIFS-RESEARCH.md`,
  `art-sources/gifs-research/manifest.json` и `art-sources/gifs-research/<id>/<mood>.gif`
  (73 файла, 256×256, loop=0, 0.76–4.0 с, 107–1255 КБ, суммарно ~39.5 МБ). Источник —
  пользовательские загрузки **Tenor** (страницы `https://tenor.com/view/...`; исходный
  `mp4` перекодирован в GIF), среди кадров — аниме/Cinderella Gray, 3D in-game сцены и
  фанатские 3D/чиби-рендеры; персонажи © Cygames, Inc. В каждом GIF только сама
  героиня (`solo_ok: true`, `characters_in_frame == [id]`); у каждого в манифесте есть
  `source_page`, `direct_url` (mp4), `direct_gif_url`, `tenor_id`, `description`,
  `kazusa_look`, `duration_s`, `frames`, `trim` и др.
- **Лицензии/атрибуция:**
  - официальные арты, штампы, LINE-стикеры, чиби-спрайты и иконки — © Cygames, Inc. /
    *Umamusume: Pretty Derby*;
  - GIF-реакции — ролики/кадры из аниме, игры и фанатских рендеров, загруженные
    пользователями Tenor; персонажи и исходные материалы © Cygames, Inc.;
  - текст и оформление вики — CC BY-SA 4.0 (umamusu.wiki); файлы вики распространяются
    под своими шаблонами лицензий, для игровых ассетов правообладатель — Cygames;
  - проект личный, некоммерческий; перед публикацией/распространением ассетов нужно
    учитывать права Cygames.
- В `art-sources/manifest.json` у каждого PNG-стикера записаны `source`, `kind`,
  `source_title`, `source_url`, `description_url`, `source_page`, `cached`, `look`, а для
  research-исходников ещё `origin`, `text`, `lang`, `research_file` (и `treatment` для
  белых карточек). У GIF — блок `characters.<id>.gifs`: `name` (`gif-<mood>`), `file`,
  `mood`, `look`, `description`, `kazusa_look`, `origin` (`tenor`), `tenor_id`,
  `source_page`, `direct_url`, `direct_gif_url`, `duration_s`, `fps`, `frames`, `dims`,
  `loop`, `size_bytes`, `cached` (`art-sources/gifs-research/<id>/<mood>.gif`),
  `output`, `solo_ok`, `style_ok`, `license`. Итоги — в `manifest.totals`:
  `stickers_png: 97`, `gifs: 73`, `sticker_files_total: 170`. У аватара и официального
  арта — `source_title`, `source_url`, `cached`, `original_size`, `license`.
- Примеры ссылок:
  - `https://umamusu.wiki/wiki/Special_Week/Gallery`
  - `https://umamusu.wiki/wiki/File:100001GL.png` (In-game stamp (EN) «Thank you!»)
  - `https://stickershop.line-scdn.net/stickershop/v1/sticker/61500340/iphone/sticker@2x.png`
    (Спе `snack`)
  - `https://www.sigstick.com/pack/ZrXVHNMJ4TmMotPR1ZyR-umamusume-stamps` (SigStick-резерв)
  - `https://tenor.com/view/uma-musume-pretty-derby-umamusume-special-week-happy-gif-16658376233446441644`
    (GIF `special_week/gif-excited.gif`, Tenor ID `16658376233446441644`)

Скачивание в `fetch_art.py` щадящее: один запрос за раз, пауза 0.3 с, User-Agent
`ShiokazeArtBot/1.0`, повторы с backoff на 429/5xx/сетевых ошибках; уже скачанное не
перекачивается. Research-файлы агентов №5 и №6 не скачиваются заново — пайплайн
ссылается на них по относительному пути в `art-sources/stickers-research/` и
`art-sources/gifs-research/`, а GIF копирует в `workspaces/<id>/stickers/gif-<mood>.gif`.

## Принцип отбора стикеров

Эталон, одобренный пользователем: **Special Week — `In-game stamp (EN) 100001GL.png`
(«Thank you!»)** — чистый милый чиби, одна крупная понятная эмоция, короткая
универсальная надпись, один персонаж в кадре, читается на 128 px.

Правила (зафиксированы в `tools/art/picks.json` и `manifest.json → selection_rules`):

1. **Приоритет 1 — In-game stamp (EN)**, затем **In-game stamp (JP)**, если на нём нет
   огромной японской фразы на пол-кадра (без текста или с короткой фразой).
2. **Приоритет 2 — LINE-чиби** в том же чистом современном стиле: один персонаж,
   крупная эмоция, короткая надпись (1–6 знаков или короткая фраза), без скриншотной
   графики и странных поз. Где возможно — версия 2× с официального LINE CDN
   (`line_*.png` из research), она чётче вики-версии 185×160. Сомнительные не берём.
3. **Приоритет 3 — `Game Asset petit chr`**: официальные чиби-спрайты 256×256 с
   прозрачным фоном (`...0010` — спокойная стойка, `...0011` — радостное «ура»/смех с
   закрытыми глазами). Обрезаются только пустые поля, пропорции сохраняются,
   вписываются в 256×256 с отступом 6 px.
4. **SigStick-резерв** — только если файл реально чистый чиби и не хуже текущего:
   6 штук (см. выше). От белого фона не избавляемся перекрашиванием — оформляем
   белую карточку со скруглёнными углами на прозрачном квадрате.
5. **Только её собственные изображения.** Групповые и парные стикеры с другими
   героинями исключены полностью. `verify_art.py` проверяет, что каждый вики-штамп
   есть в её галерее, каждый research-файл лежит в её папке с `style_ok: true`, и ни
   один вики-штамп не используется двумя героинями.
6. **Лимит:** стартовая восьмёрка — 4–6 стикеров, остальные — 3–5 (на практике 3–4).
7. **Имена файлов:** английское слово/настроение в нижнем регистре через дефис
   (`thanks`, `happy`, `fired-up`, `charging`, `reassuring`), без `-2` и без префиксов
   одежды; `outfits` в `stickers.json` не объявляется.
8. **`look`** начинается с настроения (совпадает с именем) и коротко описывает эмоцию,
   позу и смысл надписи, например:
   `"thanks": {"look": "thanks, beaming with eyes squeezed shut and both fists raised, saying 'Thank you!' with sparkles"}`.
9. Для in-game EN берём английскую версию, а не JP-дубль с тем же рисунком; JP-версия
   используется только там, где EN нет (Огури, Опера, Маккуин, Водка, Райс, а также
   добавленные по рекомендации research Гелиос и Руби).

### Что выкинуто (по категориям)

- **Огромные японские надписи / старые LINE-паки:** 71 LINE-стикер Gold Ship (Paka Tube),
  длинные фразы `61500347` (частично осталась как `smile` Маккуин — короткая фраза),
  `413197358`, старые `1010098xx`/`4951873xx`; EN-дубли in-game не используются как
  отдельные стикеры.
- **Аниме-кадры LINE (не чиби), заменённые при ревизии 2026-12-28:** `413197334`,
  `664604263` (Тэйо → `hello`/`cheer`/`agree`), `413197341`, `413197348` и 1×-версия
  `61500322` (Маккуин → `smile`/`smug` 2×), `413197346`, `429766425` (Рудольф →
  `confident` + petit `happy`), `413197337` (Скарлет → `charging`), `413197352`
  (Сузука → `smile` 2×), `61500338` 1× (Сузука → `smile` 2×).
- **Групповые/парные сцены:** `413197368` («待機中…» — Спе, Маккуин, Голд Шип),
  `429766398` (Спе + Эль), `61500356` (Спе + Сузука), `413197355` и `61500346`
  (Дайва + Водка), `429766417` (Опера + трое), `429766429` (Маккуин + ещё одна),
  `429766402` (Тахион + ещё одна), `429766418` (Тэйо + ещё одна), `429766432`
  (Райс + ещё одна).
- **Скриншоты/фото-карточки/аниме-кадры:** `61500351`, `61500357`, `664604275`,
  `101009865` («YOU LOSE»).
- **Кринж/странные/романтические позы:** `413197365` («ハイ、ちゅーしよ？»),
  `413197361` («あげません！»), `413197351` (табличка «ボクです！»).
- **`Game Asset chara stand`** (512×512) не использованы для стикеров: это не набор
  эмоций, а 19–20 костюмных бюстов с почти одинаковым выражением лица. Они, как и
  полноростовые арты, лежат в кэше и учтены в `manifest.json`.
- **Из SigStick не взяты:** `sigstick_nap_en.png` (Огури «You earned a nap») — тот же
  рисунок, что у `sigstick_hungry.png`, но 172 px и с белым фоном; `_sigstick_doto_confused.png`
  — атрибуция под вопросом (~80 %, цвет глаз не совпадает); остальные паки — чужие
  персонажи, аниме-скриншоты и мемы.
- **`shared-in-game/`** — только справочный каталог, в боевой набор не переносился.

## Ревизия 2026-12-28: что добавлено, заменено и удалено

Основание: `docs/STICKERS-RESEARCH.md` (агент №5) и `art-sources/stickers-research/manifest.json`.
Итог: было 86 → стало **97** (+11). Все новые/заменённые файлы приведены к 256×256 RGBA PNG.

| id | Добавлено | Заменено (файл → на что) | Удалено | Итог |
|----|-----------|--------------------------|---------|------|
| `special_week` | `snack` (research `line_carrot`, 2×, без текста), `crying` (research `line_crying`, 2×, «負けましたぁ» — «Я проиграла!») | `happy`, `hungry`, `sorry` — тот же рисунок в 2× с LINE CDN | — | 6 |
| `silence_suzuka` | `smile` (research `line_smile`, 2×, без текста), `thanks` (research `line_thanks`, 2×, «ありがとう») | `content` (1×) → `smile` (2×, тот же рисунок) | `calm` (аниме `413197352`), старый `content.png` | 4 |
| `oguri_cap` | `hungry` (SigStick `sigstick_hungry`, RGBA, «おなかすいた» — «Я голодна») | `sorry` → 2× с LINE CDN | — | 5 |
| `daitaku_helios` | `excited` (research `ingame_excited_jp`, 256×256, «ヒャッホー» — «Ух ты!») | — (`okay` 1× оставлен как чистый короткий) | — | 5 |
| `daiichi_ruby` | `determined` (research `ingame_determined_jp`, 256×256, «至高へ…！さらなる» — «К ещё большим вершинам!») | — | — | 5 |
| `tokai_teio` | `hello` («やっほーい»), `cheer` («最高だよ！»), `agree` («それな!!») — все research 2× | `confident` и `smug` удалены как аниме-кадры | `confident.png`, `smug.png` | 4 |
| `mejiro_mcqueen` | `smile` (research `line_smile`, 2×, «ハラハラさせますわ»), `smug` (research `line_smug`, 2× — тот же рисунок, что был у `haughty`, но чётче) | `haughty` → `smug` (2×) | `haughty.png`, `polite.png` (аниме `413197341`) | 3 |
| `symboli_rudolf` | `confident` (research `line_confident`, 2×, «そんなもの鎧袖一触だ！»), `happy` (petit chr 1017 101701 0011, зелёный костюм) | — | `relaxed.png` (аниме `413197346`), `cheerful.png` (чиби с маскотом `429766425`) | 3 |
| `tm_opera_o` | — | `proud` → 2× research `line_sparkle` (тот же рисунок, выше качество; дублировать как `sparkle` не стали) | — | 4 |
| `grass_wonder` | — | `please` → 2× `line_please` | — | 3 |
| `el_condor_pasa` | — | `okay` → 2× `line_ok` | — | 3 |
| `gold_ship` | `teasing` (research `line_sign`, 2×, табличка «ボケろ» — «Придуривайся!») | `supportive` → 2× `line_otukare` | — | 4 |
| `hishi_amazon` | — | `annoyed` → 2× `line_angry` | — | 3 |
| `air_groove` | — | `thinking` → 2× `line_understand` | — | 3 |
| `daiwa_scarlet` | `charging` (SigStick `sigstick_charging_en`, белая скруглённая карточка, «Charging...» — «Заряжаюсь…») | `cheerful` → 2× `line_morning`; `relieved` заменён на `charging` | `relieved.png` (аниме `413197337`) | 3 |
| `inari_one` | `playful` (SigStick `sigstick_tehee_en`, белая карточка, «Tee-hee♥»), `love` (SigStick `sigstick_love_jp`, RGBA, «ラブ» — «Любовь») | — | — | 5 |
| `nice_nature` | — | `surprised` → SigStick `sigstick_shocked` (тот же рисунок, 305 px, прозрачный) | старый `surprised.png` перезаписан | 3 |
| `rice_shower` | `determined` (SigStick `sigstick_with_feeling_en`, белая карточка, «With feeling!» — «С чувством!») | — | — | 4 |
| `haru_urara` | `determined` (research `line_dont_give_up`, 2×, «あきらめないよ 負けじゃないよ» — «Не сдамся, это не поражение!») | — | — | 4 |

Остальные героини (Тамамо, Дото, Палмер, Водка, Уининг Тикет, Вега, Тахион) не менялись;
у них по-прежнему 3–4 стикера, все — только их собственные чистые чиби/кропы.

## GIF-реакции (ревизия 2026-12-28, агент №6)

Перенесены **все 73 GIF** из `art-sources/gifs-research/` (см. `docs/GIFS-RESEARCH.md`):
по 4 у стартовой восьмёрки (32) и по 2–3 у остальных 18 (41), суммарно 39.53 МБ,
256×256, анимированные (≥ 6 кадров), `loop=0`, 0.76–4.0 с.

**Правила:**

- **Файлы:** `world/shiokaze/workspaces/<id>/stickers/gif-<mood>.gif` — байт-в-байт копия
  `art-sources/gifs-research/<id>/<mood>.gif`. Если в `mood` уже есть префикс `gif-`,
  он не удваивается (в текущем манифесте таких нет).
- **`stickers.json`:** для каждого GIF добавлена запись `"gif-<mood>": { "look": "<mood>, <kazusa_look>" }`.
  Например: `"gif-excited": { "look": "excited, animated GIF reaction: Special Week pumps her fist with a bright, beaming smile and bounces happily" }`.
  `look` начинается с настроения (как и у PNG-стикеров), описывает анимацию по-английски
  и не упоминает других героинь. Текст `kazusa_look` взят из `gifs-research/manifest.json`.
- **`gif-` НЕ объявляется в `outfits`.** `outfits` в `stickers.json` вообще нет, поэтому
  GIF доступны героине всегда, наравне с обычными настроениями, и не смешиваются с
  outfit-префиксами. `verify_art.py` отдельно проверяет, что `gif` не попал в `outfits`.
- **Только своя героиня:** каждый GIF в папке героини — из её собственной папки
  `gifs-research/<id>/`, с `solo_ok: true` и `characters_in_frame == [id]`; общих или
  чужих GIF в `stickers/` нет (проверяется verify + уникальность файлов между героинями).
- **Валидность:** `verify_art.py` открывает каждый GIF через Pillow: формат GIF, 256×256,
  ≥ 2 кадров (`is_animated`), `loop=0`, ненулевая длительность, размер ≤ 2.5 МБ и
  SHA-1-совпадение с исходником в `gifs-research`. Итог: **97 PNG + 73 GIF = 170 файлов**.

**Как отключить/заменить GIF:**

- Полностью отключить GIF у героини: удалить строки её GIF из `art-sources/gifs-research/manifest.json`
  (`items[]` с её `id`) и пересобрать `py tools/art/build_art.py` → `build_art.py` сам
  удалит лишние `gif-*.gif` и их записи из `stickers.json` и `manifest.json`.
- Заменить один GIF: положить новый файл 256×256 GIF в
  `art-sources/gifs-research/<id>/<mood>.gif` и обновить запись в
  `gifs-research/manifest.json` (`kazusa_look`, `description`, `source_page`, `direct_url`,
  `frames`, `duration_s`, `size_bytes`), затем пересобрать. Без правки манифеста
  `verify_art.py` сообщит о расхождении SHA-1 или метаданных.
- Если движок/UI не покажет GIF: запасной вариант из `docs/GIFS-RESEARCH.md` §6.7 —
  взять `direct_url` (mp4) или перекодировать в WebP/MP4. `stickers.json` и имена
  `gif-*` при этом не меняются.
- PNG-часть (`picks.json`, 97 файлов) от GIF не зависит; `build_art.py` собирает и то,
  и другое за один запуск.

| # | id | Героиня | PNG | GIF | `gif-*` реакции |
|---|----|---------|-----|-----|-----------------|
| 1 | `special_week` | Спешл Уик | 6 | 4 | `gif-excited`, `gif-smile`, `gif-wave`, `gif-hungry` |
| 2 | `silence_suzuka` | Сайленс Сузука | 4 | 4 | `gif-peace`, `gif-smile`, `gif-calm`, `gif-thinking` |
| 3 | `oguri_cap` | Огури Кап | 5 | 4 | `gif-hungry`, `gif-happy`, `gif-sleepy`, `gif-tea` |
| 4 | `tamamo_cross` | Тамамо Кросс | 4 | 4 | `gif-happy`, `gif-laughing`, `gif-shrug`, `gif-smile` |
| 5 | `daitaku_helios` | Дайтаку Гелиос | 5 | 4 | `gif-happy`, `gif-confident`, `gif-laugh`, `gif-peace` |
| 6 | `daiichi_ruby` | Дайичи Руби | 5 | 4 | `gif-smile`, `gif-wave`, `gif-clap`, `gif-peace` |
| 7 | `tm_opera_o` | Т.М. Опера О | 4 | 4 | `gif-sleepy`, `gif-thinking`, `gif-laughing`, `gif-wink` |
| 8 | `meisho_doto` | Мэйшо Дото | 4 | 4 | `gif-hungry`, `gif-smile`, `gif-wave`, `gif-shy` |
| 9 | `grass_wonder` | Грасс Вондер | 3 | 3 | `gif-excited`, `gif-surprised`, `gif-chibi-dance` |
| 10 | `el_condor_pasa` | Эль Кондор Паса | 3 | 2 | `gif-surprised`, `gif-dance` |
| 11 | `tokai_teio` | Токай Тэйо | 4 | 2 | `gif-wave`, `gif-dance` |
| 12 | `mejiro_mcqueen` | Меджиро Маккуин | 3 | 3 | `gif-wave`, `gif-shy`, `gif-chibi-dance` |
| 13 | `mejiro_palmer` | Меджиро Палмер | 3 | 2 | `gif-heart`, `gif-wave` |
| 14 | `gold_ship` | Голд Шип | 4 | 3 | `gif-happy`, `gif-smug`, `gif-chibi-dance` |
| 15 | `hishi_amazon` | Хиши Амазон | 3 | 2 | `gif-peace`, `gif-eating` |
| 16 | `symboli_rudolf` | Симболи Рудольф | 3 | 2 | `gif-think`, `gif-chibi-dance` |
| 17 | `air_groove` | Эйр Грув | 3 | 2 | `gif-heart`, `gif-eating` |
| 18 | `daiwa_scarlet` | Дайва Скарлет | 3 | 2 | `gif-wave`, `gif-pout` |
| 19 | `vodka` | Водка | 3 | 2 | `gif-smile`, `gif-shy` |
| 20 | `inari_one` | Инари Ван | 5 | 2 | `gif-smile`, `gif-wave` |
| 21 | `winning_ticket` | Уининг Тикет | 3 | 2 | `gif-excited`, `gif-happy` |
| 22 | `nice_nature` | Найс Нейчур | 3 | 2 | `gif-smile`, `gif-wave` |
| 23 | `rice_shower` | Райс Шауэр | 4 | 3 | `gif-wave`, `gif-smile`, `gif-cheer` |
| 24 | `haru_urara` | Хару Урара | 4 | 3 | `gif-smile`, `gif-thumbsup`, `gif-chibi-dance` |
| 25 | `admira_vega` | Адмайр Вега | 3 | 2 | `gif-smile`, `gif-sleepy` |
| 26 | `agnes_tachyon` | Агнес Тахион | 3 | 2 | `gif-smile`, `gif-chibi` |

Полные описания анимаций, длительности, Tenor ID и ссылки — в
`art-sources/gifs-research/manifest.json`, `art-sources/manifest.json` (блок `gifs`) и
`docs/GIFS-RESEARCH.md` (§4 — все 73 GIF, §5 — нюансы: fade-переходы в `peace`,
пиксель-арт `silence_suzuka/thinking`, chibi-танец у джубокса и т. п.).

## Таблица по 26 героиням

Столбец «Аватар» — исходный файл `(Icon).png` с umamusu.wiki (уменьшен до 512×512).
Типы стикеров: `in-game EN` / `in-game JP` — официальные игровые штампы; `LINE 2x` —
чиби с официального LINE CDN (файл `line_*.png` в `art-sources/stickers-research/<id>/`);
`LINE 1x` — старый LINE-штамп с вики (номер = имя файла в `cache/umamusu-wiki/stamps/`);
`SigStick` — резерв из `stickers-research/<id>/sigstick_*.png` (перезалив официального
in-game стикера); `petit` — `Game Asset petit chr <номер>`. Для research-строк полный
путь: `art-sources/stickers-research/<id>/<файл>` (`ingame_<имя>.png`, `line_<имя>.png`,
`sigstick_<имя>.png`).

| # | id | Героиня | Аватар | Стикеров | Стикеры: имя — тип, исходник |
|---|----|---------|--------|----------|------------------------------|
| 1 | `special_week` | Спешл Уик | `Special Week (Icon).png` | 6 | `thanks` (in-game EN, 100001GL); `happy` (LINE 2x, hello); `hungry` (LINE 2x, dinner); `sorry` (LINE 2x, sorry); `snack` (LINE 2x, carrot); `crying` (LINE 2x, crying) |
| 2 | `silence_suzuka` | Сайленс Сузука | `Silence Suzuka (Icon).png` | 4 | `hello` (in-game EN, 100002GL); `smile` (LINE 2x, smile); `thanks` (LINE 2x, thanks); `cheerful` (petit, 1002 100230 0011) |
| 3 | `oguri_cap` | Огури Кап | `Oguri Cap (Icon).png` | 5 | `happy` (in-game JP, 100007); `sorry` (LINE 2x, sorry); `laughing` (petit, 1006 100601 0011); `calm` (petit, 1006 100646 0010); `hungry` (SigStick, sigstick_hungry) |
| 4 | `tamamo_cross` | Тамамо Кросс | `Tamamo Cross (Icon).png` | 4 | `surprised` (in-game EN, 100048GL); `laughing` (petit, 1021 102101 0011); `smug` (petit, 1021 102101 0010); `happy` (petit, 1021 102143 0011) |
| 5 | `daitaku_helios` | Дайтаку Гелиос | `Daitaku Helios (Icon).png` | 5 | `okay` (LINE 1x, 413197354); `excited` (in-game JP, ingame_excited_jp); `laughing` (petit, 1065 106501 0011); `smug` (petit, 1065 106520 0010); `happy` (petit, 1065 106520 0011) |
| 6 | `daiichi_ruby` | Дайичи Руби | `Daiichi Ruby (Icon).png` | 5 | `content` (petit, 1085 108501 0010); `determined` (in-game JP, ingame_determined_jp); `happy` (petit, 1085 108501 0011); `shy` (petit, 1085 108520 0011); `elegant` (petit, 1085 108520 0010) |
| 7 | `tm_opera_o` | Т.М. Опера О | `T.M. Opera O (Icon).png` | 4 | `smug` (in-game JP, 100013); `proud` (LINE 2x, sparkle); `laughing` (petit, 1015 101501 0011); `confident` (petit, 1015 101510 0010) |
| 8 | `meisho_doto` | Мэйшо Дото | `Meisho Doto (Icon).png` | 4 | `sorry` (in-game EN, 100046GL); `laughing` (petit, 1058 105801 0011); `excited` (petit, 1058 105840 0011); `calm` (petit, 1058 105801 0010) |
| 9 | `grass_wonder` | Грасс Вондер | `Grass Wonder (Icon).png` | 3 | `sorry` (in-game EN, 100039GL); `please` (LINE 2x, please); `laughing` (petit, 1011 101101 0011) |
| 10 | `el_condor_pasa` | Эль Кондор Паса | `El Condor Pasa (Icon).png` | 3 | `excited` (in-game EN, 100006GL); `okay` (LINE 2x, ok); `laughing` (petit, 1014 101401 0011) |
| 11 | `tokai_teio` | Токай Тэйо | `Tokai Teio (Icon).png` | 4 | `happy` (in-game EN, 100010GL); `hello` (LINE 2x, hello); `cheer` (LINE 2x, cheer); `agree` (LINE 2x, agree) |
| 12 | `mejiro_mcqueen` | Меджиро Маккуин | `Mejiro McQueen (Icon).png` | 3 | `surprised` (in-game JP, 100017); `smug` (LINE 2x, smug); `smile` (LINE 2x, smile) |
| 13 | `mejiro_palmer` | Меджиро Палмер | `Mejiro Palmer (Icon).png` | 3 | `happy` (in-game EN, 100059GL); `excited` (LINE 1x, 413197364); `laughing` (petit, 1064 106401 0011) |
| 14 | `gold_ship` | Голд Шип | `Gold Ship (Icon).png` | 4 | `fired-up` (in-game EN, 100009GL); `supportive` (LINE 2x, otukare); `laughing` (petit, 1007 100701 0011); `teasing` (LINE 2x, sign) |
| 15 | `hishi_amazon` | Хиши Амазон | `Hishi Amazon (Icon).png` | 3 | `confident` (in-game EN, 100028GL); `annoyed` (LINE 2x, angry); `laughing` (petit, 1012 101201 0011) |
| 16 | `symboli_rudolf` | Симболи Рудольф | `Symboli Rudolf (Icon).png` | 3 | `smug` (in-game EN, 100014GL); `confident` (LINE 2x, confident); `happy` (petit, 1017 101701 0011) |
| 17 | `air_groove` | Эйр Грув | `Air Groove (Icon).png` | 3 | `stern` (in-game EN, 100041GL); `thinking` (LINE 2x, understand); `happy` (petit, 1018 101801 0011) |
| 18 | `daiwa_scarlet` | Дайва Скарлет | `Daiwa Scarlet (Icon).png` | 3 | `determined` (in-game EN, 100012GL); `cheerful` (LINE 2x, morning); `charging` (SigStick, sigstick_charging_en) |
| 19 | `vodka` | Водка | `Vodka (Icon).png` | 3 | `crying` (in-game JP, 100004); `confused` (LINE 1x, 413197362); `confident` (LINE 1x, 61500323) |
| 20 | `inari_one` | Инари Ван | `Inari One (Icon).png` | 5 | `smug` (in-game EN, 100060GL); `laughing` (petit, 1034 103401 0011); `calm` (petit, 1034 103443 0010); `playful` (SigStick, sigstick_tehee_en); `love` (SigStick, sigstick_love_jp) |
| 21 | `winning_ticket` | Уининг Тикет | `Winning Ticket (Icon).png` | 3 | `crying` (in-game EN, 100038GL); `laughing` (petit, 1035 103501 0011); `happy` (petit, 1035 103516 0011) |
| 22 | `nice_nature` | Найс Нейчур | `Nice Nature (Icon).png` | 3 | `happy` (in-game EN, 100027GL); `surprised` (SigStick, sigstick_shocked); `reassuring` (LINE 1x, 664604281) |
| 23 | `rice_shower` | Райс Шауэр | `Rice Shower (Icon).png` | 4 | `nervous` (in-game JP, 100003); `sorry` (LINE 1x, 413197359); `thinking` (LINE 1x, 413197338); `determined` (SigStick, sigstick_with_feeling_en) |
| 24 | `haru_urara` | Хару Урара | `Haru Urara (Icon).png` | 4 | `happy` (in-game EN, 100018GL); `laughing` (petit, 1052 105201 0011); `excited` (petit, 1052 105210 0011); `determined` (LINE 2x, dont_give_up) |
| 25 | `admira_vega` | Адмайр Вега | `Admire Vega (Icon).png` | 3 | `thinking` (in-game EN, 100064GL); `happy` (petit, 1033 103301 0011); `shy` (petit, 1033 103346 0011) |
| 26 | `agnes_tachyon` | Агнес Тахион | `Agnes Tachyon (Icon).png` | 3 | `smug` (in-game EN, 100023GL); `sleepy` (petit, 1032 103202 0010); `happy` (petit, 1032 103201 0011) |

Точные ссылки, `source_url`, `origin`, `text` и полные имена файлов для всех — в
`art-sources/manifest.json`.

Заметки по героиням:

- **Daitaku Helios** и **Daiichi Ruby** — получили свои единственные официальные
  in-game JP-штампы (`excited`, `determined`), как рекомендовал research; остальные
  стикеры у них — чистые LINE/чиби-спрайты. У Дайичи Руби по-прежнему 4 «мягких»
  petit-стикера (`content/happy/shy/elegant`) плюс решительный in-game JP.
- **Gold Ship** — 75 файлов в Stamps вики, но по фильтру проходят только 3–4:
  in-game EN, LINE 2× `line_otukare`, LINE 2× `line_sign` (табличка «ボケろ») и petit
  `laughing`. Остальные 71 — старый аниме-LINE-пак.
- **Daiwa Scarlet `charging`**, **Inari One `playful`**, **Rice Shower `determined`** —
  SigStick с белым фоном, оформлены белой скруглённой карточкой (радиус 22 px) на
  прозрачном 256×256; углы прозрачные, лицо и текст не обрезаны.
- **Oguri Cap `hungry`**, **Inari One `love`**, **Nice Nature `surprised`** — SigStick
  с прозрачным фоном, вписаны как обычные стикеры (обрезка пустых полей).
- **Mejiro Palmer `excited`** (`413197364`), **Vodka `confused`/`confident`**,
  **Rice Shower `sorry`/`thinking`**, **Nice Nature `reassuring`** — оставшиеся LINE 1× с
  вики: у research нет более чистых чиби-альтернатив для этих эмоций; это короткие
  официальные LINE-стикеры с одним персонажем (не групповые и не пошлые).

## Как Kazusa использует аватарки и стикеры

- **Аватар:** `world/shiokaze/workspaces/<id>/avatar.png` — квадратный PNG 512×512,
  Kazusa показывает его в чате и списке чатов. У всех 26 героинь файл есть.
- **Стикер в сообщении:** героиня пишет в `text` отдельной строкой
  `[sticker=<name>]`; Kazusa берёт `workspaces/<id>/stickers/<name>.<ext>`
  (PNG, GIF, WebP…), подставляет `look` из `stickers.json` в alt-текст
  (`<Name>, <look>`) и отдаёт картинку по
  `/kazusa/sticker?id=<id>&name=<name>&v=<mtime>`. В чате стикер показывается
  примерно 128 px, поэтому все имена и `look` короткие, а картинки читаются в
  уменьшенном виде.
- **GIF:** отправляются так же — `[sticker=gif-excited]`, `[sticker=gif-hungry]` и т. п.
  Имя файла `gif-<mood>.gif`; поскольку префикс `gif-` не объявлен в `outfits`, GIF
  доступны всегда. Kazusa отдаёт `image/gif` и показывает анимацию в чате; `look`
  начинается с `<mood>, animated GIF reaction: …`.
- **Имена:** только `mood` (lowercase, дефисы) или `gif-<mood>`; `outfits` не
  объявляются, поэтому префиксов одежды нет и все стикеры (включая GIF) доступны в
  обычной одежде.
- **Формат файлов:** 256×256 PNG RGBA (прозрачный фон или прозрачные углы скруглённой
  белой карточки SigStick) и 256×256 анимированные GIF (`loop=0`).
  `verify_art.py` проверяет размер, альфу/анимацию, имена, `look`, лимиты PNG 4–6 / 3–5,
  наличие всех 73 GIF из `gifs-research`, совпадение с `manifest.json`, уникальность
  GIF между героинями и принадлежность каждого файла героине. Итог: **97 PNG + 73 GIF
  = 170 файлов**.
- Примеры использования в промпте/чате:
  - `[sticker=thanks]` → «Special Week, thanks, beaming with eyes squeezed shut…»
  - `[sticker=gif-excited]` → «Special Week, excited, animated GIF reaction: Special Week
    pumps her fist with a bright, beaming smile and bounces happily»
  - `[sticker=happy]`, `[sticker=sorry]`, `[sticker=excited]`, `[sticker=determined]`,
    `[sticker=charging]`, `[sticker=thinking]`, `[sticker=crying]`, `[sticker=gif-smile]`,
    `[sticker=gif-wave]`, `[sticker=gif-peace]` (у кого есть).

## Как перезапустить / обновить

Нужен Python 3.10+ (проверено на 3.13) и Pillow (уже установлен; при необходимости
`py -m pip install -r tools/art/requirements.txt`). Node/ImageMagick не требуются.
Все команды можно запускать из любой папки — скрипты сами находят корень проекта.

```powershell
# 1. Скачать/докачать оригиналы umamusu.wiki в art-sources/cache/ (research-файлы уже лежат в art-sources/stickers-research/ и art-sources/gifs-research/)
py tools/art/fetch_art.py                # кэш переиспользуется, качает только недостающее
py tools/art/fetch_art.py --refresh      # перезапросить метаданные вики (если что-то поменялось)
py tools/art/fetch_art.py --only oguri_cap

# 2. Поправить выбор PNG в tools/art/picks.json (имя настроения, источник stamp/petit/research, файл, look);
#    GIF берутся автоматически из art-sources/gifs-research/manifest.json

# 3. Собрать аватарки, PNG-стикеры, скопировать GIF, stickers.json, manifest.json и листы проверки
py tools/art/build_art.py
py tools/art/build_art.py --only special_week   # пересобрать одну героиню
py tools/art/build_art.py --no-sheets           # без contact-sheets

# 4. Проверить всё, что читает Kazusa (аватарки, 97 PNG, 73 GIF, stickers.json, manifest)
py tools/art/verify_art.py
```

`build_art.py` безопасно перезаписывает только `avatar.png`, `stickers/*.png`,
`stickers/gif-*.gif` и `stickers/stickers.json` в `world/shiokaze/workspaces/<id>/`;
устаревшие файлы стикеров в этой папке (если имя убрали из `picks.json` или из
`gifs-research/manifest.json`) удаляются. `MEMORY.md` и `wiki/` других агентов не
затрагиваются. Research-исходники агента №5 только читаются по ссылке из `picks.json`
(`"source": "research", "file": "<id>/<файл>"`); в манифест попадают их `origin`,
`source_url`, `page_url`, `text` из `art-sources/stickers-research/manifest.json`.
GIF-исходники агента №6 читаются из `art-sources/gifs-research/manifest.json`,
копируются в `stickers/gif-<mood>.gif` и попадают в `manifest.json` (блок `gifs`,
`source_page`, `tenor_id`, `direct_url`, `look`).

Что делает каждый скрипт:

- **`fetch_art.py`** — читает `data/characters.json`, для каждого id запрашивает
  `action=query&prop=images` страницы и галереи, `action=parse&prop=text` для
  `<Name>/Gallery` (секция Stamps парсится из HTML), `imageinfo` для URL/размеров,
  качает `Main/Race/Stage/Proto`, `(Icon).png`, `Alt Full`, все
  `Game Asset chara stand` и `Game Asset petit chr`, а также все Stamps (кэш
  `stamps/` общий по имени файла). Метаданные — в `cache/umamusu-wiki/metadata.json`.
- **`build_art.py`** — по `picks.json` делает `avatar.png` (квадратный `(Icon)`,
  LANCZOS до 512), стикеры и `stickers.json` с `look`. In-game 256×256 сохраняются
  пиксель-в-пиксель; LINE 2× и прозрачные SigStick обрезаются по пустым полям и
  вписываются в 256×256 с сохранением пропорций (отступ 4 px); белые SigStick
  превращаются в белую скруглённую карточку (радиус 22 px, отступ 4 px) на прозрачном
  квадрате; petit chr — отступ 6 px. Затем копирует все GIF героини из
  `art-sources/gifs-research/<id>/` в `stickers/gif-<mood>.gif` и добавляет в
  `stickers.json` записи `"gif-<mood>": { "look": "<mood>, <kazusa_look>" }`.
  Также пишет `manifest.json` (PNG-блок `stickers`, GIF-блок `gifs`, итоги 97/73/170) и
  `contact-sheets/final_<id>.jpg` (аватар + PNG-стикеры + первые кадры GIF).
- **`verify_art.py`** — читает итог как Kazusa: аватарки; PNG-стикеры (размер, альфа,
  имена, `look`, лимиты core 4–6 / остальные 3–5, принадлежность её источникам);
  GIF-реакции (файл `gif-<mood>.gif`, формат GIF, 256×256, ≥ 2 кадров, `loop=0`,
  длительность, SHA-1-совпадение с `gifs-research`, solo-принадлежность героине,
  отсутствие общих GIF, `gif-` не в `outfits`, `look` по шаблону); `stickers.json`
  (ключи = все PNG + GIF, look начинается с настроения, без имён других героинь);
  `manifest.json` и итоги (`stickers_png: 97`, `gifs: 73`, `sticker_files_total: 170`).
  Возвращает код 1 при ошибке.

## Ограничения и что осталось

- Официальные ассеты принадлежат Cygames; публикация мира с ними — на усмотрение
  автора и только в личном некоммерческом контексте.
- GIF-реакции — пользовательские загрузки Tenor с кадрами из аниме/Cinderella Gray,
  3D in-game сцен и фанатских рендеров (не официальные ассеты Cygames «напрямую»);
  подробности и нюансы (fade-переходы в `peace`, пиксель-арт `silence_suzuka/thinking`,
  chibi-танец у джубокса, подрезанные 19 GIF) — в `docs/GIFS-RESEARCH.md` §5. Все 73
  проверены агентом №6 как solo и прошли фильтр вкуса; в боевой набор перенесены все.
- Суммарный размер стикеров в world: 97 PNG ≈ 6.8 МБ + 73 GIF ≈ 39.5 МБ ≈ **46.3 МБ**
  (максимальный GIF 1.26 МБ, лимит verify 2.5 МБ).
- SigStick-файлы (6 шт.) ниже разрешением (170–305 px) и на 256×256 слегка
  масштабированы; три из них — белые карточки, а не прозрачный фон.
- У 7 героинь нет EN-версии in-game штампа (Огури, Гелиос, Руби, Опера, Маккуин,
  Водка, Райс); используются JP-версии с короткими/отсутствующими надписями и
  чистые LINE-чиби. У Гелиоса и Руби JP-надпись крупная, но это их единственные
  официальные in-game стикеры, добавленные по рекомендации research.
- У `Nice Nature` `reassuring` (`664604281`) и у `Rice Shower` `sorry`/`thinking` —
  LINE 1× с вики в «аниме»-манере, не чиби; более чистых альтернатив для этих эмоций
  в research нет, а удалять их без замены значило бы нарушить минимум 3 стикера.
- `Game Asset chara stand` (костюмные бюсты 512×512) и полноростовые `Main/Race/Stage/Proto`
  лежат в кэше и манифесте, но в стикеры не пошли (см. выше); при желании их можно
  добавить в `picks.json` как `"source": "charastand"` или использовать для
  будущих портретов/визуальных новелл.
