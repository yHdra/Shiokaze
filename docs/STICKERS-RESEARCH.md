# Стикеры и эмоции для 26 героинь — исследование (агент №5)

Дата: 2026-12-28. Зона: `art-sources/stickers-research/**` и этот файл.
`world/shiokaze/workspaces/**`, `art-sources/cache/**`, `data/**`, `docs/ART-AND-STICKERS.md`, `docs/Shiokaze-*` — только чтение.

## 1. Коротко

- **Скачано 76 персональных кандидатов `style_ok`** (все 26 героинь покрыты, у каждой есть хотя бы 1 свой чистый чиби-стикер):
  - **45 официальных in-game** (26 JP + 19 EN) с `umamusu.wiki` — 256×256, прозрачный фон, высшее качество;
  - **24 официальных LINE-чиби** — перекачаны с официального LINE CDN в 2× (370×320, прозрачный фон) вместо вики-версий 185×160;
  - **7 чиби-стикеров через SigStick** (EN/JP-версии, которых нет в вики-галереях) — резерв, 170–305 px, часть на белом фоне.
- **120 официальных стикеров отклонено по фильтру вкуса** (аниме-арт с огромными японскими телоппами, групповые сцены, мемы-постеры; 71 из них — LINE-стикеры Голд Шип). Они не удалены, а лежат в `_review/<id>/` для аудита и не рекомендуются.
- **1 стикер на проверке**: `_review/_sigstick/_sigstick_doto_confused.png` — похож на Мэйшо Дото, но цвет глаз янтарный, атрибуция ~80 %.
- **Мало стикеров** (≤2 `style_ok`, реально «своих» чистых чиби): `daiichi_ruby` (1), `daitaku_helios` (1), `tamamo_cross`, `meisho_doto`, `tm_opera_o`, `mejiro_palmer`, `vodka`, `winning_ticket`, `admira_vega`, `agnes_tachyon` (по 2, причём у большинства это JP+EN одного и того же стикера), `oguri_cap` и `rice_shower` (по 2 официальных + по 1–2 SigStick-резерва).
- В `world/shiokaze/workspaces/<id>/stickers/` уже есть рабочие наборы (3–4 настроения на героиню, 86 файлов). См. §5: что из моих находок добавить/заменить; там же — аниме-LINE стикеры, которые сейчас в рабочих наборах, но не проходят фильтр.
- `shared-in-game/` — **только справочный каталог** in-game стикеров (см. §8). Общего пакета для мира нет: стикеры персональные, каждая героиня использует только свои.

## 2. Фильтр вкуса (`style_ok`)

Критерии из уточнений пользователя:

- **Берём:** чистый милый чиби, одна героиня в кадре (соло), крупная читаемая эмоция, простой/прозрачный фон, короткая универсальная надпись или без неё. Приоритет — официальные `In-game stamp (EN)` и `In-game stamp`, затем такие же чистые LINE-чиби.
- **Не берём:** большие японские телоппы и «кринж»-надписи, групповые/романтические сцены, скриншоты, аниме-кадры (не чиби), мемы/постеры, старомодный арт, чужие стикеры.
- Поля в `manifest.json`: `style_ok` (true/false), `notes` (почему), `mood`, `lang`, `text` (надпись), `origin`, `official`, `source_url`, `page_url`, `dims`.
- `style_ok=true` → файл в `<id>/`; `style_ok=false` → `_review/<id>/` (только для аудита, не рекомендовать).
- Все 45 in-game стикеров прошли фильтр (это и есть «эталонный» чиби-стиль); у части есть оговорки в `notes`: крупный JP-текст у JP-версий, «Cultured» у Инари и «OH THE FEELS» у Уининг Тикет — официальная, но мемноватая EN-локализация.

## 3. Что реально стоит брать (26 героинь)

Файлы указаны относительно `art-sources/stickers-research/<id>/`. Для in-game пар «JP+EN» в набор достаточно **EN-версии** (JP — альтернатива). «LINE 2×» = 370×320 с LINE CDN.

