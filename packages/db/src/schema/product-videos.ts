// AI ürün videosu işleri (0191). Türler istemci de kullanır (yalnız `import type`).
import { index, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

export type ProductVideoStatus = "script" | "queued" | "rendering" | "done" | "failed" | "cancelled";
export type VideoVoiceProvider = "ema" | "piper" | "gemini" | "elevenlabs";
export type VideoAiClipMode = "off" | "economy" | "quality";

export interface ProductVideoOptions {
  lang: string;
  length: "short" | "medium" | "long";
  aspect: "16:9" | "9:16";
  voice: { provider: VideoVoiceProvider; voiceId: string };
  sources: { stock: boolean; aiImage: boolean; aiClip: VideoAiClipMode };
  /** En çok kaç sahne AI klibi olabilir (ücretli). */
  maxAiClips: number;
  /** Ücretli adımların toplam tavanı (USD). Aşılacaksa sahne ürün fotoğrafına düşer. */
  budgetUsd: number;
  captions: boolean;
  /** Görünüm/teknik ayarlar (senaryoyu etkilemez; eski işlerde yok → varsayılan). */
  look?: VideoLook;
  /** Ek yönlendirme (ör. "ofiste kullanım, A4 belge"). */
  brief?: string;
}

export interface VideoLook {
  /** Çözünürlük: 720p daha hızlı üretilir, dosya küçük. */
  quality: "720p" | "1080p";
  /** Açılışta video başlığı. */
  titleCard: boolean;
  /** Sahne başlıkları (sol üst). */
  headings: boolean;
  captionSize: "s" | "m" | "l";
  /** box = koyu kutu, outline = konturlu yazı. */
  captionStyle: "box" | "outline";
  captionPos: "bottom" | "top";
  /** Fotoğraf sahnelerinde yavaş yakınlaşma/kayma. */
  motion: boolean;
  /** Sahne geçişi: fade = kısa kararma, cut = doğrudan. */
  transition: "fade" | "cut";
  /** Anlatım hızı çarpanı (0,85–1,25). */
  speechRate: number;
}

export type VideoVisual =
  | { kind: "product"; image: number }
  | { kind: "stock"; query: string }
  | { kind: "ai_image"; prompt: string }
  | { kind: "ai_clip"; image: number; prompt: string };

export interface VideoScene { id: string; heading: string; narration: string; visual: VideoVisual }
export interface ProductVideoScript { title: string; scenes: VideoScene[] }
export interface ProductVideoProgress { stage?: string; done?: number; total?: number; message?: string; startedAt?: number }
export interface ProductVideoOutput { url: string; poster: string | null; durationSec: number; sizeBytes: number; mime: string; aiClips: number }

export const productVideoJobs = pgTable("product_video_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  status: text("status").$type<ProductVideoStatus>().notNull().default("script"),
  options: jsonb("options").$type<ProductVideoOptions>().notNull(),
  script: jsonb("script").$type<ProductVideoScript>().notNull(),
  progress: jsonb("progress").$type<ProductVideoProgress>().notNull().default({}),
  notes: jsonb("notes").$type<string[]>().notNull().default([]),
  /** Ücretli varlık önbelleği: istem/görsel özeti → /uploads/videos/assets/… (yeniden render ücretsiz). */
  cache: jsonb("cache").$type<Record<string, string>>().notNull().default({}),
  costUsd: numeric("cost_usd", { precision: 12, scale: 4 }).notNull().default("0"),
  output: jsonb("output").$type<ProductVideoOutput | null>(),
  error: text("error"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byMsc: index("product_video_jobs_msc_idx").on(t.tenantId, t.mscId, t.createdAt),
}));
