import { describe, it, expect } from "vitest";
import { affiliateCallToAction, templatesFor, VIDEO_TEMPLATES, assetKey, buildAss, captionChunks, DEFAULT_LOOK, defaultVideoOptions, estimateVideo, normalizeLook, normalizeVideoOptions, normalizeVideoScript, scriptPrompt, videoSize, type SceneTiming } from "./plan";

describe("normalizeVideoOptions", () => {
  it("varsayılan: Türkçe ücretsiz EMA sesi, ücretli kaynaklar kapalı", () => {
    const o = normalizeVideoOptions({});
    expect(o.voice).toEqual({ provider: "ema", voiceId: "ema" });
    expect(o.sources).toEqual({ stock: false, aiImage: false, aiClip: "off", ownClips: false });
    expect(o.length).toBe("short");
  });
  it("dile uymayan ses düzeltilir; sınırlar uygulanır", () => {
    const o = normalizeVideoOptions({ lang: "en", voice: { provider: "ema", voiceId: "ema" }, budgetUsd: 999, maxAiClips: 40, sources: { aiClip: "turbo" } });
    expect(o.voice.provider).toBe("piper"); // EMA yalnız Türkçe → aynı sağlayıcıda dile uyan yoksa varsayılana
    expect(o.budgetUsd).toBe(50);
    expect(o.maxAiClips).toBe(6);
    expect(o.sources.aiClip).toBe("off");
  });
  it("ElevenLabs ses kimliği biçim denetiminden geçer", () => {
    expect(normalizeVideoOptions({ voice: { provider: "elevenlabs", voiceId: "JBFqnCBsd6RMkjVDRZzb" } }).voice).toEqual({ provider: "elevenlabs", voiceId: "JBFqnCBsd6RMkjVDRZzb" });
    expect(normalizeVideoOptions({ voice: { provider: "elevenlabs", voiceId: "../x" } }).voice.provider).toBe("ema");
  });
});

describe("normalizeVideoScript", () => {
  const opts = { ...defaultVideoOptions("tr"), sources: { stock: true, aiImage: false, aiClip: "economy" as const }, maxAiClips: 1 };
  it("kapalı kaynak ürün fotoğrafına düşer, AI klip sınırı uygulanır, fiyat cümlesi atılır", () => {
    const s = normalizeVideoScript({
      title: "Kraf Laminasyon",
      scenes: [
        { heading: "Tanıtım", narration: "Belgeleriniz için pratik bir makine. Şimdi sadece 499 TL.", visual: { kind: "ai_image", prompt: "x" } },
        { heading: "Isınma", narration: "Makineyi açın ve ışığı bekleyin.", visual: { kind: "ai_clip", image: 0, prompt: "hand turns on laminator" } },
        { heading: "Poşet", narration: "Belgeyi poşete yerleştirin.", visual: { kind: "ai_clip", image: 1, prompt: "x" } },
        { heading: "Ortam", narration: "Ofiste kullanın.", visual: { kind: "stock", query: "office documents" } },
        { heading: "Boş", narration: "En ucuz fiyat bizde!", visual: { kind: "product", image: 0 } },
        { heading: "Hatalı", narration: "Fotoğraf yok.", visual: { kind: "product", image: 9 } },
      ],
    }, opts, 2);
    expect(s.scenes.map((x) => x.visual.kind)).toEqual(["product", "ai_clip", "product", "stock", "product"]);
    expect(s.scenes[0].narration).toBe("Belgeleriniz için pratik bir makine.");
    expect(s.scenes.some((x) => /ucuz/.test(x.narration))).toBe(false);
    expect(s.scenes[4].visual).toEqual({ kind: "product", image: 0 }); // geçersiz foto no → sıraya göre
  });
});

describe("estimateVideo", () => {
  it("ücretsiz ses + ürün fotoğrafı = 0 $; AI klip saniye fiyatıyla", () => {
    const o = defaultVideoOptions("tr");
    const s = { title: "", scenes: [{ id: "s1", heading: "", narration: "bir iki üç dört beş altı yedi sekiz dokuz on", visual: { kind: "product" as const, image: 0 } }] };
    expect(estimateVideo(s, o).costUsd).toBe(0);
    const paid = { ...o, voice: { provider: "gemini" as const, voiceId: "Kore" }, sources: { stock: false, aiImage: false, aiClip: "quality" as const } };
    const e = estimateVideo({ title: "", scenes: [{ ...s.scenes[0], visual: { kind: "ai_clip", image: 0, prompt: "x" } }] }, paid);
    expect(e.costUsd).toBeCloseTo(5 * 0.084 + (44 / 1000) * 0.017, 3);
  });
});

