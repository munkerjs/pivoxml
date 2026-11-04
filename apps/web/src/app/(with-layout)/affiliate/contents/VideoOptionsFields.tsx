"use client";
// Yazıya bağlı video seçenekleri (Yeni Üret > Ayarlar > Video ve yazı düzenleyicisi): (a) YouTube senaryosu (yazıdan, panelde yazının
// altında), (b) AI ürün videosu (sahip = yazının ana ürünü; worker `video-runs`; bitince sitedeki yazının EN ALTINA gömülür).
// Ses listesi sunucudaki ücretsiz motorlar + hesabın anahtarlarına göre süzülür; uygun ses yoksa nedeni yazılır (sessizce kapanmaz).
import React from "react";
import { Info } from "lucide-react";
import { LENGTHS, VIDEO_LANGS, VOICES, voiceFits } from "@/lib/productVideo/plan";
import { CONTENT_LENGTHS, type ContentLength } from "@/lib/affiliate/content";
import { cn } from "@/lib/utils";
import { selectCls } from "../gridKit";
import type { ArticleVideoRequest } from "../actions";

export interface VideoEnv { engines: { ema: boolean; piper: string[] }; keys: { gemini: boolean; elevenlabs: boolean; pexels: boolean; pixabay: boolean }; aiReady: boolean }
export interface VideoChoice {
  youtube: boolean; ytLength: ContentLength;
  ai: boolean; length: "xs" | "short" | "medium" | "long"; aspect: "16:9" | "9:16";
  /** "auto" = dile uygun ilk kullanılabilir ses; ya da "provider:voiceId". */
  voice: string; stock: boolean;
}
export const DEFAULT_VIDEO_CHOICE: VideoChoice = { youtube: false, ytLength: "normal", ai: false, length: "short", aspect: "16:9", voice: "auto", stock: false };

export const videoRequest = (c: VideoChoice): ArticleVideoRequest => {
  const [provider, voiceId] = c.voice === "auto" ? [undefined, undefined] : c.voice.split(":");
  return { length: c.length, aspect: c.aspect, stock: c.stock, ...(provider ? { voice: { provider, voiceId } } : {}) };
};

/** Bu dil için kullanılabilir sesler (ElevenLabs hariç: ses kimliği gerekir, stüdyodan seçilir). */
export function usableVoices(env: VideoEnv | null, lang: string) {
  if (!env) return [];
  return VOICES.filter((v) => voiceFits(v, lang) && (v.provider === "ema" ? env.engines.ema : v.provider === "piper" ? env.engines.piper.includes(v.id) : v.provider === "gemini" ? env.keys.gemini : false));
}

/** Video üretilemiyorsa nedeni (yoksa null). `lang` "auto" ise dil kontrolü üretimde yapılır. */
export function videoBlocker(env: VideoEnv | null, lang: string): string | null {
  if (!env) return "Video ortamı yükleniyor…";
  if (!env.aiReady) return "Senaryo için bir AI modeli gerekli (Entegrasyonlar > Yapay Zeka).";
  if (lang === "auto") return null;
  if (!VIDEO_LANGS.some((l) => l.code === lang)) return `Bu dilde video üretilemiyor (desteklenen: ${VIDEO_LANGS.map((l) => l.label).join(", ")}).`;
  if (!usableVoices(env, lang).length) return "Bu dil için kullanılabilir ses yok: sunucuda ücretsiz ses yalnız Türkçe ve İngilizce. Entegrasyonlar'dan Gemini anahtarı ekleyin ya da dili değiştirin.";
  return null;
}

