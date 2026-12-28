# tools/art — аватарки и стикеры Shiokaze

Полная документация: [`docs/ART-AND-STICKERS.md`](../../docs/ART-AND-STICKERS.md).

## Состав

| Файл | Назначение |
|------|------------|
| `fetch_art.py` | качает метаданные и оригиналы с umamusu.wiki в `art-sources/cache/umamusu-wiki/` |
| `picks.json` | ручной выбор PNG-стикеров: для каждой героини список (`name`, `source`, `file`, `look`) |
| `build_art.py` | собирает `avatar.png`, `stickers/<mood>.png`, копирует `stickers/gif-<mood>.gif` из `art-sources/gifs-research/`, пишет `stickers.json`, `manifest.json`, контактные листы |
| `verify_art.py` | проверяет аватарки, PNG (размеры/альфа/имена/лимиты), GIF (GIF 256×256, анимация, loop=0, SHA-1 с источником, solo), `stickers.json`, `manifest.json` (97 PNG + 73 GIF = 170) |
| `requirements.txt` | единственная зависимость — Pillow |

## Рецепт

Из любой папки (Python 3.10+, Pillow):

```powershell
py tools/art/fetch_art.py          # 1. кэш оригиналов + metadata.json (--refresh — перезапросить вики)
py tools/art/build_art.py          # 2. собрать всё по picks.json
py tools/art/verify_art.py         # 3. проверить (должно быть "OK: all checks passed.")
```

Точечно:

```powershell
py tools/art/fetch_art.py --only oguri_cap
py tools/art/build_art.py --only oguri_cap --no-sheets
```

## Правила выбора (кратко)

- Только официальные ассеты: umamusu.wiki (`(Icon).png` → аватар; Stamps in-game EN/JP,
  LINE, `Game Asset petit chr` → стикеры), 2× LINE-чиби из `art-sources/stickers-research`
  и SigStick-резерв оттуда же (только чистые чиби, не хуже текущих).
- Один персонаж в кадре — только сама героиня, без групповых/парных сцен, аниме-кадров
  и кринжа; короткая надпись, `look` начинается с настроения.
- Стартовая восьмёрка — 4–6 PNG-стикеров, остальные — 3–5 (обычно 3–4).
- Имена — `lowercase-english-mood` (или `gif-<mood>.gif` для GIF), `outfits` не используются
  (префикс `gif-` в `outfits` не объявляется — GIF доступны всегда).
- Белые SigStick-картинки оформляются белой скруглённой карточкой на прозрачном 256×256.
- GIF-реакции берутся не из `picks.json`, а из `art-sources/gifs-research/manifest.json`:
  все 73 файла копируются в `stickers/gif-<mood>.gif` (по 4 у стартовой восьмёрки, по 2–3
  у остальных), `look` = `"<mood>, <kazusa_look>"`. Только свои GIF героини (`solo_ok`,
  `characters_in_frame == [id]`). Чтобы отключить GIF — убрать запись из
  `gifs-research/manifest.json` и пересобрать.

## Формат `picks.json`

```json
{
  "characters": {
    "special_week": {
      "stickers": [
        { "name": "thanks", "source": "stamp", "file": "100001GL.png",
          "look": "thanks, beaming with eyes squeezed shut ..." },
        { "name": "cheerful", "source": "petit",
          "file": "Game Asset petit chr 1002 100230 0011.png",
          "look": "cheerful, smiling with eyes closed ..." }
      ]
    }
  }
}
```

- `source: "stamp"` — имя файла из `art-sources/cache/umamusu-wiki/stamps/`
  (обязательно из секции Stamps галереи этой героини).
- `source: "research"` — файл внутри `art-sources/stickers-research/`
  (`<id>/line_*.png`, `<id>/ingame_*.png`, `<id>/sigstick_*.png`); берётся из
  `art-sources/stickers-research/manifest.json` (должен быть `style_ok: true`).
  Источники/URL/надписи попадают в `art-sources/manifest.json`.
- `source: "petit"` — `File:Game Asset petit chr ...` из её галереи.
- `source: "charastand"` — `File:Game Asset chara stand ...` (поддерживается, в текущем наборе не используется).
- `avatar.role` — роль исходника аватарки (по умолчанию `"icon"`).

## После обновления вики

```powershell
py tools/art/fetch_art.py --refresh
py tools/art/build_art.py
py tools/art/verify_art.py
```
