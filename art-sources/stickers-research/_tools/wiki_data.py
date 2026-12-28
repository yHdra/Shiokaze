# -*- coding: utf-8 -*-
"""Hand-curated classification of all official umamusu.wiki gallery Stamps (26 heroines).
Each entry:
  ("ig",  origfile, mood, text, lang, why, look)        -> In-game stamp (style_ok True)
  ("igen",origfile, mood, text, lang, why, look)        -> In-game stamp (EN) (style_ok True)
  ("lineok", origfile, name, mood, text, why)           -> LINE stamp (style_ok True), `name` = target filename in <id>/
  ("bad", origfile, text, why)                          -> rejected (style_ok False); kind derived from prefix
Texts are best-effort transcriptions from the images (≈ marks uncertain reading).
"""

CHARS = {}

CHARS["special_week"] = [
    ("ig", "100001.png", "thanks", "ありがとうございます", "jp",
     "Чиби Спешл Уик: глаза закрыты, широкая улыбка, руки вместе, искры; классический in-game стиль, крупная японская надпись, прозрачный фон.",
     "chibi Special Week smiling happily with eyes closed and hands together, caption \"ありがとうございます\""),
    ("igen", "100001GL.png", "thanks", "Thank you!", "en",
     "Эталонный кандидат: тот же чистый милый чиби, короткая английская надпись «Thank you!», прозрачный фон.",
     "chibi Special Week smiling happily with eyes closed and hands together, caption \"Thank you!\""),
    ("lineok", "61500318.png", "line_hello", "hello", "はーい",
     "Чиби Спешл Уик машет рукой, клевер, короткая надпись «はーい»; чистый чиби-стиль официального LINE-набора S1."),
    ("lineok", "61500339.png", "line_dinner", "hungry", "",
     "Чиби Спешл Уик с тарелкой еды и морковками, без текста; мило, но лёгкий «обеденный» реквизит."),
    ("lineok", "61500340.png", "line_carrot", "snack", "",
     "Чиби Спешл Уик грызёт морковку, искры; без текста."),
    ("lineok", "61500341.png", "line_sorry", "sorry", "ごめんね",
     "Чиби Спешл Уик со слезами, извиняется; короткая надпись."),
    ("lineok", "61500349.png", "line_crying", "crying", "負けましたぁ",
     "Чиби Спешл Уик плачет; короткая надпись."),
    ("bad", "413197351.png", "ボケてんの？", "anime_board"),
    ("bad", "413197361.png", "あげません！", "anime_face"),
    ("bad", "413197368.png", "待機中…", "anime_group"),
    ("bad", "429766398.png", "ありがとうございます", "duo"),
    ("bad", "61500351.png", "調子に乗んな！", "anime"),
    ("bad", "61500356.png", "", "suzuka_duo_anime"),
]

CHARS["silence_suzuka"] = [
    ("ig", "100002.png", "hello", "こんにちは…", "jp",
     "Чиби Сузука смотрит вбок, крупная вертикальная надпись «こんにちは…»; милый in-game стиль, прозрачный фон.",
     "chibi Silence Suzuka tilting her head and saying hello, caption \"こんにちは…\""),
    ("igen", "100002GL.png", "hello", "Hello...", "en",
     "Лучший кандидат: тот же чиби, короткая английская надпись «Hello...».",
     "chibi Silence Suzuka tilting her head and saying hello, caption \"Hello...\""),
    ("lineok", "61500319.png", "line_thanks", "thanks", "ありがとう",
     "Чиби Сузука улыбается и благодарит; короткая надпись."),
    ("lineok", "61500338.png", "line_smile", "smile", "",
     "Чиби Сузука с закрытыми глазами в искрах, без текста."),
    ("bad", "413197352.png", "おー", "anime"),
    ("bad", "429766404.png", "頑張りましょう", "duo"),
    ("bad", "61500345.png", "楽しまないと", "anime"),
    ("bad", "61500355.png", "負けられない!!", "anime"),
    ("bad", "61500356.png", "", "special_week_duo_anime"),
]

CHARS["oguri_cap"] = [
    ("ig", "100007.png", "carrot_snack", "", "jp",
     "Чиби Огури с закрытыми глазами уплетает морковку, искры; чисто, без текста. EN-версии нет. Самый милый стикер Огури.",
     "chibi Oguri Cap happily eating a carrot with eyes closed and sparkles"),
    ("lineok", "61500328.png", "line_sorry", "sorry", "すまない…",
     "Чиби Огури с извиняющимся видом; короткая надпись «すまない…»."),
]