export function VideoOptionsFields({ env, lang, value, onChange, hideYoutube }: {
  env: VideoEnv | null; lang: string; value: VideoChoice; onChange: (v: VideoChoice) => void; hideYoutube?: boolean;
}) {
  const set = <K extends keyof VideoChoice>(k: K, v: VideoChoice[K]) => onChange({ ...value, [k]: v });
  const blocker = videoBlocker(env, lang);
  const voices = lang === "auto" ? [] : usableVoices(env, lang);
  return (
    <div className="space-y-3">
      {!hideYoutube && (
        <div className="rounded-lg border p-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={value.youtube} onChange={(e) => set("youtube", e.target.checked)} />
            <span>
              <span className="font-medium">YouTube senaryosu da yaz</span>
              <span className="block text-xs text-muted-foreground">Yazıdan başlık, açıklama (ortaklık bildirimi + bağlantı), etiketler, bölümler ve seslendirme metni. Panelde yazının altında görünür; siteye gitmez. +1 AI isteği.</span>
            </span>
          </label>
          {value.youtube && (
            <div className="mt-2 flex flex-wrap items-center gap-2 pl-6 text-xs">
              Konuşma süresi:
              {CONTENT_LENGTHS.map((l) => (
                <button key={l.key} type="button" onClick={() => set("ytLength", l.key)}
                  className={cn("rounded-full border px-2.5 py-0.5", value.ytLength === l.key ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted")}>
                  {l.label}{l.key === "short" ? " (2-3 dk)" : l.key === "normal" ? " (4-6 dk)" : " (7-9 dk)"}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="rounded-lg border p-3">
        <label className={cn("flex items-start gap-2 text-sm", blocker && lang !== "auto" && "opacity-70")}>
          <input type="checkbox" className="mt-1" checked={value.ai} disabled={!!blocker && !value.ai} onChange={(e) => set("ai", e.target.checked)} />
          <span>
            <span className="font-medium">AI video üret ve yazının altına ekle</span>
            <span className="block text-xs text-muted-foreground">
              Yazının ana (ilk) ürünü için kısa video: AI senaryo → seslendirme + ürün görselleri → sunucuda üretim (birkaç dakika). Hazır olunca
              yazı sitede yayındaysa video en alta “Video” bölümü olarak eklenir ve yazı otomatik güncellenir. Fotoğraf modu ve ücretsiz sesler ücretsizdir.
            </span>
          </span>
        </label>
        {blocker && <p className="mt-2 flex gap-1.5 pl-6 text-xs text-amber-700 dark:text-amber-400"><Info className="mt-0.5 size-3.5 shrink-0" /> {blocker}</p>}
        {value.ai && (
          <div className="mt-3 grid gap-3 pl-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <span className="text-xs font-medium">Süre</span>
              <select className={selectCls} value={value.length} onChange={(e) => set("length", e.target.value as VideoChoice["length"])}>
                {(Object.keys(LENGTHS) as VideoChoice["length"][]).map((k) => <option key={k} value={k}>{LENGTHS[k].label}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <span className="text-xs font-medium">Biçim</span>
              <select className={selectCls} value={value.aspect} onChange={(e) => set("aspect", e.target.value as VideoChoice["aspect"])}>
                <option value="16:9">Yatay 16:9 (blog, YouTube)</option>
                <option value="9:16">Dikey 9:16 (Shorts, Reels)</option>
              </select>
            </div>
            <div className="space-y-1">
              <span className="text-xs font-medium">Ses</span>
              <select className={selectCls} value={value.voice} onChange={(e) => set("voice", e.target.value)}>
                <option value="auto">Otomatik (dile uygun ses)</option>
                {voices.map((v) => <option key={`${v.provider}:${v.id}`} value={`${v.provider}:${v.id}`}>{v.label}</option>)}
              </select>
            </div>
            <label className="flex items-end gap-2 pb-2 text-xs">
              <input type="checkbox" checked={value.stock} disabled={!env?.keys.pexels && !env?.keys.pixabay} onChange={(e) => set("stock", e.target.checked)} />
              Stok video sahneleri {!env?.keys.pexels && !env?.keys.pixabay ? "(Pexels/Pixabay anahtarı gerekli)" : "(ücretsiz)"}
            </label>
            <p className="text-[11px] text-muted-foreground sm:col-span-2 lg:col-span-4">
              Senaryoyu üretimden sonra düzenleyip yeniden üretebilirsiniz (İçerikler &gt; yazı &gt; Video). Amazon görselleri videoda kullanılırken ortaklık
              sözleşmesine dikkat edin; stok sahneler bu riski azaltır.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
