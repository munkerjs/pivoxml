export interface AssistantModelOption {
  id: string;
  provider: string;
  modelId: string;
  label: string;
}
export function availableAssistantModels(
  models: (AssistantModelOption & { isActive: boolean })[],
  keys: {
    openaiKeySet: boolean;
    anthropicKeySet: boolean;
    geminiKeySet: boolean;
  }
): AssistantModelOption[] {
  return models
    .filter(
      m =>
        m.isActive &&
        (m.provider === "openai"
          ? keys.openaiKeySet
          : m.provider === "anthropic"
            ? keys.anthropicKeySet
            : m.provider === "gemini"
              ? keys.geminiKeySet
              : false)
    )
    .map(({ id, provider, modelId, label }) => ({
      id,
      provider,
      modelId,
      label,
    }));
}