| # | id / героиня | `style_ok` | Лучшие 2–4 кандидата (файл — настроение, надпись) | Чего не хватает / комментарий |
|---|---|---|---|---|
| 1 | `special_week` Спешл Уик | 7 | `ingame_thanks_en.png` — thanks, «Thank you!» (эталон); `line_hello.png` — hello, «はーい»; `line_sorry.png` — sorry, «ごめんね»; `line_carrot.png` — snack, без текста (морковка) | Есть thanks/hello/sorry/hungry. Нет «просто смех/радость» без текста; досада — только `line_crying.png` («負けましたぁ»). `line_dinner.png`, JP-версия `ingame_thanks_jp.png` — альтернативы |
| 2 | `silence_suzuka` Сайленс Сузука | 4 | `ingame_hello_en.png` — hello, «Hello...»; `line_smile.png` — smile, без текста; `line_thanks.png` — thanks, «ありがとう» | Все 4 спокойные/мягкие; нет бурной радости или смеха. JP in-game — альтернатива |
| 3 | `oguri_cap` Огури Кап | 4 | `ingame_carrot_snack_jp.png` — carrot_snack, без текста (эталон, 256 px); `line_sorry.png` — sorry, «すまない…»; резерв: `sigstick_hungry.png` — hungry, «おなかすいた»; `sigstick_nap_en.png` — sleepy, «You earned a nap» | **Нет EN in-game** (только JP). SigStick-два — 172–187 px, один с белым фоном; брать только если очень нужны «голодная/сонная» |
| 4 | `tamamo_cross` Тамамо Кросс | 2 | `ingame_surprised_en.png` — surprised, «Da heck?!»; `ingame_surprised_jp.png` — surprised, «なんだってね！» | Только удивление (одно лицо в JP и EN). Нет радости/уверенности; LINE всё аниме или дуэты |
| 5 | `daitaku_helios` Дайтаку Гелиос | 1 | `ingame_excited_jp.png` — excited, «ヒャッホー» (in-game, 256 px) | **Всего 1 стикер**, JP, крупная надпись; два LINE — аниме-кадры. Рекомендация: добавить `ingame_excited_jp.png`; остальные эмоции — чистый кроп из официального арта (как уже сделано в world) |
| 6 | `daiichi_ruby` Дайичи Руби | 1 | `ingame_determined_jp.png` — determined, «至高へ…！さらなる» (in-game, 256 px) | **Всего 1 стикер**, JP, крупная надпись; EN нет, LINE нет. Рекомендация: взять `ingame_determined_jp.png`; остальные эмоции — кропы официального арта (в world уже 4 кропа) |
| 7 | `tm_opera_o` Т.М. Опера О | 2 | `ingame_wink_jp.png` — wink, без текста (эталон); `line_sparkle.png` — sparkle, без текста (LINE 2×) | Оба «сияющие»; нет «спасибо/привет/смех». `429766417` — группа из 4 чиби (отклонён) |
| 8 | `meisho_doto` Мэйшо Дото | 2 | `ingame_sorry_en.png` — sorry, «I'm so sorry...»; `ingame_sorry_jp.png` — sorry, «ごめんなさい…» | Только «извинение» (JP+EN одного арта). Нет радости/спокойствия; SigStick «?» — на проверке (§9) |
| 9 | `grass_wonder` Грасс Вондер | 3 | `ingame_apology_en.png` — apology, «I'M VERY SORRY»; `line_please.png` — please, «おねがいします♡»; JP-альтернатива `ingame_apology_jp.png` | Только «извинение/просьба»; нет «привет/спасибо/смех» |
| 10 | `el_condor_pasa` Эль Кондор Паса | 3 | `ingame_congrats_en.png` — congrats, «Congratulations!»; `line_ok.png` — ok, «OK»; JP-альтернатива `ingame_congrats_jp.png` («Congratulation!!») | Есть «ура/OK»; нет «спасибо/привет». `61500357` — аниме-кадр (отклонён) |
| 11 | `tokai_teio` Токай Тэйо | 5 | `ingame_greeting_en.png` — greeting, «Nice to meetcha!»; `line_hello.png` — hello, «やっほーい»; `line_cheer.png` — cheer, «最高だよ！»; `line_agree.png` — agree, «それな!!» | Хорошее покрытие; нет «спасибо/извинение». 4 аниме-кадра и дуэт отклонены |
| 12 | `mejiro_mcqueen` Меджиро Маккуин | 3 | `ingame_shock_jp.png` — shock, без текста (256 px); `line_smug.png` — smug, «なんの用ですの？»; `line_smile.png` — smile, «ハラハラさせますわ» | **Нет EN in-game** (JP only). Нет «спасибо/привет»; из 7 LINE 6 — аниме/группа/мем |
| 13 | `mejiro_palmer` Меджиро Палмер | 2 | `ingame_whats_up_en.png` — whats_up, «What's up?»; JP-альтернатива `ingame_whats_up_jp.png` («どじゃん？」) | Только один стикер (JP+EN); других эмоций нет |
| 14 | `gold_ship` Голд Шип | 4 | `ingame_victory_en.png` — victory, «Victory or Death!» (боевой азарт, не «милота», но чисто и соло); `line_otukare.png` — cheers, «おつかれ！»; опц. `line_sign.png` — teasing, «ボケろ» (табличка, шутливо-грубовато); JP-альтернатива `ingame_victory_jp.png` | **71 LINE-стикер отклонён** (аниме-Голд Шип с огромными телоппами; это в основном набор Paka Tube). Милых чиби всего 2 LINE |
| 15 | `hishi_amazon` Хиши Амазон | 3 | `ingame_cheer_en.png` — cheer, «One-on-one!»; `line_angry.png` — angry, без текста (пар из ушей — очень мило); JP-альтернатива `ingame_cheer_jp.png` («ダイヤンっ！») | Есть «бодрость/злость»; нет «спасибо/привет». Все 3 — хорошие |
| 16 | `symboli_rudolf` Симболи Рудольф | 3 | `ingame_easy_en.png` — easy, «Easy»; `line_confident.png` — confident, «そんなもの鎧袖一触だ！»; JP-альтернатива `ingame_easy_jp.png` | Есть «уверенность/легко»; нет «привет/спасибо». `429766425` (чиби с маскотом) и аниме `413197346` отклонены |
| 17 | `air_groove` Эйр Грув | 3 | `ingame_need_something_en.png` — need_something, «Need something?»; `line_understand.png` — understand, «なるほどね»; JP-альтернатива `ingame_need_something_jp.png` | Есть «строгая/поняла»; нет «привет/спасибо» |
| 18 | `daiwa_scarlet` Дайва Скарлет | 4 | `ingame_dont_give_up_en.png` — dont_give_up, «Don't give up!»; `line_morning.png` — morning, «おはよー»; резерв `sigstick_charging_en.png` — charging, «Charging...» | Хорошо; нет «спасибо/извинение». SigStick — 170×175, белый фон |
| 19 | `vodka` Водка | 2 | `ingame_splash_jp.png` — splash, без текста (комично-испуганная, 256 px); `line_please.png` — please, «頼む！よろしく» | **Нет EN in-game**; всего 2. Остальные LINE — аниме/дуэт |
| 20 | `inari_one` Инари Ван | 4 | `ingame_smug_en.png` — smug, «Cultured»; `sigstick_tehee_en.png` — playful, «Tee-hee♥»; `sigstick_love_jp.png` — love, «ラブ»; JP-альтернатива `ingame_smug_jp.png` («だねぇ〜») | Официальных всего 2 (JP+EN «Cultured» — мемноватая локализация); SigStick-два милые, но 176–181 px (один с белым фоном) |
| 21 | `winning_ticket` Уининг Тикет | 2 | `ingame_crying_cheer_en.png` — crying_cheer, «OH THE FEELS»; JP-альтернатива `ingame_crying_cheer_jp.png` («応援よろしくお願いします») | Только один стикер (JP+EN); других эмоций нет |
| 22 | `nice_nature` Найс Нейчур | 3 | `ingame_hey_en.png` — hey, «Hey»; `sigstick_shocked.png` — shocked, «!» (305 px, RGBA — лучший из SigStick); JP-альтернатива `ingame_hey_jp.png` («おいっすー») | Официальных 2 (JP+EN); SigStick «!» удачно закрывает «удивление» |
| 23 | `rice_shower` Райс Шауэр | 2 | `ingame_sweat_jp.png` — sweat, без текста (очень милый, 256 px); `sigstick_with_feeling_en.png` — determined, «With feeling!» | **Нет EN in-game**; SigStick EN — 180 px, белый фон. Официальный LINE `413197338` («しょんぼり») — не чиби |
| 24 | `haru_urara` Хару Урара | 3 | `ingame_morning_en.png` — morning, «Morning!»; `line_dont_give_up.png` — dont_give_up, «あきらめないよ 負けじゃないよ»; JP-альтернатива `ingame_morning_jp.png` | Нет «спасибо/просто смех»; LINE-надпись чуть длиннее обычной |
| 25 | `admira_vega` Адмайр Вега | 2 | `ingame_thinking_en.png` — thinking, «Hmm...»; JP-альтернатива `ingame_thinking_jp.png` («うーん») | Только один стикер (JP+EN); других эмоций нет |
| 26 | `agnes_tachyon` Агнес Тахион | 2 | `ingame_smug_en.png` — smug, «Heh»; JP-альтернатива `ingame_smug_jp.png` («ふ〜ん») | Только один стикер (JP+EN); `429766402` — дуэт (отклонён) |