CHARS["tamamo_cross"] = [
    ("ig", "100048.png", "surprised", "なんだってね！", "jp",
     "Чиби Тамамо вскидывает руки, энергичное удивление; крупная японская надпись.",
     "chibi Tamamo Cross throwing her arms out in surprise, caption \"なんだってね！\""),
    ("igen", "100048GL.png", "surprised", "Da heck?!", "en",
     "Лучший кандидат: тот же чиби, короткая английская надпись «Da heck?!».",
     "chibi Tamamo Cross throwing her arms out in surprise, caption \"Da heck?!\""),
]

CHARS["daitaku_helios"] = [
    ("ig", "100078.png", "excited", "ヒャッホー", "jp",
     "Чиби Гелиос в прыжке с искрами, крупная розовая надпись «ヒャッホー»; EN-версии нет, надпись большая.",
     "chibi Daitaku Helios jumping excitedly with sparkles, caption \"ヒャッホー\""),
    ("bad", "413197354.png", "りょ！", "anime"),
    ("bad", "413197365.png", "ハイテンションあはって〜", "anime"),
]

CHARS["daiichi_ruby"] = [
    ("ig", "100080.png", "determined", "至高へ…！さらなる", "jp",
     "Чиби Руби с решительным взглядом; крупная японская надпись (её фраза), EN-версии нет.",
     "chibi Daiichi Ruby looking determined with sparkling eyes, caption \"至高へ…！さらなる\""),
]

CHARS["tm_opera_o"] = [
    ("ig", "100013.png", "wink", "", "jp",
     "Чиби Опера О подмигивает, искры; чисто, без текста. Самый чистый стикер Оперы.",
     "chibi T.M. Opera O winking confidently with sparkles"),
    ("lineok", "61500332.png", "line_sparkle", "sparkle", "",
     "Чиби Опера О в костюме, сияет; без текста."),
    ("bad", "429766417.png", "ようこそ", "group4"),
]

CHARS["meisho_doto"] = [
    ("ig", "100046.png", "sorry", "ごめんなさい…", "jp",
     "Чиби Дото сжимает кулачки и извиняется; крупная надпись.",
     "chibi Meisho Doto looking tearful and apologetic, caption \"ごめんなさい…\""),
    ("igen", "100046GL.png", "sorry", "I'm so sorry...", "en",
     "Лучший кандидат: тот же чиби с английской надписью «I'm so sorry...».",
     "chibi Meisho Doto looking tearful and apologetic, caption \"I'm so sorry...\""),
]

CHARS["grass_wonder"] = [
    ("ig", "100039.png", "apology", "申し訳ございません", "jp",
     "Чиби Грасс кланяется, извиняется; крупная японская надпись.",
     "chibi Grass Wonder bowing politely and apologizing, caption \"申し訳ございません\""),
    ("igen", "100039GL.png", "apology", "I'M VERY SORRY", "en",
     "Лучший кандидат: тот же чиби с английской надписью «I'M VERY SORRY».",
     "chibi Grass Wonder bowing politely and apologizing, caption \"I'M VERY SORRY\""),
    ("lineok", "61500326.png", "line_please", "please", "おねがいします♡",
     "Чиби Грасс с сердечком, просит; короткая надпись."),
    ("bad", "61500354.png", "私も一緒に…", "anime"),
]

CHARS["el_condor_pasa"] = [
    ("ig", "100006.png", "congrats", "Congratulation!!", "jp",
     "Чиби Эль Кондор Паса радуется с искрами; английская надпись уже в JP-файле (с «Congratulation!!»).",
     "chibi El Condor Pasa cheering joyfully with sparkles, caption \"Congratulation!!\""),
    ("igen", "100006GL.png", "congrats", "Congratulations!", "en",
     "Лучший кандидат: тот же чиби, исправленная английская надпись «Congratulations!».",
     "chibi El Condor Pasa cheering joyfully with sparkles, caption \"Congratulations!\""),
    ("lineok", "61500327.png", "line_ok", "ok", "OK",
     "Чиби Эль Кондор Паса показывает жест OK; короткая универсальная надпись."),
    ("bad", "61500357.png", "いちばん楽しいレース", "anime"),
]

