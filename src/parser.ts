import type { ChatMessage, RawRecord, RawMessage } from "./types";

export function parseJSONL(input: string): RawRecord[] {
  const lines = input.split(/\r?\n/);
  const records: RawRecord[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch (err) {
      // Skip invalid lines but keep going
      console.warn("Skipping invalid JSONL line", err);
    }
  }
  return records;
}

export function extractChatMessages(records: RawRecord[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const rec of records) {
    if (rec?.type === "message") {
      const m = rec as RawMessage;
      const parts = (m.content || []).map((c) => contentItemToText(c)).filter(Boolean) as string[];
      const text = parts.join("\n\n").trim();
      if (!text) continue;
      const role = m.role === "user" || m.role === "assistant" ? m.role : "system";
      messages.push({
        id: (m.id as string) || crypto.randomUUID(),
        role,
        text,
        timestamp: (m as any).timestamp,
        raw: rec,
      });
    }
  }
  return messages;
}

function contentItemToText(item: any): string | null {
  if (!item || typeof item !== "object") return null;
  // Common types observed: input_text, output_text. Gracefully handle others.
  if (typeof item.text === "string" && item.text.trim()) return item.text;
  // If a future schema wraps text differently, try a few fallbacks
  if (typeof item.content === "string" && item.content.trim()) return item.content;
  if (Array.isArray(item.content)) {
    const inner = item.content.map((x) => (typeof x === "string" ? x : "")).filter(Boolean).join("\n");
    if (inner.trim()) return inner;
  }
  return null;
}