### Дефицит (для кого стикеров реально мало)

- **1 стикер:** `daiichi_ruby`, `daitaku_helios` (оба — JP in-game с крупной надписью; EN и LINE нет).
- **2 стикера, из них JP+EN — один и тот же арт:** `tamamo_cross`, `meisho_doto`, `mejiro_palmer`, `winning_ticket`, `admira_vega`, `agnes_tachyon` (+ `tm_opera_o` — два разных чиби без текста, `vodka` — in-game + LINE, `rice_shower` — in-game + SigStick).
- **Нет EN-версии in-game (7):** `oguri_cap`, `daitaku_helios`, `daiichi_ruby`, `tm_opera_o`, `mejiro_mcqueen`, `vodka`, `rice_shower`.
- Для этих героинь рекомендация — **не подменять чужими стикерами**, а добирать настроения чистым кропом из официального чиби/портрета (в `art-sources/cache/umamusu-wiki/files/<id>/`: `(Icon)`, `(Main)`, `Game Asset petit chr ...` — чиби-спрайты; в world уже так сделано для Руби, Гелиос и др.).

## 4. Отклонённое (почему и где лежит)

- `_review/<id>/line_<stickerId>.png` — LINE-стикеры, отклонённые по фильтру (всего 120, in-game не отклонялись): аниме-кадры и постеры (напр. `413197335` «やりますわね», `413197334` «まかせて！»), групповые сцены (`413197368` «待機中…» — 3 героини; `429766417` «ようこそ» — 4), дуэты (`61500356` Сузука+Спе, `429766432` Райс+..., `429766418` Тэйо+..., `429766429` Маккуин+..., `413197355` «いいじゃん»), мем-постер `101009865` («YOU LOSE / WINNER WINNER»), чиби с посторонним маскотом `429766425` (Рудольф + существo).
- `_review/<id>/ingame_*.png` — не встретилось (все 45 in-game прошли), но код поддерживает.
- Голд Шип: 71 отклонённый LINE-стикер (Paka Tube / аниме-арт с крупными телоппами) — в `_review/gold_ship/`.
- Мемы и аниме-скриншоты из SigStick-паков не копировались (см. §7).