CHARS["tokai_teio"] = [
    ("ig", "100010.png", "greeting", "よろしく！", "jp",
     "Чиби Тэйо машет рукой, искры; крупная японская надпись.",
     "chibi Tokai Teio waving cheerfully with sparkles, caption \"よろしく！\""),
    ("igen", "100010GL.png", "greeting", "Nice to meetcha!", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «Nice to meetcha!».",
     "chibi Tokai Teio waving cheerfully with sparkles, caption \"Nice to meetcha!\""),
    ("lineok", "61500320.png", "line_hello", "hello", "やっほーい",
     "Чиби Тэйо машет, звёздочки; короткая надпись «やっほーい»."),
    ("lineok", "61500342.png", "line_cheer", "cheer", "最高だよ！",
     "Чиби Тэйо подмигивает с искрами; короткая надпись «最高だよ！」."),
    ("lineok", "61500352.png", "line_agree", "agree", "それな!!",
     "Чиби Тэйо показывает большой палец; короткая надпись «それな!!»."),
    ("bad", "413197334.png", "まかせて！", "anime"),
    ("bad", "413197340.png", "いっちょやるよ！", "anime"),
    ("bad", "413197347.png", "がんばる！", "anime"),
    ("bad", "413197360.png", "もおー！", "anime"),
    ("bad", "429766418.png", "おはよう！", "duo"),
    ("bad", "664604263.png", "まあね♪", "anime"),
]

CHARS["mejiro_mcqueen"] = [
    ("ig", "100017.png", "shock", "", "jp",
     "Чиби Маккуин в шоке (символ молнии); чисто, без текста, EN-версии нет.",
     "chibi Mejiro McQueen looking shocked and startled with a lightning mark"),
    ("lineok", "61500322.png", "line_smug", "smug", "なんの用ですの？",
     "Чиби Маккуин с надменным видом; короткая надпись."),
    ("lineok", "61500347.png", "line_smile", "smile", "ハラハラさせますわ",
     "Чиби Маккуин с закрытыми глазами; короткая надпись."),
    ("bad", "101009865.png", "YOU LOSE / WINNER WINNER", "meme"),
    ("bad", "413197335.png", "やりますわね", "anime"),
    ("bad", "413197341.png", "ぺこり", "anime"),
    ("bad", "413197348.png", "どういたしまして", "anime"),
    ("bad", "413197353.png", "お先に失礼しますわ", "anime"),
    ("bad", "413197368.png", "待機中…", "anime_group"),
    ("bad", "429766429.png", "よかったです", "duo"),
]

CHARS["mejiro_palmer"] = [
    ("ig", "100059.png", "whats_up", "どじゃん？", "jp",
     "Чиби Палмер с вопросительным жестом; крупная японская надпись.",
     "chibi Mejiro Palmer pointing at herself with a grin, caption \"どじゃん？\""),
    ("igen", "100059GL.png", "whats_up", "What's up?", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «What's up?».",
     "chibi Mejiro Palmer pointing at herself with a grin, caption \"What's up?\""),
    ("bad", "413197364.png", "爆走!", "anime"),
]

