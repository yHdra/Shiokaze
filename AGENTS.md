# AGENTS.md — Shiokaze для ИИ-агентов и разработчиков

## Назначение проекта

**Shiokaze («Шиоказе · За последним поворотом»)** — неофициальная некоммерческая фанатская AU по *Uma Musume: Pretty Derby* для мультиагентной симуляции **Kazusa** (движок поверх OpenClaw). В мире 26 канонических героинь, академия Трэйсен (28 мест, 34 пеших маршрута), самостоятельные умы с памятью и расписанием, тренировки, воскресные старты, встречи тренера с героинями, скачки и Discord-мессенджер. Движок **Kazusa в репозиторий не входит** — это отдельный проект (Apache 2.0, f1yingbanana и участники).

Язык текстов мира, документации и UI — **русский**. ID — английский `snake_case`.

## Карта репозитория

| Путь | Назначение |
|---|---|
| `world/shiokaze/` | Готовый мир для Kazusa: `package.json`, `cover.png`, `shared/wiki/` (26 карточек + 29 страниц локаций), `shared/skills/` (`kazusa-tools`, `shiokaze-life`), `workspaces/<id>/` (аватар, `MEMORY.md`, личная вики, `stickers/`). |
| `data/` | `characters.json`, `skills.json`, примеры `trainer.example.json`, `discord-mesh.example.json`, `discord.example.json`. |
| `docs/` | Спецификации и руководства; `trainer.html`, `tracen-map.html`. |
| `tools/` | Проверки, установщики, тесты, движки скачек/кампуса/Discord Mesh, `tools/art/`. |
| `race/` | Демо скачек: `index.html` (собранный, вручную не править), `src/`, `voices.json`. |
| `art-sources/` | Кэш оригиналов umamusu.wiki, GIF/стикер-исследования, контактные листы, `manifest.json`. |

## Источники истины

- **`data/characters.json`** — 26 героинь: ID, имена, общежития (`ritto`/`miho`), стили, связи. Сверяться с ним при любых правках состава.
- **`world/shiokaze/shared/wiki/characters/*.md`** — 26 общих карточек (публичное описание + `Inner voice`). **`concepts/*.md`** — 29 страниц карты: обзорная `tracen` + 28 мест; рёбра объявляются один раз.
- **`world/shiokaze/workspaces/<id>/`** — личное пространство героини: `avatar.png`, `MEMORY.md` (Lately / Goals / Plans), `wiki/` (отношения и места), `stickers/` + `stickers.json`.
- **`world/shiokaze/shared/skills/`** — инструкции инструментов Kazusa для мира (`kazusa-tools`, `shiokaze-life`).
- **`world/shiokaze/package.json`** — `defaultCharacters` (ровно стартовая восьмёрка), язык `ru`, описание мира.
- **`data/skills.json`** — навыки для скачек; **`docs/`** — правила и спецификации; **`tools/`** — исполняемая логика и проверки.
- **`race/src/*` + `tools/race-core.mjs`, `tools/race-story.mjs`** — исходники демо; `race/index.html` пересобирается `node tools/build-race-demo.mjs`.

## Что можно и чего нельзя менять

- **Не переписывать без нужды карточки 26 героинь**, их памяти, личные вики и стикеры: они выверены по канону и проверкам. Осознанная правка — с обновлением `docs/CANON-SOURCES.md` и прогоном тестов.
- **Не смешивать канон Blue Archive / других франшиз и оригинальный Shiokaze.** Shiokaze — AU по Uma Musume; не добавлять оригинальных героинь, не менять канонические ID, имена и написание («Хиши Амазон» — через «ш»).
- **Не создавать копии сознания героинь для Discord** и других внешних каналов: сознания, память, карточки и расписание живут только в Kazusa. Discord — лишь транспорт реплик.
- Не менять стартовую восьмёрку в `defaultCharacters`, не трогать версию формата мира без необходимости.
- Не редактировать вручную сгенерированные файлы (`race/index.html`, кэш `art-sources/cache/`): правьте исходники и пересобирайте.
- `docs/HANDOFF.md` и `docs/Shiokaze-Master-Prompt.md` — исторические материалы раннего этапа; повторно генерировать мир по ним не нужно.
- Сохраняйте чужие правки и существующие сохранения; минимальные диффы, стиль соседнего кода (ESM `.mjs`/`.ts`, 2 пробела, одинарные кавычки).