## 5. Сравнение с `world/shiokaze/workspaces/<id>/stickers/` (только чтение)

Там уже 86 файлов (3–4 настроения на героиню, `stickers.json` с `look`). Сравнение по `look` и перцептивному совпадению (`_tools/ws_compare.json`):

**Уже совпадает с моими кандидатами** (использовать не нужно): `special_week` thanks/happy(61500318)/hungry(61500339)/sorry(61500341); `silence_suzuka` hello(100002GL)/content(61500338); `oguri_cap` happy(100007), sorry(61500328); `tamamo_cross` surprised(100048GL); `tm_opera_o` smug(100013); `meisho_doto` sorry(100046GL); `grass_wonder` sorry(100039GL)/please(61500326); `el_condor_pasa` excited(100006GL)/okay(61500327); `tokai_teio` happy(100010GL); `mejiro_mcqueen` surprised(100017)/haughty(61500322); `mejiro_palmer` happy(100059GL); `gold_ship` fired-up(100009GL)/supportive(61500321); `hishi_amazon` confident(100028GL)/annoyed(61500337); `symboli_rudolf` smug(100014GL); `air_groove` stern(100041GL)/thinking(61500334); `daiwa_scarlet` determined(100012GL)/cheerful(61500324); `vodka` crying(100004)/confident(61500323); `inari_one` smug(100060GL); `winning_ticket` crying(100038GL); `nice_nature` happy(100027GL); `rice_shower` nervous(100003); `haru_urara` happy(100018GL); `admira_vega` thinking(100064GL); `agnes_tachyon` smug(100023GL).

**Рекомендую добавить в боевой набор (мои `style_ok`, которых нет в world):**

| id | Добавить (файл → предлагаемое имя настроения) | Зачем |
|---|---|---|
| `daitaku_helios` | `ingame_excited_jp.png` → `excited` | единственный официальный чиби-стикер с Гелиос; сейчас в world только аниме `okay` + кропы |
| `daiichi_ruby` | `ingame_determined_jp.png` → `determined` | единственный официальный стикер-эмоция; в world 4 кропа из арта |
| `tokai_teio` | `line_hello.png` → `hello`/`cheerful`; `line_cheer.png` → `proud`/`cheer`; `line_agree.png` → `agree` | 3 чистых LINE-чиби (370×320); заменяют аниме `confident`/`smug` |
| `mejiro_mcqueen` | `line_smile.png` → `smile`/`relieved` | чистый LINE-чиби; замена аниме `polite` («ぺこり») |
| `symboli_rudolf` | `line_confident.png` → `confident`/`cheerful` | чистый LINE-чиби; замена аниме `relaxed` и чиби-с-маскотом `cheerful` |
| `special_week` | `line_carrot.png` → `snack`/`happy`; `line_crying.png` → `defeat`/`sad` | расширяют набор (сейчас 4 настроения) |
| `silence_suzuka` | `line_thanks.png` → `thanks`; `line_smile.png` → `smile` | «спасибо» и улыбка без текста; `calm` в world — аниме-кадр |
| `gold_ship` | `line_sign.png` → `teasing` (опционально) | чистый чиби-Голд Шип с табличкой «ボケろ» (шутливо-грубовато — на усмотрение) |
| `tm_opera_o` | `line_sparkle.png` → `sparkle`/`proud` | второй чистый чиби без текста |
| `haru_urara` | `line_dont_give_up.png` → `determined` | «не сдавайся» — характерная для Хару фраза |
| `oguri_cap` | `sigstick_hungry.png` → `hungry`; `sigstick_nap_en.png` → `sleepy` | резерв (172–187 px): «голодная»/«сонная» Огури |
| `daiwa_scarlet` | `sigstick_charging_en.png` → `charging`/`tired` | резерв (170 px): «Charging...» вместо аниме `relieved` |
| `inari_one` | `sigstick_tehee_en.png` → `playful`; `sigstick_love_jp.png` → `love`/`affection` | резерв (176–181 px): подмигивание и сердечки |
| `nice_nature` | `sigstick_shocked.png` → `surprised` | 305 px RGBA — лучше аниме `surprised` («!»); в world сейчас 2 аниме-стикера |
| `rice_shower` | `sigstick_with_feeling_en.png` → `determined`/`cheer` | резерв (180 px, белый фон): бодрая Райс |

