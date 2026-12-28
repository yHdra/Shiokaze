"use client";

import { useState } from "react";

const places: Record<string, string> = /*PLACES*/{};
const cast: string[] = /*CAST*/[];
const byName = new Map(Object.entries(places).map(([id, title]) => [title, id]));
const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (at: number) => new Date(at).toISOString().slice(0, 16);
const field = "rounded-lg border border-current/20 bg-ui-tint p-1.5 text-ui-ink min-w-0";
const button = "rounded-full bg-ui-tint px-3 py-1.5 font-bold text-ui-ink disabled:opacity-50 hover:underline";
const primary = "rounded-full bg-ui-primary px-3 py-1.5 font-bold text-ui-on-primary disabled:opacity-50";

type Line = { text: string; sequence: number; senderId: string; timestamp: number };
type Props = {
  self: string; peer: string; now: number; messages: readonly Line[];
  send: (text: string, request: string) => Promise<Line>;
};

// The visible history only suggests controls. The server verifies the role,
// pair and exact invitation sequence before it will accept any response.
function latest(messages: readonly Line[], now: number) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const line = messages[i];
    const m = /(?:^|\n)📅 (Приглашение|Новое время|Согласие|Отказ|Отмена) · (\d\d)\.(\d\d) (\d\d:\d\d) · ([^·\n]+?)(?: · (\d+) мин)?$/u.exec(line.text);
    if (!m) continue;
    const [, kind, day, month, time, place, minutes] = m;
    const length = minutes ?? messages.slice(0,i).reverse().find(x =>
      x.text.includes(" · "+day+"."+month+" "+time+" · "+place+" · ")
    )?.text.match(/ · (15|30|45|60|90) мин$/)?.[1];
    const id = byName.get(place);
    if (!id || kind === "Отказ" || kind === "Отмена") return;
    const year = new Date(line.timestamp).getUTCFullYear();
    const start = [year - 1, year, year + 1].map(y => Date.parse(y+"-"+month+"-"+day+"T"+time+":00Z"))
      .find(t => t >= line.timestamp - 90*60000 && t <= line.timestamp + 7*86400000);
    if (start === undefined || start + Number(length ?? 90)*60000 <= now) return;
    return { kind, id, label: day+"."+month+" "+time+" · "+place,
      ref: day+"."+month+" "+time+" "+id, line, length };
  }
}

export function MeetingPanel({ self, peer, messages, now, send }: Props) {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [place, setPlace] = useState("yard");
  const [duration, setDuration] = useState("30");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  if (!now || !cast.includes(peer) && !peer.startsWith("trainer_") ||
      !cast.includes(self) && !(self.startsWith("trainer_") && cast.includes(peer))) return null;
  const current = latest(messages, now);
  const incoming = current && current.kind !== "Согласие" && current.line.senderId === peer;
  const future = Date.parse(when+":00Z");
  const ready = future > now && future <= now + 7*86400000;
  async function submit(action: string) {
    if (busy) return;
    const offer = action === "встреча" || action === "перенос";
    if (offer && !ready || !offer && !current) return;
    const date = new Date(future);
    const ref = offer ? pad(date.getUTCDate())+"."+pad(date.getUTCMonth()+1)+" "+when.slice(11)+" "+place+" "+duration : current?.ref;
    const expected = action === "встреча" ? 0 : current?.line.sequence;
    setBusy(true);
    setFeedback("");
    try {
      const result = await send("#"+action+" "+ref, ["meeting", self, peer, expected, crypto.randomUUID()].join(":"));
      if (!result.text.startsWith("📅 ")) throw new Error("Проверьте версию модуля встреч.");
      setFeedback("Отправлено · "+result.text.slice(3));
    } catch (e) {
      setFeedback("Не подтверждено. "+(e instanceof Error ? e.message : "Проверьте связь и переписку."));
    } finally { setBusy(false); }
  }
  return <div className="mx-auto w-full max-w-3xl px-2 pb-1 text-sm">
    <button type="button" className={button} aria-expanded={open} onClick={()=>{
      if (!open) {
        setWhen(stamp(Math.ceil((now + 30*60000)/900000)*900000));
        setPlace(current?.id ?? "yard");
        setDuration(current?.length ?? "30");
        setFeedback("");
      }
      setOpen(!open);
    }}>{open ? "Свернуть" : incoming ? "Ответить на приглашение" : "Встреча"}</button>
    {open && <div className="mt-1 max-h-[35dvh] space-y-2 overflow-auto rounded-xl p-2 text-ui-ink">
      {current && <div className="flex flex-wrap items-center gap-2">
        <span>{current.kind === "Согласие" ? "Согласие в чате" : incoming ? "Вас приглашают" : "Вы предложили"} · {current.label}</span>
        {incoming && <>
          <button type="button" className={primary} disabled={busy} onClick={()=>submit("иду")}>Принять</button>
          <button type="button" className={button} disabled={busy} onClick={()=>submit("нет")}>Отказаться</button>
        </>}
        {!incoming && <button type="button" className={button} disabled={busy} onClick={()=>submit("отмена")}>Отменить встречу</button>}
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        <label>Место <select className={field+" max-w-[14rem]"} value={place} onChange={e=>setPlace(e.target.value)}>
          {Object.entries(places).map(([id,title])=><option key={id} value={id}>{title}</option>)}
        </select></label>
        <label>Игровое время <input className={field} type="datetime-local" value={when} min={stamp(now+60000)} max={stamp(now+7*86400000)} onChange={e=>setWhen(e.target.value)}/></label>
        <label>Окно <select className={field} value={duration} onChange={e=>setDuration(e.target.value)}>
          {[15,30,45,60,90].map(t=><option key={t} value={t}>{t} мин</option>)}
        </select></label>
        {current && <button type="button" className={primary} disabled={busy||!ready} onClick={()=>submit("перенос")}>Предложить перенос</button>}
        <button type="button" className={current?button:primary} disabled={busy||!ready} onClick={()=>submit("встреча")}>{current?"Новая встреча":"Пригласить"}</button>
      </div>
      {!ready && <p>Выберите будущее время в пределах семи игровых дней.</p>}
      <p className="text-ui-soft">Сейчас в академии {stamp(now).replace("T"," ")}. Перенос снимает старый план и требует нового ответа.</p>
    </div>}
    <span role="status" className="ml-2">{busy ? "Отправляем…" : feedback}</span>
  </div>;
}