## Тесты и проверки

Перед коммитом запускайте из корня Shiokaze то, что относится к вашим правкам:

```powershell
node --test tools                       # все автотесты (сейчас 79)
node tools/check-world.mjs              # целостность мира
node tools/check-map.mjs                # карта: 29 страниц, 28 мест, 34 ребра, стартовая восьмёрка
node tools/build-race-demo.mjs --check  # актуальность race/index.html
```

С установленной копией Kazusa (`$K`):

```powershell
node tools/campus-install.mjs check $K
node tools/check-campus.mjs $K
node tools/check-kazusa.mjs $K
node tools/campus/plans-playtest.mjs $K --ui   # сценарий встреч без модели, сервера и Discord
node tools/discord-mesh-install.mjs check $K
node tools/discord-mesh.mjs check
SHIOKAZE_ENGINE=$K node --test --test-isolation=none tools/discord-mesh-core.test.mjs
```

Без движка: `node tools/discord-mesh.mjs demo`, `node tools/race-smoke.mjs`, `node tools/race-cli.mjs demo`. Арт: `py tools/art/verify_art.py` (Python + Pillow + `art-sources`). **Не ослабляйте тесты ради зелёного результата**; интеграционные тесты не заменяют живую модель и браузер.

## Секреты и приватность

- **Никогда не коммитить и не публиковать:** `.local/` (токен бота `discord-mesh-token.txt`, `discord-mesh.json`, `discord-mesh/state.json` с токеном вебхука, `link-codes.json`, `players/`, временные `origin-*`), `.env*`, `openclaw.json*`, `.state/`, `state.json`, `link-codes.json`, `*.sqlite3`, `*.log`, `*.bak-*`, `*.pem`, `*.key`, `Kazusa/`, `node_modules/`, `.next/`, `dist/`, `__pycache__/`. Всё перечисленное уже в `.gitignore` — не ослабляйте его.
- Токен бота передаётся только через переменную окружения `SHIOKAZE_DISCORD_TOKEN`; токен вебхука хранится только в `.local/discord-mesh/state.json`. В коде, документации, тестах, логах и issue — только заглушки.
- **Не отправлять секреты моделям**, во внешние сервисы и в чат; не вставлять реальные токены в примеры. При утечке — отозвать токен, а не «прятать» его.
- Не публиковать `.state` и сохранения Kazusa, включая `apps/kazusa/world/.state/shiokaze/results.json`.

## Работа с Kazusa

- Движок ставится **отдельно**: чистая копия с зависимостями (`git clone https://github.com/f1yingbanana/kazusa.git $K; npm --prefix $K ci`). Не копируйте движок в репозиторий Shiokaze.
- Установщики меняют исходники **выбранной** копии и делают резервные копии (`*.shiokaze-mesh-original` и др.); перед `install`/`restore` **остановите сервер**, работайте только на дереве исходников. `restore` возвращает изменённые файлы, сохраняя данные игры. Миграция существующих сохранений не предусмотрена — для новой версии держите отдельную копию.
- `node tools/setup-world.mjs $K [trainer_<id>]` создаёт локальный шаблон в `.local/origin-*/world`, клонирует его в `apps/kazusa/world` и вызывает настройку Kazusa; `node tools/campus-ui.mjs install|restore $K` ставит/снимает кнопку «Встреча»; `node tools/campus-install.mjs check|install|restore $K` — расширение кампуса и планов; `node tools/discord-mesh-install.mjs check|install|restore $K` — Discord Mesh.
- Старый мост (`tools/discord-install.mjs`, `tools/discord-adapter.txt`, `docs/DISCORD.md`) — отдельный режим; его установщик и новый Mesh не запускайте одновременно.
- Не подменяйте файлы действующего мира и не переносите в новую копию чужие ключи, `.state` и `openclaw.json`.

