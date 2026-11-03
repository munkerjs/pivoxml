// Ürün videosu seslendirmesi — WORKER-GÜVENLİ. Ücretsiz: EMA Lightning (Türkçe, Apache-2.0) ve Piper (İngilizce, CC0/kamu
// malı sesler) sunucuda yerel çalışır. Ücretli: Gemini TTS (hesabın Gemini anahtarı), ElevenLabs (hesabın anahtarı).
// İstek biçimleri AI-Video-Factory media-gateway sağlayıcılarından (31 Eki 2026).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { VideoVoiceProvider } from "@velocity/db";
import { probeDuration, runProc } from "./ffmpeg";
import { spokenText } from "./spoken";
import { PRICES, type TimedWord } from "./plan";

const EMA_PYTHON = process.env.EMA_PYTHON || "/opt/ema/.venv/bin/python";
const EMA_SCRIPT = process.env.EMA_SCRIPT || path.join(process.cwd(), "scripts", "ema-say.py");
const PIPER_BIN = process.env.PIPER_BIN || "/opt/piper/piper";
const PIPER_VOICES = process.env.PIPER_VOICES || "/opt/piper/voices";
const GEMINI_TTS_MODEL = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";
const ELEVEN_MODEL = process.env.ELEVENLABS_MODEL || "eleven_v3";

export interface TtsClip { file: string; duration: number; words: TimedWord[] | null }
export interface TtsKeys { gemini: string | null; elevenlabs: string | null }

/** Bu sunucuda hangi ücretsiz motorlar kurulu (panel seçeneklerini buna göre açar). */
export function localVoiceEngines(): { ema: boolean; piper: string[] } {
  const ema = existsSync(EMA_PYTHON) && existsSync(EMA_SCRIPT);
  const piper = existsSync(PIPER_BIN) ? ["en_US-joe-medium", "en_US-kristin-medium"].filter((v) => existsSync(path.join(PIPER_VOICES, `${v}.onnx`))) : [];
  return { ema, piper };
}

/** Sahne metinlerini seslendirir; her sahne için ses dosyası + süre (+ varsa kelime zamanları). onCost: ücretli tutar. */
export async function synthesize(texts: string[], voice: { provider: VideoVoiceProvider; voiceId: string }, lang: string, keys: TtsKeys, dir: string,
  onCost: (usd: number, model: string) => Promise<void>): Promise<TtsClip[]> {
  await mkdir(dir, { recursive: true });
  const spoken = texts.map((t) => spokenText(t, lang));
  let clips: TtsClip[];
  switch (voice.provider) {
    case "ema": clips = await ema(spoken, dir); break;
    case "piper": clips = await piper(spoken, voice.voiceId, dir); break;
    case "gemini": clips = await gemini(texts, voice.voiceId, keys.gemini, dir); break;
    case "elevenlabs": clips = await eleven(texts, voice.voiceId, lang, keys.elevenlabs, dir); break;
  }
  const chars = texts.reduce((n, t) => n + t.length, 0);
  const usd = (chars / 1000) * PRICES.tts[voice.provider];
  if (usd > 0) await onCost(usd, voice.provider === "gemini" ? GEMINI_TTS_MODEL : ELEVEN_MODEL);
  return clips;
}

async function ema(texts: string[], dir: string): Promise<TtsClip[]> {
  if (!existsSync(EMA_PYTHON)) throw new Error("Ücretsiz Türkçe ses motoru (EMA Lightning) bu sunucuda kurulu değil.");
  const req = path.join(dir, "istek.json");
  await writeFile(req, JSON.stringify({ texts, seed: 1 }), "utf8");
  // Model süreç başına bir kez yüklenir; bütün sahneler tek çağrıda okunur. Sunucunun sanal işlemcisinde AVX yok; torch'un
  // içindeki MKL vektör matematiği ara ara AVX-512 çekirdeği (mkl_vml_kernel_sCos_Z0…) seçip SIGILL ile çöküyordu (~%6, prod) →
  // SSE4.2 yoluna sabitlenir; yine çökerse iki kez daha denenir. Ağırlıklar imajda → çevrimdışı.
  const env = { ...process.env, MKL_ENABLE_INSTRUCTIONS: process.env.MKL_ENABLE_INSTRUCTIONS || "SSE4_2", MKL_CBWR: process.env.MKL_CBWR || "SSE4_2", HF_HUB_OFFLINE: "1", OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || "2" };
  for (let attempt = 0; ; attempt++) {
    try { await runProc(EMA_PYTHON, [EMA_SCRIPT, "--istek", req, "--cikti", dir], { timeoutMs: 15 * 60_000, env }); break; }
    catch (e) {
      if (attempt >= 2 || !/SIGILL|hata kodu 132/.test((e as Error).message)) throw e;
    }
  }
  const words = JSON.parse(await readFile(path.join(dir, "kelimeler.json"), "utf8")) as TimedWord[][];
  return Promise.all(texts.map(async (_, i) => {
    const file = path.join(dir, `${i}.wav`);
    return { file, duration: await probeDuration(file), words: words[i]?.length ? words[i] : null };
  }));
}