describe("scriptPrompt", () => {
  it("yalnız açık kaynakları anlatır ve uydurma yasağını içerir", () => {
    const o = defaultVideoOptions("tr");
    const p = scriptPrompt({ name: "Kraf A4 Laminasyon", imageCount: 3 }, o);
    expect(p.system).toContain('"kind":"product"');
    expect(p.system).not.toContain('"kind":"stock"');
    expect(p.system).toMatch(/UYDURMA/);
    expect(p.user).toContain("Kraf A4 Laminasyon");
  });
});

describe("altyazı", () => {
  const t: SceneTiming = { start: 10, duration: 5, heading: "Isınma", narration: "Makineyi açın. Işığın yanmasını bekleyin, sonra poşeti yerleştirin.", words: null, voiceStart: 0.2, voiceDuration: 4.4 };
  it("kelime zamanı yoksa orantılı; satırlar sınırı aşmaz ve sırayla", () => {
    const c = captionChunks(t, 30);
    expect(c.length).toBeGreaterThan(1);
    expect(c.every((x) => x.text.length <= 30 || !x.text.includes(" "))).toBe(true);
    expect(c[0].start).toBeCloseTo(10.2, 5);
    for (let i = 1; i < c.length; i++) expect(c[i].start).toBeGreaterThanOrEqual(c[i - 1].start);
  });
  it("motor kelimeleri eşleşirse zamanlar motordan, yazım senaryodan", () => {
    const words = t.narration.split(" ").map((w, i) => ({ text: w.toLowerCase().replace(/[.,]/g, ""), start: i * 0.5, end: i * 0.5 + 0.4 }));
    const c = captionChunks({ ...t, words }, 100);
    expect(c[0].text.startsWith("Makineyi açın.")).toBe(true);
    expect(c[0].start).toBeCloseTo(10.2, 5);
  });
  it("ASS: stil komutu enjeksiyonu etkisiz, başlık ve altyazı satırları var", () => {
    const ass = buildAss("Ürün {\\b1}", [{ ...t, start: 0, heading: "Kurulum" }], { width: 1920, height: 1080, captions: true });
    expect(ass).toContain("PlayResX: 1920");
    expect(ass).not.toContain("{\\b1}");
    expect(ass).toMatch(/Dialogue: 0,.*Cap/);
    expect(ass).toMatch(/Title,,0,0,0,,\{\\fad\(250,300\)\}Ürün/);
  });
});

