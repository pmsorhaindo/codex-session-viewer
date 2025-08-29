export type RawRecord = Record<string, any>;

export type MessageContentItem = {
  type: string;
  text?: string;
  [k: string]: any;
};

export type RawMessage = {
  type: "message";
  id?: string | null;
  role: "user" | "assistant" | string;
  content: MessageContentItem[];
  timestamp?: string;
  [k: string]: any;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  timestamp?: string;
  raw: RawRecord;
};