**Замечания по текущим рабочим наборам** (стикеры, которые мой фильтр не пропускает — аниме-арт LINE, не чиби):

- `silence_suzuka`: `calm` = `413197352` («おー», аниме) → можно заменить на `line_hello.png`/`line_thanks.png` или оставить, если нужна именно «спокойная волна».
- `daitaku_helios`: `okay` = `413197354` («りょ！», аниме) → заменить на `ingame_excited_jp.png`.
- `daiwa_scarlet`: `relieved` = `413197337` («ふぅ», аниме) → заменить на `sigstick_charging_en.png` или кроп.
- `tokai_teio`: `confident` = `413197334` («まかせて！»), `smug` = `664604263` («まあね♪») → аниме; заменить на `line_agree.png`/`line_cheer.png`.
- `mejiro_mcqueen`: `polite` = `413197341` («ぺこり», аниме) → заменить на `line_smile.png`.
- `mejiro_palmer`: `excited` = `413197364` («爆走!», аниме) → чистых альтернатив нет (только `ingame_whats_up`); оставить или кроп.
- `symboli_rudolf`: `relaxed` = `413197346` («おつかれ», аниме), `cheerful` = `429766425` (чиби с маскотом) → заменить на `line_confident.png`.
- `vodka`: `confused` = `413197362` («?», аниме) → чистых альтернатив нет; оставить или кроп.
- `nice_nature`: `surprised` = `664604250` (аниме), `reassuring` = `664604281` («大丈夫だって！», аниме) → `surprised` заменить на `sigstick_shocked.png`.
- `rice_shower`: `sorry` = `413197359` (аниме), `thinking` = `664604275` (аниме-кадр «おはよ〜»?) → чистых альтернатив нет; оставить/кроп.
- У `el_condor_pasa` `laughing`, у `mejiro_palmer` `laughing`, у `gold_ship` `laughing` и т. п. — это, судя по `look`, кропы официального арта (не стикеры), не ошибка, просто отметить.

(Сравнение по `look` приблизительное; если агент №4 уже заменил файлы — см. актуальный `stickers.json` в workspace.)

## 6. Источники

### 6.1. umamusu.wiki (главный источник)

- Галереи: `https://umamusu.wiki/wiki/<Name>/Gallery`, раздел **Stamps** → `In-game stamp`, `In-game stamp (EN)`, `LINE stamp`.
- API: `https://umamusu.wiki/w/api.php` (`action=query&titles=...&prop=images`, затем `imageinfo&iiprop=url|size|mime`).
- Кэш агента №4 (только чтение): `art-sources/cache/umamusu-wiki/{stamps-index.json, stamps-info.json, stamps/<file>, files/<id>/...}` — оттуда взяты все 183 уникальных файла (189 записей с учётом дублей) и прямые URL `w/images/...`.
- Итог по вики: 45 in-game (26 JP + 19 EN) + 144 LINE-записи. Все проверены визуально (контакт-листы `art-sources/contact-sheets/stamps_*.jpg`).

### 6.2. LINE STORE / LINE CDN (официальные LINE-стикеры)

- Наборы (список сверен по `https://subestamp.com/tag/ウマ娘/`), обложки `main.png` 240×240 скачаны в `_line-store-covers/`:

| Набор | product | Обложка | Что внутри для наших 26 |
|---|---|---|---|
| ウマ娘 プリティーダービー 第1レース | `25501` | `race1_25501.png` — Спешл Уик (арт 100001) | голосовые LINE-версии in-game стикеров (JP) |
| ウマ娘 プリティーダービー 第2レース | `27775` | `race2_27775.png` — Огури Кап (100007) | то же, 2-я партия |
| ウマ娘 プリティーダービー 第3レース | `30682` | `race3_30682.png` — блондинка «頑張ります!» (не из 26) | — |
| ウマ娘プリティーダービー Season2 | `23915` | `anime_s2_23915.png` — Токай Тэйо (413197347) | аниме-стикеры, 40 шт.; 413197334–413197373; почти все аниме-арт (отклонены), чиби нет |
| ウマ娘プリティーダービー Season3 | `30585` | `anime_s3_30585.png` — Китасан Блэк (не из 26) | — |
| TVアニメ『ウマ娘 プリティーダービー』 | `4032199` | `anime_s1_4032199.png` — Спешл Уик (61500318) | **40 чиби-стикеров** (id 61500318–61500357) — источник большинства чистых LINE-чиби |
| 「ぱかチューブっ!」スタンプ | `5161474` | `pakatube_5161474.png` — Голд Шип (101009846) | 40 шт., почти всё Голд Шип в аниме-стиле (отклонено) |

