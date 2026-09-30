/** Yalnız sunucuda saklanan ek içerik; istemciye sadece ad/boyut/tür gönderilir. */
export interface AssistantAttachment {
  name: string;
  size: number;
  mimeType: string;
  sha256: string;
  text?: string;
  base64?: string;
}
export interface AssistantTurnContext {
  modelId: string;
  modelLabel: string;
  provider: string;
  responseStyle: 'short' | 'standard' | 'detailed';
  attachments: AssistantAttachment[];
}
