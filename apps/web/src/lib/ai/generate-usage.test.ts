import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@velocity/db", () => ({
  logAiUsage: vi.fn(async () => {}),
  getTenantLimit: vi.fn(async () => null),
  countAiRequestsThisMonth: vi.fn(async () => 0),
}));
import { generateText } from "./generate";
const cfg = {
  provider: "openai",
  modelId: "test",
  apiKey: "test",
} as Parameters<typeof generateText>[0];
beforeEach(() => {
  vi.restoreAllMocks();
});
it("strict usage is awaited and returned tokens are accounted before result", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              { message: { content: '{"x":1}' }, finish_reason: "stop" },
            ],
            usage: { prompt_tokens: 21, completion_tokens: 9 },
          })
        )
    )
  );
  const calls: unknown[] = [];
  const value = await generateText(cfg, "system", "user", 40, {
    strict: true,
    onUsage: async u => {
      calls.push(u);
    },
  });
  expect(value).toBe('{"x":1}');
  expect(calls).toEqual([{ inputTokens: 21, outputTokens: 9 }]);
});
it("strict generation does not treat missing usage as zero charge", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: "{}" } }] })
        )
    )
  );
  await expect(
    generateText(cfg, "s", "u", 40, { strict: true })
  ).rejects.toThrow(/kullanım/i);
});
it("strict Gemini output limit is not silently increased to8192", async () => {
  const fetcher = vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: "{}" }] }, finishReason: "STOP" },
          ],
          usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 },
        })
      )
  );
  vi.stubGlobal("fetch", fetcher);
  await generateText({ ...cfg, provider: "gemini" }, "s", "u", 500, {
    strict: true,
  });
  expect(
    JSON.parse(fetcher.mock.calls[0][1]!.body as string).generationConfig
      .maxOutputTokens
  ).toBe(500);
});
it('sends actual image blocks to each provider', async () => {
  for(const provider of ['openai','anthropic','gemini'] as const) {
    const fetcher=vi.fn(async()=>new Response(JSON.stringify({choices:[{message:{content:'ok'}}],content:[{text:'ok'}],candidates:[{content:{parts:[{text:'ok'}]}}]})));
    vi.stubGlobal('fetch',fetcher);
    await generateText({...cfg,provider},'s','u',100,{images:[{mimeType:'image/png',base64:'YWJj'}]});
    const body=JSON.parse((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    if(provider==='openai') expect(body.messages[1].content[0]).toEqual({type:'image_url',image_url:{url:'data:image/png;base64,YWJj'}});
    if(provider==='anthropic') expect(body.messages[0].content[0].source.data).toBe('YWJj');
    if(provider==='gemini') expect(body.contents[0].parts[0].inlineData.data).toBe('YWJj');
  }
});
