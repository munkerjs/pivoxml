export interface AssistantConversation {
  id: string;
  title: string;
  updatedAt: string;
}
export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  sources: { label: string; href: string }[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  observedAt: string | null;
}
export interface AssistantThread {
  conversation: AssistantConversation;
  messages: AssistantMessage[];
}

export type AssistantSendResult =
  | { ok: true; thread: AssistantThread }
  | { ok: false; error: string };