## Брендинг Шиокезе и обновления

Правки брендинга и отвязки от инфраструктуры Kazusa внесены в **установленную копию** `C:\Games\Shiokaze` (движок в этот репозиторий не входит; при переустановке из нового архива их нужно повторить или перенести):

- **Пользовательский бренд — «Шиоказе»**: строки в `apps/web/messages/*.json`, hardcoded-сообщения веб-клиента, строки и описания плагина, имя плагина в `openclaw.plugin.json`, сообщения Discord-моста и `webhook`-имя переведены с `Kazusa` на `Шиоказе`.
- **Наши ссылки**: GitHub — `https://github.com/yHdra/Shiokaze`, Discord — `https://discord.gg/vnb7GVFb`. Ссылки на Kazusa Cloud, апстримный GitHub, Discord, X и QQ из интерфейса удалены.
- **Сетевые обращения к Kazusa убраны**: `scripts/update.mjs` смотрит в `yHdra/Shiokaze` (не в `f1yingbanana/kazusa`), development-автообновление отключено, перед применением архива проверяется наличие `apps/web/package.json`; `apps/kazusa/world-sources.json` не содержит реестр `openrp.ai` (`"registries": []`); `STARTER_ORIGIN`, `starter/package.json`, ссылки в настройках и `discord-mesh` User-Agent указывают на наш репозиторий; `Kazusa/VERSION` = `1.4`.
- **Обновления через кнопку**: чтобы она реально скачивала сборку, в `yHdra/Shiokaze` нужно публиковать GitHub Release с совместимым архивом (содержащим `apps/web/package.json` и структуру приложения). Сейчас релизов нет — проверка обновлений показывает текущую версию `1.4` без ошибок.
- **OpenRP как провайдер**: эндпоинты `openrp.ai/api/v1` остаются в коде только как необязательный провайдер моделей (Jev/embeddings/voice) и не вызываются, если провайдер не выбран и ключ не задан.
- **Технические имена не переименовывать массово**: `Kazusa/`, `@kazusa/*`, `KAZUSA_*`, маршруты `/kazusa/*`, id плагина `kazusa`, лицензионные упоминания движка (Apache 2.0, f1yingbanana) оставлены для совместимости и атрибуции; в интерфейсе и внешних ссылках их нет. При правках UI заменяйте значения строк/сообщений, а не ключи и импорты.
- **После правок движка**: пересобрать плагин `node scripts/build-plugin.mjs` из `Kazusa/`, проверить веб-клиент `node ..\..\node_modules\typescript\bin\tsc -p tsconfig.json --noEmit` из `Kazusa/apps/web`, синхронизировать `tools/discord-mesh/service.mjs` с копией в `apps/kazusa/plugins/kazusa/src/discord-mesh/`, затем перезапустить игру.

## Discord Mesh: инварианты приватности

- **Invitation-only по умолчанию:** новая группа создаётся с `access: "invite"`; только явно открытая (`open: true`) доступна тренерам без приглашения. **Общий чат `#общий` — общий** для всех привязанных тренеров.
- **Тренер входит в закрытую беседу только по адресному приглашению** (`targetId` тренера + `targetDiscordId` аккаунта, срок 24 часа) **и после собственного согласия** (кнопка «Принять» или явный `/join`). Сообщение в ветке согласием не считается. Посторонним не видны список, названия, состав и история закрытых бесед; ошибки не раскрывают их существование.
- **Никаких self-bots и Administrator:** только официальный Bot API/Gateway, минимальные права, `allowed_mentions: { parse: [] }`, стикеры только из личной папки отправителя, вложения гостей отключены, фильтрация токенов/паролей/ключей.
- **Не запускать старый мост одновременно с Mesh** — оба слушают сообщения и дадут двойные реплики.
- Привязка Discord↔тренер — один аккаунт на тренера; смена аккаунта и `/unlink` отзывают старые приглашения и доступ к закрытым беседам. Состояние и токены — только в `.local/`.

