// OpenAI uyumlu AI sağlayıcı ön ayarları (Entegrasyonlar > Ücretsiz Modeller). Saf veri — istemci de import eder.
// Model adları sağlayıcılarda sık değişir: önerilenler başlangıç içindir, "Modelleri getir" güncel listeyi sağlayıcıdan çeker.
// Fiyatlar USD / 1M token (0 = ücretsiz katman). Ücretli olanlar yaklaşık; bağlantıda düzenlenebilir.

export type PresetTier = "free" | "cheap" | "custom";
export interface PresetModel { id: string; label: string; inputUsd: number; outputUsd: number; note?: string }
export interface ProviderPreset {
  id: string; name: string; baseUrl: string; keyUrl: string; tier: PresetTier;
  /** Türkçe içerik kalitesi + hız için kısa değerlendirme (kullanıcıya gösterilir). */
  blurb: string; limits: string; models: PresetModel[];
  /** Önerilen sırada kullanılacak öncelik (küçük = önce). */
  rank: number;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "google", name: "Google AI Studio (Gemini)", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyUrl: "https://aistudio.google.com/apikey",
    tier: "free", rank: 1,
    blurb: "Türkçe SEO metninde en iyi ücretsiz seçenek. Faturalandırması kapalı bir projede anahtar alın — ücretsiz katman kullanılır.",
    limits: "Ücretsiz: Flash / Flash-Lite, dakika ve gün başına istek sınırlı (Pro ücretli).",
    models: [
      // 2.5 Flash-Lite yeni kullanıcılara kapandı (Google 404, 2026-10) → 3.5 Flash-Lite.
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", inputUsd: 0, outputUsd: 0, note: "Önerilen — hızlı, yüksek kota" },
      { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash", inputUsd: 0, outputUsd: 0, note: "Daha güçlü, kota düşük" },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", inputUsd: 0, outputUsd: 0, note: "Günlük kota düşük" },
    ],
  },
  {
    id: "cerebras", name: "Cerebras", baseUrl: "https://api.cerebras.ai/v1", keyUrl: "https://cloud.cerebras.ai",
    tier: "free", rank: 2,
    blurb: "Çok hızlı açık modeller; büyük Qwen modeli çok dilli içerikte güçlü.",
    limits: "Ücretsiz: günde ~1M token, kartsız.",
    models: [
      { id: "qwen-3-235b-a22b-instruct-2507", label: "Qwen 3 235B Instruct", inputUsd: 0, outputUsd: 0, note: "Çok dilli, güçlü" },
      { id: "gpt-oss-120b", label: "GPT-OSS 120B", inputUsd: 0, outputUsd: 0 },
      { id: "llama-3.3-70b", label: "Llama 3.3 70B", inputUsd: 0, outputUsd: 0 },
    ],
  },
  {
    id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", keyUrl: "https://console.groq.com/keys",
    tier: "free", rank: 3,
    blurb: "Anında yanıt veren açık modeller; analiz ve kısa metinlerde çok iyi.",
    limits: "Ücretsiz: dakikada ~30 istek, model başına günlük sınır, kartsız.",
    models: [
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", inputUsd: 0, outputUsd: 0, note: "Önerilen" },
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B", inputUsd: 0, outputUsd: 0 },
      { id: "qwen/qwen3-32b", label: "Qwen 3 32B", inputUsd: 0, outputUsd: 0 },
    ],
  },
  {
    id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys",
    tier: "free", rank: 4,
    blurb: "Tek anahtarla onlarca ücretsiz model (DeepSeek, Qwen, Llama…). “Modelleri getir” yalnız ücretsizleri işaretler.",
    limits: "Ücretsiz modeller (:free) dakika/gün sınırlı; küçük bir bakiye yüklenirse sınır artar.",
    models: [
      { id: "deepseek/deepseek-chat-v3-0324:free", label: "DeepSeek V3 (ücretsiz)", inputUsd: 0, outputUsd: 0 },
      { id: "qwen/qwen3-235b-a22b:free", label: "Qwen 3 235B (ücretsiz)", inputUsd: 0, outputUsd: 0 },
      { id: "meta-llama/llama-3.3-70b-instruct:free", label: "Llama 3.3 70B (ücretsiz)", inputUsd: 0, outputUsd: 0 },
    ],
  },
  {
    id: "mistral", name: "Mistral", baseUrl: "https://api.mistral.ai/v1", keyUrl: "https://console.mistral.ai/api-keys",
    tier: "free", rank: 5,
    blurb: "Avrupa merkezli; “Experiment” planı ücretsiz, Türkçesi makul.",
    limits: "Ücretsiz plan: düşük hız sınırı, veriler model eğitiminde kullanılabilir.",
    models: [
      { id: "mistral-small-latest", label: "Mistral Small", inputUsd: 0, outputUsd: 0 },
      { id: "mistral-medium-latest", label: "Mistral Medium", inputUsd: 0, outputUsd: 0 },
    ],
  },
  {
    id: "github", name: "GitHub Models", baseUrl: "https://models.github.ai/inference", keyUrl: "https://github.com/settings/personal-access-tokens",
    tier: "free", rank: 6,
    blurb: "GitHub hesabıyla GPT-4.1 mini gibi modelleri ücretsiz deneme; toplu iş için sınırlar düşük.",
    limits: "Ücretsiz: günlük istek sayısı düşük. Token'a “models: read” izni verin.",
    models: [
      { id: "openai/gpt-4.1-mini", label: "GPT-4.1 mini", inputUsd: 0, outputUsd: 0 },
      { id: "openai/gpt-4o-mini", label: "GPT-4o mini", inputUsd: 0, outputUsd: 0 },
    ],
  },
  {
    id: "opencode", name: "OpenCode Zen", baseUrl: "https://opencode.ai/zen/v1", keyUrl: "https://opencode.ai/zen",
    tier: "free", rank: 7,
    blurb: "OpenCode ekibinin seçtiği modeller; bir kısmı ücretsiz (adı “-free” ile biter).",
    limits: "Hesap açarken ödeme bilgisi istenir; ücretsiz modeller süreli olabilir.",
    models: [
      { id: "deepseek-v4-flash-free", label: "DeepSeek V4 Flash (ücretsiz)", inputUsd: 0, outputUsd: 0 },
      { id: "qwen3.6-plus-free", label: "Qwen 3.6 Plus (ücretsiz)", inputUsd: 0, outputUsd: 0 },
    ],
  },
  {
    // Workers AI: OpenAI uyumlu uç hesap kimliği ister (adresteki HESAP_ID formda doldurulur). Aynı bağlantı Görsel
    // Stüdyosu'nda ÜCRETSİZ görsel üretimi de açar (FLUX.1 schnell, Apache-2.0 → ticari kullanım serbest).
    id: "cloudflare", name: "Cloudflare Workers AI", baseUrl: "https://api.cloudflare.com/client/v4/accounts/HESAP_ID/ai/v1", keyUrl: "https://dash.cloudflare.com/profile/api-tokens",
    tier: "free", rank: 7,
    blurb: "Ücretsiz Cloudflare hesabıyla günlük kota; bu bağlantı Görsel Stüdyosu'nda ÜCRETSİZ AI görsel üretimini de açar (FLUX.1 schnell — ticari kullanım serbest). Token'a “Workers AI” izni verin.",
    limits: "Ücretsiz: günde 10.000 “neuron” (≈ 1024 px'lik 100+ görsel). Aşınca istek reddedilir; ücretli plana geçmeden ücret kesilmez.",
    models: [
      { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", label: "Llama 3.3 70B", inputUsd: 0, outputUsd: 0, note: "Önerilen" },
    ],
  },
  {
    id: "xai", name: "xAI Grok", baseUrl: "https://api.x.ai/v1", keyUrl: "https://console.x.ai",
    tier: "cheap", rank: 8,
    blurb: "Çok ucuz hızlı Grok modelleri; yeni hesaplara dönemsel ücretsiz kredi verilebiliyor.",
    limits: "Ücretli (çok düşük birim fiyat). Fiyatı bağlantıda güncelleyin.",
    models: [{ id: "grok-4-1-fast-non-reasoning", label: "Grok 4.1 Fast", inputUsd: 0.2, outputUsd: 0.5 }],
  },
  {
    id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", keyUrl: "https://platform.deepseek.com/api_keys",
    tier: "cheap", rank: 9,
    blurb: "GPT-4 sınıfı kalite, çok düşük fiyat; ücretsiz modeller tükenince güvenli yedek.",
    limits: "Ücretli (yaklaşık fiyat; bağlantıda güncelleyin).",
    models: [{ id: "deepseek-chat", label: "DeepSeek Chat", inputUsd: 0.28, outputUsd: 0.42 }],
  },
  {
    id: "custom", name: "Özel (OpenAI uyumlu)", baseUrl: "https://", keyUrl: "", tier: "custom", rank: 20,
    blurb: "OpenAI ile aynı /chat/completions biçimini sunan herhangi bir servis (Together, Fireworks, kendi sunucunuz…).",
    limits: "Adres, anahtar ve model adlarını kendiniz girin.",
    models: [],
  },
];
export const presetById = (id: string) => PROVIDER_PRESETS.find((p) => p.id === id) ?? PROVIDER_PRESETS[PROVIDER_PRESETS.length - 1];

export const AI_GROUP_META: { key: "seo" | "content" | "analysis"; title: string; desc: string }[] = [
  { key: "seo", title: "Toplu SEO", desc: "Toplu SEO Editörü planları rotadaki ilk modeli kullanır. Ücretsiz modelde kota dolarsa ürün bekletilip otomatik yeniden denenir." },
  { key: "content", title: "İçerik üretimi", desc: "Ürün detayında “AI ile Doldur”, blog yazıları, kategori açıklamaları, yasal sayfalar, kategori ağacı, mağaza kurucu. Sıradaki model yalnız öncekinin kotası dolarsa/hata verirse kullanılır." },
  { key: "analysis", title: "Analiz ve sınıflandırma", desc: "Ürün Analizi (ürün detayı ve “önce analiz edip üret”), kategori birleştirme, komisyon içe aktarma, tedarik e-postası, AI görünürlük soruları." },
];