- Страницы `https://store.line.me/stickershop/product/<id>/ja` отдают превью только через JS; в нашем регионе/без входа список стикеров не показывается (браузерная проверка: на странице только обложка). Поэтому индивидуальные LINE-стикеры скачаны с **официального LINE CDN**: `https://stickershop.line-scdn.net/stickershop/v1/sticker/<stickerId>/iphone/sticker@2x.png` → 370×320, прозрачный PNG (в 2× лучше вики-версии 185×160). `stickerId` = имя файла в секции `LINE stamp` на вики; для 24 отобранных чиби-стикеров скачано успешно (fallback не понадобился).
- Привязка диапазонов id: `61500318–61500357` → S1 (4032199); `413197334–413197373` → Season2 (23915); `101009846–101009885` → Paka Tube (5161474) — подтверждено совпадением обложек. Для `429766398–429766437`, `495187350–495187373`, `664604250–664604289` product не резолвился (в манифесте `page_url` = галерея).

### 6.3. SigStick (резерв)

- `https://www.sigstick.com/topic/uma-musume` — 76 паков по теме (листалка в реальном браузере); пример пользователя `https://www.sigstick.com/pack/kjcEB1m4mIuY1Sf1e87H-umamusume%3A-pretty-derby-mix!`.
- Доступ: `curl` к `sigstick.com` получает Cloudflare-челлендж (403), поэтому данные паков читались через `__NEXT_DATA__` в браузерной сессии; картинки — `https://cdn2.cdnstep.com/<packId>/<n>-1.png` (отдаются свободно).
- Разобрано 11 паков (~170 картинок), итоги — `_sigstick/findings.json`; сырые листы — `_sigstick/<pack>/_sheet.jpg`.
- **Взято 7 + 1 на проверку** (§3, §9). Почти всё остальное — дубли официальных in-game стикеров (JP/EN), другие персонажи (не из 26) или аниме-скриншоты/мемы.
- **Качество SigStick ниже:** 170–190 px (один 305 px), часть — непрозрачный белый фон (RGB). Годится как резерв, не как основной источник.

### 6.4. Что не использовалось

- fandom.com — не использовался (по условию).
- Google/Pinterest/перезаливы — не использовались.
- Telegram-паки SigStick по отдельным героиням (Suzuka 75, Rudolf 68, Opera O 85, Vodka 105 и т. п.) — по выборке аналогичных Telegram-паков это аниме-скриншоты, не чиби; не выкачивались.

## 7. SigStick: что именно найдено (и чего это стоило)

| Файл | Папка | Pack / # | Надпись | Настроение | Качество |
|---|---|---|---|---|---|
| `sigstick_hungry.png` | `oguri_cap` | 1st Race (`iwH3bboTVzQUbjqcsm1h`) #11 | おなかすいた (JP) | hungry | 187×175, RGBA |
| `sigstick_nap_en.png` | `oguri_cap` | Umamusume Stamps (`R60uHnoyXU1A3e5YgtK7`) #18 | You earned a nap (EN) | sleepy | 172×173, RGB (белый фон) |
| `sigstick_charging_en.png` | `daiwa_scarlet` | Umamusume Stamps (`ZrXVHNMJ4TmMotPR1ZyR`) #09 | Charging... (EN) | charging/tired | 170×175, RGB |
| `sigstick_tehee_en.png` | `inari_one` | Umamusume Stamps (`ZrXVHNMJ4TmMotPR1ZyR`) #05 | Tee-hee♥ (EN) | playful | 176×176, RGB |
| `sigstick_love_jp.png` | `inari_one` | 1st Race (`iwH3bboTVzQUbjqcsm1h`) #17 | ラブ (JP) | love | 181×175, RGBA |
| `sigstick_shocked.png` | `nice_nature` | MIX! (`kjcEB1m4mIuY1Sf1e87H`) #15 | «!» | shocked | 305×263, RGBA |
| `sigstick_with_feeling_en.png` | `rice_shower` | Umamusume Stamps (`ZrXVHNMJ4TmMotPR1ZyR`) #00 | With feeling! (EN) | determined | 180×178, RGB |

Это официальные по арту in-game-стикеры (EN-версии и пара JP-шных, отсутствующих в вики-галереях); `official: true`, `origin` = `SigStick pack "..." by ...`; атрибуция персонажа — по совпадению с официальными иконками (высокая уверенность).

## 8. `shared-in-game` — справочный каталог in-game стикеров (НЕ общий пакет)

> **Не переносить в world как общий набор и не выдавать чужие стикеры другим героиням.** По уточнению пользователя стикеры персональные: каждая героиня использует только стикеры со своим изображением. Папка `shared-in-game/` оставлена только как справочник (что существует, в каком языке, с какой надписью), чтобы при желании взять конкретный файл в персональный набор этой же героини.