## Внимание и маршрутизация

- **Общая история — всем, немедленный ход — избранным:** `Messaging` Kazusa пишет доставку в историю каждого участника беседы, но шлюз `setNotifyGate` + `MessageRouter` дают стимул Perception только **0–2** выбранным героиням (максимум 2, ноль допустим). Остальные читают историю через `get_unread_messages`/`readChat`.
- Обращение по имени → ход только адресату; спящие, тренеры и посторонние ход не получают. Учитываются активная ветка, занятость, недавние ответы, `summary`, `links`.
- Один батч дешёвой decision-модели (до 6 кандидатов), детерминированный fallback; цепочка **человек → бот1 → бот2 → стоп** (на реплику бота2 без нового сообщения человека — ноль ответов). Решение и лог цепочки переживают перезапуск; повторный `requestId`/`deliveryId` не создаёт новых записей и вызовов.
- Шлюз Mesh смотрит только беседы Mesh и не вмешивается в `direct:` и `huddle:`. **Никаких вторых копий памяти, карточек или сознаний** — единственный источник состояния героини в Kazusa.

## Планы кампуса

- Встречи живут в **личных чатах** (`direct:`), а не в группах: групповая ветка Discord даже из двух участников остаётся `group:` и планом не считается. **Не создавать синтетических DM** и **не писать в хранилище кампуса напрямую** — только через Kazusa (`shiokaze-life`/`campus`, инструменты, Taskman).
- Для `trainer_*` учитывается только доставка с серверным признаком `byPlayer`; тренер не может писать чужим именем, задавать мысли или читать личную память. Инициатор не управляет чужим расписанием; согласие требует действия второй стороны.
- 28 названий с карты, одно активное предложение на пару, срок до 7 игровых суток, окна 15/30/45/60/90 минут, 15 минут на очную фиксацию. Отказ, перенос и молчание — нормальные исходы; не приписывайте героиням мотивы и не добавляйте очков любви/наказаний.

## Публикация изменений

```powershell
git status
git add <файлы>
git commit -m "feat|fix|docs|chore: краткое описание"
git push origin main
```

Ветка — `main`, remote — `git@github-shiokaze:yHdra/Shiokaze.git` (SSH deploy key с правом записи только на этот репозиторий). Force-push и переписывание истории запрещены. Перед push проверьте `git status --ignored` и `git diff --cached --name-only`: в коммите не должно быть `.local`, токенов, `.state` и временных файлов.

### SSH-доступ агента

Push идёт через отдельный SSH-ключ `~/.ssh/id_ed25519_shiokaze`, а не через личный ключ владельца и не через HTTPS-credential GitHub, поэтому браузер не запрашивает подтверждение. В `~/.ssh/config`:

```sshconfig
Host github-shiokaze
  HostName github.com
  User git
  IdentityFile ~/.ssh/id_ed25519_shiokaze
  IdentitiesOnly yes
```

Публичный ключ добавлен в GitHub: `yHdra/Shiokaze` → Settings → Deploy keys → **Allow write access**. Приватный ключ не коммитить, не копировать в репозиторий и не выводить в чат. Не переключать remote обратно на `https://github.com/yHdra/Shiokaze.git` — иначе Git Credential Manager снова начнёт запрашивать разрешение владельца. На новой машине нужно сгенерировать свою пару ключей и добавить её публичную часть в Deploy keys (или заменить ключ в Deploy keys).
