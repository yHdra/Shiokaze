import type { JournalEvent } from "@kazusa/client";

// Input is the viewer's already authorised window, newest first. Return the
// actual rows so the stock chronicle can expand and open the original talk.
export function sceneHighlights(events: readonly JournalEvent[]): JournalEvent[] {
  const segments = new Map<string, { last: number; sender: string; first: number; paired: boolean }>();
  const keep = new Set<number>();
  const seen = new Set<string>();
  for (const [index, e] of events.entries()) {
    if (e.kind !== "message.sent") {
      if (["task.started", "task.delayed", "memory.consolidated"].includes(e.kind)) keep.add(index);
      continue;
    }
    if (!e.chatId?.startsWith("huddle:") || seen.has(e.payload.messageId)) continue;
    seen.add(e.payload.messageId);
    const id = e.chatId;
    const sender = e.payload.senderId;
    const prior = segments.get(id);
    if (!prior || prior.last - e.simTime > 900000 ||
        Math.floor(prior.last / 86400000) !== Math.floor(e.simTime / 86400000)) {
      segments.set(id, { last: e.simTime, sender, first: index, paired: false });
      continue;
    }
    prior.last = e.simTime;
    if (!prior.paired && prior.sender !== sender) {
      keep.add(prior.first);
      keep.add(index);
      prior.paired = true;
    }
  }
  return events.filter((_, index) => keep.has(index));
}