# Gold Ship: 2 in-game + 2 clean LINE chibi + 71 rejected
CHARS["gold_ship"] = [
    ("ig", "100009.png", "victory", "絶対勝つ", "jp",
     "Чиби Голд Шип в боевом азарте; крупная японская надпись.",
     "chibi Gold Ship charging forward fiercely with a battle aura, caption \"絶対勝つ\""),
    ("igen", "100009GL.png", "victory", "Victory or Death!", "en",
     "Тот же чиби с английской надписью «Victory or Death!»; энергично-комично, не «милота», но чисто и соло.",
     "chibi Gold Ship charging forward fiercely with a battle aura, caption \"Victory or Death!\""),
    ("lineok", "61500321.png", "line_otukare", "cheers", "おつかれ！",
     "Чиби Голд Шип с тайяки, короткая надпись «おつかれ！»."),
    ("lineok", "61500350.png", "line_sign", "teasing", "ボケろ",
     "Чиби Голд Шип держит табличку «ボケろ»; соло, коротко, шутливо-грубовато."),
]
_GOLSHIP_BAD = [
    ("101009846.png", "ピース", "anime"),
    ("101009847.png", "うえええん", "anime"),
    ("101009848.png", "許せねえ…", "anime"),
    ("101009849.png", "わかってるくせに♡", "anime"),
    ("101009850.png", "ガーン", "anime"),
    ("101009851.png", "ど〜ん…", "anime"),
    ("101009852.png", "まる", "anime"),
    ("101009853.png", "速報です。", "anime"),
    ("101009854.png", "ナメちゃあいけねえぜ", "anime"),
    ("101009855.png", "どやっ", "anime"),
    ("101009856.png", "またね〜", "anime"),
    ("101009857.png", "スッゴくフツー", "anime"),
    ("101009858.png", "出せよー", "anime"),
    ("101009859.png", "超リスペクトしております。", "anime"),
    ("101009860.png", "世知辛い時代だな…", "anime"),
    ("101009861.png", "スイカ割りやろうぜ！", "anime"),
    ("101009862.png", "ぶっかましてやる!!", "anime"),
    ("101009863.png", "よっしゃー！", "anime"),
    ("101009864.png", "興味ない〜…", "anime"),
    ("101009865.png", "YOU LOSE / WINNER WINNER", "meme"),
    ("101009866.png", "寝る めんどいから", "anime"),
    ("101009867.png", "あ”あ”あ”あ”あ”", "anime"),
    ("101009868.png", "はーい", "anime"),
    ("101009869.png", "絶対起こすなよ？", "anime"),
    ("101009870.png", "ウマ娘★", "anime"),
    ("101009871.png", "マックイーンの名にかけて！", "anime"),
    ("101009872.png", "目が痛い", "anime"),
    ("101009873.png", "ふーん", "anime"),
    ("101009874.png", "今のうちに選んでおこう！", "anime"),
    ("101009875.png", "買って", "anime"),
    ("101009876.png", "限界だ！", "anime"),
    ("101009877.png", "何か？…ぱかチューブ？", "anime"),
    ("101009878.png", "勝った！", "anime"),
    ("101009879.png", "ああ゛〜〜〜", "anime"),
    ("101009880.png", "練習に来いよ！", "anime"),
    ("101009881.png", "ありがとうございました", "anime"),
    ("101009882.png", "おはよーー！", "anime"),
    ("101009883.png", "可愛いから許して", "anime"),
    ("101009884.png", "どうする？", "anime"),
    ("101009885.png", "笑っちまった", "anime"),
    ("413197336.png", "それな", "anime"),
    ("413197350.png", "", "anime"),
    ("413197368.png", "待機中…", "anime_group"),
    ("429766437.png", "", "duo_anime"),
    ("495187350.png", "ひすぶーす！", "anime"),
    ("495187351.png", "宣伝担当ゴルシちゃんだぞ〜！", "anime"),
    ("495187352.png", "FOOOooo!", "anime"),
    ("495187353.png", "サンキューッ", "anime"),
    ("495187354.png", "お願いする いいかな♡", "anime"),
    ("495187355.png", "いい話と面構えだ よし。", "anime"),
    ("495187356.png", "オマエら目を離すんじゃないぞ", "anime"),
    ("495187357.png", "出て来いや！", "anime"),
    ("495187358.png", "顔を映せ！", "anime"),
    ("495187359.png", "マジかよ", "anime"),
    ("495187360.png", "今回はゆるすか", "anime"),
    ("495187361.png", "逆にごめんな！", "anime"),
    ("495187362.png", "ということで", "anime"),
    ("495187363.png", "初公開だぜ", "anime"),
    ("495187364.png", "タイシテン マンテン ゴールデン カラメ", "anime"),
    ("495187365.png", "564歳 しちゃったぜ", "anime"),
    ("495187366.png", "ゴルシちゃんを選ぶんだぞ♪", "anime"),
    ("495187367.png", "おーい スタッフー", "anime"),
    ("495187368.png", "ホクレンクラインが なってやねぇか！", "anime"),
    ("495187369.png", "めっ！ だぞ♡", "anime"),
    ("495187370.png", "こんばんは", "anime"),
    ("495187371.png", "すみませんが少し集中したいので", "anime"),
    ("495187372.png", "もうゲート開いちゃった？", "anime"),
    ("495187373.png", "まったねー！", "anime"),
    ("664604257.png", "あたしの夢に終わりはねぇ！", "anime"),
    ("664604278.png", "", "anime"),
    ("664604285.png", "", "anime"),
]
for _f, _t, _c in _GOLSHIP_BAD:
    CHARS["gold_ship"].append(("bad", _f, _t, _c))

CHARS["hishi_amazon"] = [
    ("ig", "100028.png", "cheer", "ダイヤンっ！", "jp",
     "Чиби Хиши в энергичном жесте, искры; крупная японская надпись.",
     "chibi Hishi Amazon pumping her fist energetically with sparkles, caption \"ダイヤンっ！\""),
    ("igen", "100028GL.png", "cheer", "One-on-one!", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «One-on-one!».",
     "chibi Hishi Amazon pumping her fist energetically with sparkles, caption \"One-on-one!\""),
    ("lineok", "61500337.png", "line_angry", "angry", "",
     "Чиби Хиши с паром из ушей, без текста; милая сердитая эмоция."),
]