describe("assetKey", () => {
  it("kararlı ve girdiye duyarlı", () => {
    expect(assetKey(["a", "b"])).toBe(assetKey(["a", "b"]));
    expect(assetKey(["a", "b"])).not.toBe(assetKey(["ab"]));
    expect(assetKey(["x"])).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("görünüm ayarları", () => {
  it("eski işte look yok → varsayılan; bozuk alanlar düzeltilir, hız sınırlanır", () => {
    expect(normalizeVideoOptions({}).look).toEqual(DEFAULT_LOOK);
    const l = normalizeLook({ quality: "4k", captionSize: "l", captionStyle: "outline", captionPos: "top", motion: false, transition: "cut", titleCard: false, speechRate: 3 });
    expect(l).toEqual({ ...DEFAULT_LOOK, captionSize: "l", captionStyle: "outline", captionPos: "top", motion: false, transition: "cut", titleCard: false, speechRate: 1.25 });
  });
  it("çözünürlük biçime göre", () => {
    expect(videoSize("16:9", "1080p")).toEqual([1920, 1080]);
    expect(videoSize("9:16", "720p")).toEqual([720, 1280]);
  });
  it("altyazı/başlık kapatılabilir, üstte altyazıda başlık sol alta iner", () => {
    const t: SceneTiming[] = [
      { start: 0, duration: 5, heading: "Tanıtım", narration: "Birinci sahne anlatımı.", words: null, voiceStart: 0.7, voiceDuration: 3 },
      { start: 5, duration: 5, heading: "Kullanım", narration: "İkinci sahne anlatımı.", words: null, voiceStart: 0.25, voiceDuration: 3 },
    ];
    const off = buildAss("Başlık", t, { width: 1920, height: 1080, captions: false, look: { ...DEFAULT_LOOK, titleCard: false, headings: false } });
    expect(off).not.toMatch(/^Dialogue/m);
    const top = buildAss("Başlık", t, { width: 1920, height: 1080, captions: true, look: { ...DEFAULT_LOOK, captionPos: "top", captionStyle: "outline" } });
    expect(top).toMatch(/^Style: Cap,[^\n]*,1,\d+,\d+,8,/m); // kontur + üst orta
    expect(top).toMatch(/^Style: Head,[^\n]*,3,\d+,0,1,\d+,\d+,\d+,1$/m); // sol alt
    expect(top).toMatch(/Title,,0,0,0,,.*Başlık/);
  });
  it("anlatım hızı süre tahminini kısaltır", () => {
    const script = { title: "", scenes: [{ id: "a", heading: "", narration: "bir iki üç dört beş altı yedi sekiz dokuz on on bir on iki", visual: { kind: "product" as const, image: 0 } }] };
    const base = defaultVideoOptions("tr");
    expect(estimateVideo(script, { ...base, look: { ...DEFAULT_LOOK, speechRate: 1.2 } }).seconds).toBeLessThan(estimateVideo(script, base).seconds);
  });
});

describe("şablonlar, yardımcı ürünler, kendi videolar", () => {
  const cid = "11111111-2222-3333-4444-555555555555";
  it("yardımcı ürünler doğrulanır (uuid, en çok 4, güvenli adres)", () => {
    const o = normalizeVideoOptions({ template: "together", companions: [{ id: cid, name: "Laminasyon Filmi", images: ["https://x.test/a.jpg", "javascript:alert(1)", "/uploads/b.png"] }, { id: "kötü" }], companionNote: "  filmi makineyle tanıt  " });
    expect(o.template).toBe("together");
    expect(o.companions).toEqual([{ id: cid, name: "Laminasyon Filmi", images: ["https://x.test/a.jpg", "/uploads/b.png"] }]);
    expect(o.companionNote).toBe("filmi makineyle tanıt");
    expect(normalizeVideoOptions({ template: "yok" }).template).toBe("usage");
  });
  it("companion ve own_clip görselleri doğrulanır", () => {
    const opts = { ...normalizeVideoOptions({ companions: [{ id: cid, name: "Film", images: ["/a.jpg", "/b.jpg"] }] }), sources: { stock: false, aiImage: false, aiClip: "off" as const, ownClips: true } };
    const s = normalizeVideoScript({ scenes: [
      { narration: "Film.", visual: { kind: "companion", product: 0, image: 5 } },
      { narration: "Yok.", visual: { kind: "companion", product: 3, image: 0 } },
      { narration: "Klip.", visual: { kind: "own_clip", video: 1, start: 12.4 } },
      { narration: "Taşan.", visual: { kind: "own_clip", video: 9, start: -3 } },
    ] }, opts, 2, { ownClips: 2 });
    expect(s.scenes.map((x) => x.visual)).toEqual([
      { kind: "companion", product: 0, image: 0 }, { kind: "product", image: 0 }, { kind: "own_clip", video: 1, start: 12 }, { kind: "own_clip", video: 0, start: 0 },
    ]);
    const off = normalizeVideoScript({ scenes: [{ narration: "Klip.", visual: { kind: "own_clip", video: 0, start: 0 } }] }, { ...opts, sources: { ...opts.sources, ownClips: false } }, 2, { ownClips: 2 });
    expect(off.scenes[0].visual.kind).toBe("product");
  });
  it("istem şablon akışını, yardımcı ürünü ve notu içerir", () => {
    const o = normalizeVideoOptions({ template: "together", companionNote: "filmi tanıt", companions: [{ id: cid, name: "Film", images: [] }] });
    const p = scriptPrompt({ name: "Makine", imageCount: 2, companions: [{ name: "Laminasyon Filmi 125 mic", imageCount: 1 }] }, o);
    expect(p.system).toMatch(/Birlikte kullanım/);
    expect(p.system).toMatch(/"kind":"companion"/);
    expect(p.user).toMatch(/YARDIMCI ÜRÜN 0/);
    expect(p.user).toMatch(/filmi tanıt/);
  });
});

describe("AI hareketli video modu", () => {
  const cid = "11111111-2222-3333-4444-555555555555";
  it("mod ai: klip kaynağı açılır, her sahne klip olabilir", () => {
    const o = normalizeVideoOptions({ mode: "ai" });
    expect(o.mode).toBe("ai");
    expect(o.sources.aiClip).toBe("economy");
    expect(o.maxAiClips).toBe(16);
    expect(normalizeVideoOptions({}).mode).toBe("photo");
  });
  it("ai_clip ilk kare ve yardımcı ürün referansları doğrulanır", () => {
    const o = normalizeVideoOptions({ mode: "ai", companions: [{ id: cid, name: "Film", images: ["/f.jpg"] }] });
    const s = normalizeVideoScript({ scenes: [
      { narration: "Kutuyu açın.", visual: { kind: "ai_clip", image: 0, frame: "box on desk", companions: [0, 0, 5], prompt: "hands open the box" } },
    ] }, o, 2);
    expect(s.scenes[0].visual).toEqual({ kind: "ai_clip", image: 0, prompt: "hands open the box", frame: "box on desk", companions: [0] });
    const est = estimateVideo(s, o);
    expect(est.parts.map((p) => p.label)).toEqual(["1 AI klip", "1 AI ilk kare"]);
  });
  it("istem: her sahne klip, notun eylemleri sırayla", () => {
    const p = scriptPrompt({ name: "Makine", imageCount: 2 }, normalizeVideoOptions({ mode: "ai", companionNote: "kutudan çıkar, filme koy, makineden geçir" }));
    expect(p.system).toMatch(/HER SAHNE ai_clip/);
    expect(p.system).toMatch(/SIRAYLA/);
  });
});

describe("affiliate (0194)", () => {
  it("affiliate senaryo istemi: güvenli mod kuralları + nötr kapanış; MSC isteminde yok", () => {
    const o = normalizeVideoOptions({ lang: "en" });
    const aff = scriptPrompt({ name: "Philips Café Gaia", imageCount: 3, affiliate: { platform: "Amazon" } }, o);
    expect(aff.system).toMatch(/BAĞIMSIZ bir inceleme/);
    expect(aff.system).toMatch(/Puan, yıldız, yorum sayısı/);
    expect(aff.system).toMatch(/BİREBİR alıntı/);
    expect(aff.system).toContain(affiliateCallToAction("en", "Amazon"));
    expect(aff.system).toMatch(/bağımsız ürün inceleme videoları/);
    const msc = scriptPrompt({ name: "Kraf A4 Laminasyon", imageCount: 3 }, o);
    expect(msc.system).not.toMatch(/BAĞIMSIZ bir inceleme/);
    expect(msc.system).toMatch(/e-ticaret ürün videoları/);
  });
  it("kapanış çağrısı dile göre, bilinmeyen dilde İngilizce", () => {
    expect(affiliateCallToAction("tr", "Etsy")).toBe("Güncel ayrıntılar için ürünü Etsy üzerinde inceleyebilirsiniz.");
    expect(affiliateCallToAction("xx", "eBay")).toMatch(/on eBay\.$/);
  });
  it("affiliate'te yardımcı ürün isteyen şablon yok; MSC'de tüm şablonlar", () => {
    expect(templatesFor("affiliate").some((t) => t.needsCompanion)).toBe(false);
    expect(templatesFor("msc")).toEqual(VIDEO_TEMPLATES);
  });
  it("senaryoda fiyat cümlesi atılır (scrubText)", () => {
    const o = normalizeVideoOptions({ lang: "tr" });
    const s = normalizeVideoScript({ title: "T", scenes: [{ heading: "a", narration: "Bu kahve makinesi şık. Fiyatı 2.999 TL.", visual: { kind: "product", image: 0 } }] }, o, 2);
    expect(s.scenes[0].narration).not.toMatch(/2\.999|TL/);
  });
});