- Всего in-game стикеров: **45** = 26 `In-game stamp` (JP) + 19 `In-game stamp (EN)`; все 45 прошли фильтр (`style_ok: true`).
- EN-версии есть у 19 героинь; **нет EN** у 7: `oguri_cap`, `daitaku_helios`, `daiichi_ruby`, `tm_opera_o`, `mejiro_mcqueen`, `vodka`, `rice_shower`.
- Раскладка: `shared-in-game/<id>/<mood>_<lang>.png`; `shared-in-game/manifest.json` → `id, file, lang, text, mood, style_ok, why, look, source_url, page_url, dims`.
- Для общего набора предпочтительна EN-версия, JP — альтернатива (в манифесте обе).

| id | JP (`in-game`) | EN (`in-game EN`) | Надписи JP / EN | mood |
|---|---|---|---|---|
| `special_week` | `thanks_jp.png` | `thanks_en.png` | ありがとうございます / Thank you! | thanks |
| `silence_suzuka` | `hello_jp.png` | `hello_en.png` | こんにちは… / Hello... | hello |
| `oguri_cap` | `carrot_snack_jp.png` | — | (без текста) | carrot_snack |
| `tamamo_cross` | `surprised_jp.png` | `surprised_en.png` | なんだってね！ / Da heck?! | surprised |
| `daitaku_helios` | `excited_jp.png` | — | ヒャッホー | excited |
| `daiichi_ruby` | `determined_jp.png` | — | 至高へ…！さらなる | determined |
| `tm_opera_o` | `wink_jp.png` | — | (без текста) | wink |
| `meisho_doto` | `sorry_jp.png` | `sorry_en.png` | ごめんなさい… / I'm so sorry... | sorry |
| `grass_wonder` | `apology_jp.png` | `apology_en.png` | 申し訳ございません / I'M VERY SORRY | apology |
| `el_condor_pasa` | `congrats_jp.png` | `congrats_en.png` | Congratulation!! / Congratulations! | congrats |
| `tokai_teio` | `greeting_jp.png` | `greeting_en.png` | よろしく！ / Nice to meetcha! | greeting |
| `mejiro_mcqueen` | `shock_jp.png` | — | (без текста) | shock |
| `mejiro_palmer` | `whats_up_jp.png` | `whats_up_en.png` | どじゃん？ / What's up? | whats_up |
| `gold_ship` | `victory_jp.png` | `victory_en.png` | 絶対勝つ / Victory or Death! | victory |
| `hishi_amazon` | `cheer_jp.png` | `cheer_en.png` | ダイヤンっ！ / One-on-one! | cheer |
| `symboli_rudolf` | `easy_jp.png` | `easy_en.png` | 余裕だな / Easy | easy |
| `air_groove` | `need_something_jp.png` | `need_something_en.png` | 何か用か？ / Need something? | need_something |
| `daiwa_scarlet` | `dont_give_up_jp.png` | `dont_give_up_en.png` | あきらめないで!! / Don't give up! | dont_give_up |
| `vodka` | `splash_jp.png` | — | (без текста) | splash |
| `inari_one` | `smug_jp.png` | `smug_en.png` | だねぇ〜 / Cultured | smug |
| `winning_ticket` | `crying_cheer_jp.png` | `crying_cheer_en.png` | 応援よろしくお願いします / OH THE FEELS | crying_cheer |
| `nice_nature` | `hey_jp.png` | `hey_en.png` | おいっすー / Hey | hey |
| `rice_shower` | `sweat_jp.png` | — | (без текста) | sweat |
| `haru_urara` | `morning_jp.png` | `morning_en.png` | おはよー！ / Morning! | morning |
| `admira_vega` | `thinking_jp.png` | `thinking_en.png` | うーん / Hmm... | thinking |
| `agnes_tachyon` | `smug_jp.png` | `smug_en.png` | ふ〜ん / Heh | smug |

**Именование и коллизии (если когда-либо понадобится плоский каталог):** `stamp-<id>-<mood>` (напр. `stamp-special_week-thanks-en.png`), никогда не `stamp-<mood>` без id; личные стикеры в `<id>/` уже лежат в своих папках и с in-game не конфликтуют (`ingame_*`, `line_*`, `sigstick_*`). При переносе в `workspaces/<id>/stickers/` имена берутся по настроению (`thanks.png`, `happy.png`…), как уже устроено у агента №4.

**`look` для alt-текста Kazusa:** в alt-текст добавляется имя отправителя, поэтому `look` должен явно говорить, что это стикер-реакция с изображением конкретной героини: `"sticker of Special Week: chibi girl laughing happily with eyes closed, caption \"Thank you!\""`. В `shared-in-game/manifest.json` для каждого in-game стикера уже лежит готовое поле `look` с такой формулировкой (см. примеры в `why`/`look`). Для LINE/SigStick — по тому же шаблону: `"sticker of <Name>: <что делает>, caption \"...\""`.