async function piper(texts: string[], voiceId: string, dir: string): Promise<TtsClip[]> {
  const model = path.join(PIPER_VOICES, `${voiceId}.onnx`);
  if (!/^[a-zA-Z_-]+-[a-z]+-(low|medium|high)$/.test(voiceId) || !existsSync(model)) throw new Error("Seçilen ücretsiz İngilizce ses bu sunucuda kurulu değil.");
  const out: TtsClip[] = [];
  for (let i = 0; i < texts.length; i++) {
    const file = path.join(dir, `${i}.wav`);
    await runProc(PIPER_BIN, ["--model", model, "--output_file", file, "--sentence_silence", "0.25"], { input: texts[i], timeoutMs: 3 * 60_000 });
    out.push({ file, duration: await probeDuration(file), words: null });
  }
  return out;
}

/** Ham 16 bit PCM'i WAV'a sarar (Gemini TTS ham PCM döndürür). */
function pcmToWav(pcm: Buffer, rate: number): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function gemini(texts: string[], voiceName: string, key: string | null, dir: string): Promise<TtsClip[]> {
  if (!key) throw new Error("Gemini sesi için Entegrasyonlar'da Gemini API anahtarı gerekli.");
  const out: TtsClip[] = [];
  for (let i = 0; i < texts.length; i++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TTS_MODEL}:generateContent`, {
      method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Read in a clear, warm, natural product-demo voice:\n${texts[i]}` }] }],
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } },
      }),
    });
    if (res.status === 404) throw new Error(`Gemini ses modeli bulunamadı (${GEMINI_TTS_MODEL}).`);
    if (res.status === 429) throw new Error("Gemini ses kotası doldu — biraz sonra tekrar deneyin ya da başka ses seçin.");
    if (!res.ok) throw new Error(`Gemini seslendirme başarısız (HTTP ${res.status}).`);
    const j = (await res.json()) as { candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[] };
    const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!part?.data) throw new Error("Gemini ses döndürmedi.");
    const rate = Number(/rate=(\d+)/.exec(part.mimeType ?? "")?.[1] ?? 24_000);
    const file = path.join(dir, `${i}.wav`);
    await writeFile(file, pcmToWav(Buffer.from(part.data, "base64"), rate));
    out.push({ file, duration: await probeDuration(file), words: null });
  }
  return out;
}

/** ElevenLabs karakter hizalamasını kelimelere çevirir. */
export function charsToWords(chars: string[], starts: number[], ends: number[]): TimedWord[] {
  const words: TimedWord[] = [];
  let cur = "", s = 0, e = 0;
  chars.forEach((c, i) => {
    if (/\s/.test(c)) { if (cur) words.push({ text: cur, start: s, end: e }); cur = ""; return; }
    if (!cur) s = starts[i] ?? e;
    cur += c; e = ends[i] ?? s;
  });
  if (cur) words.push({ text: cur, start: s, end: e });
  return words;
}

async function eleven(texts: string[], voiceId: string, lang: string, key: string | null, dir: string): Promise<TtsClip[]> {
  if (!key) throw new Error("ElevenLabs sesi için Entegrasyonlar'da ElevenLabs API anahtarı gerekli.");
  const out: TtsClip[] = [];
  for (let i = 0; i < texts.length; i++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST", headers: { "xi-api-key": key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({ text: texts[i], model_id: ELEVEN_MODEL, language_code: lang }),
    });
    if (res.status === 401) throw new Error("ElevenLabs anahtarı geçersiz.");
    if (res.status === 402 || res.status === 429) throw new Error("ElevenLabs kotası/kredisi yetersiz.");
    if (!res.ok) throw new Error(`ElevenLabs seslendirme başarısız (HTTP ${res.status}): ${(await res.text().catch(() => "")).slice(0, 160)}`);
    const j = (await res.json()) as { audio_base64?: string; alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } };
    if (!j.audio_base64) throw new Error("ElevenLabs ses döndürmedi.");
    const file = path.join(dir, `${i}.mp3`);
    await writeFile(file, Buffer.from(j.audio_base64, "base64"));
    const a = j.alignment;
    out.push({ file, duration: await probeDuration(file), words: a ? charsToWords(a.characters, a.character_start_times_seconds, a.character_end_times_seconds) : null });
  }
  return out;
}

/** Hesabın ElevenLabs sesleri (panel seçimi için). */
export async function listElevenVoices(key: string): Promise<{ id: string; name: string; labels: string }[]> {
  const res = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": key }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 401) throw new Error("ElevenLabs anahtarı geçersiz.");
  if (!res.ok) throw new Error(`ElevenLabs sesleri alınamadı (HTTP ${res.status}).`);
  const j = (await res.json()) as { voices?: { voice_id: string; name: string; labels?: Record<string, string> }[] };
  return (j.voices ?? []).slice(0, 100).map((v) => ({ id: v.voice_id, name: v.name, labels: Object.values(v.labels ?? {}).join(", ") }));
}