CHARS["symboli_rudolf"] = [
    ("ig", "100014.png", "easy", "余裕だな", "jp",
     "Чиби Рудольф с самодовольной улыбкой за столом; крупная японская надпись.",
     "chibi Symboli Rudolf smirking confidently with hands clasped on the table, caption \"余裕だな\""),
    ("igen", "100014GL.png", "easy", "Easy", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «Easy».",
     "chibi Symboli Rudolf smirking confidently with hands clasped on the table, caption \"Easy\""),
    ("lineok", "61500335.png", "line_confident", "confident", "そんなもの鎧袖一触だ！",
     "Чиби Рудольф в зелёном костюме, уверенная улыбка; короткая надпись «そんなもの鎧袖一触だ！」."),
    ("bad", "413197346.png", "おつかれ", "anime"),
    ("bad", "429766425.png", "まだ連絡する", "prop"),
]

CHARS["air_groove"] = [
    ("ig", "100041.png", "need_something", "何か用か？", "jp",
     "Чиби Эйр Грув, рука у подбородка, строгий взгляд; крупная японская надпись.",
     "chibi Air Groove with hand on chin raising an eyebrow, caption \"何か用か？\""),
    ("igen", "100041GL.png", "need_something", "Need something?", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «Need something?».",
     "chibi Air Groove with hand on chin raising an eyebrow, caption \"Need something?\""),
    ("lineok", "61500334.png", "line_understand", "understand", "なるほどね",
     "Чиби Эйр Грув, короткая надпись «なるほどね»."),
]

CHARS["daiwa_scarlet"] = [
    ("ig", "100012.png", "dont_give_up", "あきらめないで!!", "jp",
     "Чиби Дайва Скарлет сжимает кулачки, поддерживает; крупная японская надпись.",
     "chibi Daiwa Scarlet squeezing her fists and cheering you on, caption \"あきらめないで!!\""),
    ("igen", "100012GL.png", "dont_give_up", "Don't give up!", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «Don't give up!».",
     "chibi Daiwa Scarlet squeezing her fists and cheering you on, caption \"Don't give up!\""),
    ("lineok", "61500324.png", "line_morning", "morning", "おはよー",
     "Чиби Скарлет с искрами, короткая надпись «おはよー»."),
    ("bad", "413197337.png", "ふぅ", "anime"),
    ("bad", "413197355.png", "いいじゃん", "duo_anime"),
    ("bad", "61500346.png", "いけー!!", "duo_anime"),
]

CHARS["vodka"] = [
    ("ig", "100004.png", "splash", "", "jp",
     "Чиби Водка в брызгах, комично-испуганное лицо; чисто, без текста, EN-версии нет.",
     "chibi Vodka splashing into water with a comically panicked face"),
    ("lineok", "61500323.png", "line_please", "please", "頼む！よろしく",
     "Чиби Водка с просящим лицом; короткая надпись «頼む！よろしく»."),
    ("bad", "413197355.png", "いいじゃん", "duo_anime"),
    ("bad", "413197362.png", "?", "anime"),
    ("bad", "61500346.png", "いけー!!", "duo_anime"),
]

CHARS["inari_one"] = [
    ("ig", "100060.png", "smug", "だねぇ〜", "jp",
     "Чиби Инари с лисой-маскотом на голове, довольная; крупная японская надпись.",
     "chibi Inari One looking smug with a tiny fox mascot on her head, caption \"だねぇ〜\""),
    ("igen", "100060GL.png", "smug", "Cultured", "en",
     "Тот же чиби, EN-надпись «Cultured» (официальная, но мемно-локализованная).",
     "chibi Inari One looking smug with a tiny fox mascot on her head, caption \"Cultured\""),
]

CHARS["winning_ticket"] = [
    ("ig", "100038.png", "crying_cheer", "応援よろしくお願いします", "jp",
     "Чиби Уининг Тикет с плачем-криком и зелёной вспышкой; крупная японская надпись.",
     "chibi Winning Ticket crying and cheering at the top of her lungs with a green burst, caption \"応援よろしくお願いします\""),
    ("igen", "100038GL.png", "crying_cheer", "OH THE FEELS", "en",
     "Тот же чиби, EN-надпись «OH THE FEELS» (эмоционально-мемная, но официальная).",
     "chibi Winning Ticket crying and cheering at the top of her lungs with a green burst, caption \"OH THE FEELS\""),
    ("bad", "413197372.png", "どやっ", "anime"),
]

