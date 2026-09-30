import { expect, it } from "vitest";
import { availableAssistantModels } from "./model-options";
it("exposes only active catalog models whose provider has a configured key", () => {
  const models = [
    {
      id: "o",
      provider: "openai",
      label: "OpenAI",
      modelId: "o",
      isActive: true,
    },
    {
      id: "a",
      provider: "anthropic",
      label: "Claude",
      modelId: "a",
      isActive: true,
    },
    {
      id: "g",
      provider: "gemini",
      label: "Gemini",
      modelId: "g",
      isActive: false,
    },
    {
      id: "x",
      provider: "unknown",
      label: "Other",
      modelId: "x",
      isActive: true,
    },
  ];
  expect(
    availableAssistantModels(models, {
      openaiKeySet: true,
      anthropicKeySet: false,
      geminiKeySet: true,
    })
  ).toEqual([{ id: "o", provider: "openai", label: "OpenAI", modelId: "o" }]);
});
