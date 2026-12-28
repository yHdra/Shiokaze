# shared-in-game — ТОЛЬКО СПРАВОЧНЫЙ КАТАЛОГ

Здесь собраны все официальные `In-game stamp` (JP) и `In-game stamp (EN)` из разделов Stamps на
`umamusu.wiki/wiki/<Name>/Gallery` для 26 героинь: 45 файлов (26 JP + 19 EN).

**Это не общий пакет для мира.** Стикеры персональные: героиня использует только стикеры со своим
изображением. Папка нужна как каталог-справочник (какие in-game стикеры существуют, в каком языке,
какая надпись/настроение), чтобы при желании взять нужный файл в персональный набор `<id>/`
или в `world/shiokaze/workspaces/<id>/stickers/`.

- `manifest.json` — `id`, `file`, `lang`, `text`, `mood`, `style_ok` (все 45 — true), `why`, `look`, `source_url`, `page_url`.
- Раскладка: `shared-in-game/<id>/<mood>_<lang>.png` (например `special_week/thanks_en.png`).

Правило для `look` в `stickers.json`: в alt-текст Kazusa добавляет имя отправителя, поэтому `look`
должен явно описывать стикер-реакцию с изображением конкретной героини, например:
`"sticker of Special Week: chibi girl laughing happily with eyes closed, caption 'Thank you!'"`.