## 9. Сомнительное / на проверку

- `_review/_sigstick/_sigstick_doto_confused.png` — чиби с зелёным «?» (2nd Race #01, 176×175): украшение-цветок как у Мэйшо Дото, но янтарные глаза (у Дото на официальных артах — фиолетовые). Уверенность ~80 %. Если подтвердится — отличный «confused» для Дото (у неё сейчас только «sorry»).
- SigStick-персонажи, которых не удалось надёжно опознать (не назначались): «おやすみぃ / Good night» (коричневые волосы, зелёные глаза), «Excellent! ♪ / いい感じ♪» (коричневые волосы, синий бант), «興味深いな / Interesting» (белые волосы, очки), «RAKU SHIIN!!» (тёмные волосы с белой прядью, возможно Тэйо — не подтверждено), «Let's get swole!», «Hip, Hip, Mun!», «Wuv you...♥» (розовые волосы), «いいね / Great!» (тан, тёмные волосы), «OK» (рыжая тан), «congratulation!!» (тёмные волосы, тан).
- `429766425` (Рудольф + маленькое существо) — отклонён как «не чистый соло»; при желании можно перекропить.
- Официальные JP-надписи в LINE-чиби крупнее, чем в in-game EN; если хочется «без японского текста» — брать in-game EN/безтекстовые варианты.

## 10. Рекомендации (сводно)

1. **В боевой набор** — добавить/заменить по таблице §5; приоритет: `daiichi_ruby` `determined`, `daitaku_helios` `excited`, `tokai_teio` (3 LINE-чиби), `mejiro_mcqueen` `smile`, `symboli_rudolf` `confident`, `special_week` `snack`+`defeat`, `silence_suzuka` `thanks`+`smile`.
2. **SigStick-резервы** (низкое разрешение/белый фон) — брать только под конкретную нужду: Огури `hungry`/`sleepy`, Инари `playful`/`love`, Дайва `charging`, Найс Нейчур `shocked`, Райс `determined`.
3. **Для «мало стикеров»** (`daiichi_ruby`, `daitaku_helios`, `tamamo_cross`, `meisho_doto`, `tm_opera_o`, `mejiro_palmer`, `vodka`, `winning_ticket`, `admira_vega`, `agnes_tachyon`) — не занимать чужими; добирать кропами из официального арта/чиби (petit), как уже сделано в world.
4. **Не тащить в мир** аниме-LINE и мемы из `_review` (в т. ч. 71 стикер Голд Шип); при желании заменить аниме-стикеры в текущих workspace-наборах (см. §5).
5. **`shared-in-game` не использовать как общий пакет** — только справочник.

## 11. Структура и как воспроизвести

```
art-sources/stickers-research/
  manifest.json               # 26 героинь, items: file, kind, bucket, style_ok, mood, lang, text, notes, origin, official, source_url, page_url, dims; + line_store_sets, sigstick, totals
  shared-in-game/             # СПРАВОЧНО: manifest.json, README.md, <id>/<mood>_<lang>.png (45)
  <id>/                       # 76 style_ok-кандидатов: ingame_<mood>_<lang>.png, line_<mood>.png, sigstick_<mood>.png
  _review/<id>/               # 120 отклонённых официальных (line_<id>.png, ingame_*.png)
  _review/_sigstick/          # 1 сомнительный (Doto?)
  _line-store-covers/         # обложки 7 официальных LINE-наборов + _covers_sheet.jpg
  _ref/                       # иконки 26 героинь из кэша (для сверки персонажей) + _faces.jpg
  _sigstick/                  # findings.json, pack-urls.json, <pack>/<n>.png + _sheet.jpg (5 паков, откуда взяты пики)
  _tools/                     # wiki_data.py (ручная разметка 189 стикеров), build_wiki.py, build_sigstick.py, compare_ws.py, audit.py, enrich_manifest.py, sheet.py, ...
```

- Пересборка: `py _tools/build_wiki.py` → `py _tools/build_sigstick.py` → `py _tools/enrich_manifest.py` → `py _tools/audit.py` (нужен `art-sources/cache/umamusu-wiki/stamps/` и доступ к LINE CDN для 24 LINE-чиби).
- Аудит: 196 записей манифеста (76 кандидатов + 120 отклонённых), 0 битых/отсутствующих, 0 файлов < 100 px, 0 «лишних» файлов в папках героинь; размеры кандидатов: 256×256 (45), 370×320 (24), 170–305 px (7 SigStick).
- Визуальная проверка: все 183 вики-файла просмотрены на контакт-листах (`art-sources/contact-sheets/stamps_*.jpg`), спорные — в увеличенном виде; все 11 SigStick-паков — на собственных контакт-листах; пики сверены с официальными иконками героинь.