CHARS["nice_nature"] = [
    ("ig", "100027.png", "hey", "おいっすー", "jp",
     "Чиби Найс Нейчур сидит и машет; крупная японская надпись.",
     "chibi Nice Nature sitting and waving casually, caption \"おいっすー\""),
    ("igen", "100027GL.png", "hey", "Hey", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «Hey».",
     "chibi Nice Nature sitting and waving casually, caption \"Hey\""),
    ("bad", "413197342.png", "ねえねえ", "anime"),
    ("bad", "413197358.png", "言わせない！", "anime"),
    ("bad", "664604250.png", "!", "anime"),
    ("bad", "664604260.png", "いけー!!", "anime"),
    ("bad", "664604281.png", "大丈夫だって！", "anime"),
]

CHARS["rice_shower"] = [
    ("ig", "100003.png", "sweat", "", "jp",
     "Чиби Райс Шауэр сидит, капельки пота; чисто, без текста, EN-версии нет. Очень милый стикер.",
     "chibi Rice Shower sitting nervously with sweat drops"),
    ("bad", "413197338.png", "しょんぼり", "anime"),
    ("bad", "413197359.png", "ごめんなさい", "anime"),
    ("bad", "429766432.png", "", "duo"),
    ("bad", "664604275.png", "おはよ〜", "anime"),
]

CHARS["haru_urara"] = [
    ("ig", "100018.png", "morning", "おはよー！", "jp",
     "Чиби Хару Урара с распростёртыми руками, искры; крупная японская надпись.",
     "chibi Haru Urara bouncing with arms spread wide and sparkles, caption \"おはよー！\""),
    ("igen", "100018GL.png", "morning", "Morning!", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «Morning!».",
     "chibi Haru Urara bouncing with arms spread wide and sparkles, caption \"Morning!\""),
    ("lineok", "61500329.png", "line_dont_give_up", "dont_give_up", "あきらめないよ 負けじゃないよ",
     "Чиби Хару Урара улыбается; надпись чуть длиннее («あきらめないよ 負けじゃないよ»)."),
]

CHARS["admira_vega"] = [
    ("ig", "100064.png", "thinking", "うーん", "jp",
     "Чиби Адмайр Вега в задумчивой позе; крупная японская надпись.",
     "chibi Admire Vega resting her chin on her hand, thinking, caption \"うーん\""),
    ("igen", "100064GL.png", "thinking", "Hmm...", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «Hmm...».",
     "chibi Admire Vega resting her chin on her hand, thinking, caption \"Hmm...\""),
]

CHARS["agnes_tachyon"] = [
    ("ig", "100023.png", "smug", "ふ〜ん", "jp",
     "Чиби Тахион с улыбочкой, рука у подбородка; крупная японская надпись.",
     "chibi Agnes Tachyon smirking with her hand on her chin, caption \"ふ〜ん\""),
    ("igen", "100023GL.png", "smug", "Heh", "en",
     "Лучший кандидат: тот же чиби с короткой английской надписью «Heh».",
     "chibi Agnes Tachyon smirking with her hand on her chin, caption \"Heh\""),
    ("bad", "429766402.png", "素晴らしい", "duo"),
]

BAD_WHY = {
    "anime": "Аниме-арт (не чиби) + крупная японская надпись — вне фильтра «чистый милый чиби».",
    "anime_group": "Групповая аниме-сцена (несколько героинь) — не соло.",
    "anime_face": "Крупный аниме-фейс (не чиби) + кричащая надпись — вне фильтра.",
    "anime_board": "Аниме-кадр с дощечкой и крупной надписью — не чиби.",
    "anime_shot": "Аниме-кадр/скриншот — не чиби.",
    "duo": "Дуэт/несколько персонажей в кадре — не соло.",
    "duo_anime": "Дуэт + аниме-арт — не соло и не чиби.",
    "group4": "Групповой кадр (4 героини) — не соло.",
    "meme": "Мем/постер, не персонажный стикер.",
    "prop": "Чиби, но с посторонним маскотом в кадре — не чистый соло-портрет.",
    "suzuka_duo_anime": "Дуэт с Сайленс Сузукой (аниме-арт) — не соло.",
    "special_week_duo_anime": "Дуэт со Спешл Уик (аниме-арт) — не соло.",
    "skip": "skip",
}
