// Ürün videosu kurgusu — WORKER-GÜVENLİ (relative import). Sahne parçaları ayrı kodlanır, sonra birleştirilip ses + altyazı
// ile son kez kodlanır. Sunucuyu yormamak için `nice` (aynı anda tek iş, bkz. queue.ts). Ölçüm (prod, 4 sanal çekirdek, AVX yok):
// sahne süresini zoompan filtresi belirler (tek çekirdek) → ara parçalar `ultrafast` + yüksek kalite (son kodlamada sıkışır),
// iki sahne aynı anda (run.ts); son kodlama `veryfast` (ultrafast/superfast dosyayı ~3× büyütür).
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const FFMPEG = process.env.FFMPEG_BIN || "ffmpeg";
const FFPROBE = process.env.FFPROBE_BIN || "ffprobe";
export const FPS = 30;
/** Dejavu Sans (Debian `fonts-dejavu-core`) — altyazı yazı tipi; ASS stilleri bu adı kullanır. */
const FONTS_DIR = process.env.VIDEO_FONTS_DIR || "/usr/share/fonts/truetype/dejavu";

export class ProcError extends Error {}

/** Komutu çalıştırır (düşük öncelikle). Hata mesajında stderr'in son kısmı. */
export function runProc(cmd: string, args: string[], o: { cwd?: string; timeoutMs?: number; input?: string; env?: NodeJS.ProcessEnv; nice?: boolean } = {}): Promise<{ stdout: string; stderr: string }> {
  const [bin, argv] = o.nice !== false && process.platform === "linux" ? ["nice", ["-n", "10", cmd, ...args]] : [cmd, args];
  return new Promise((resolve, reject) => {
    const p = spawn(bin, argv, { cwd: o.cwd, env: o.env ?? process.env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d: Buffer) => { out += d.toString(); if (out.length > 200_000) out = out.slice(-100_000); });
    p.stderr.on("data", (d: Buffer) => { err += d.toString(); if (err.length > 20_000) err = err.slice(-10_000); });
    const timer = o.timeoutMs ? setTimeout(() => { p.kill("SIGKILL"); }, o.timeoutMs) : null;
    p.on("error", (e) => { if (timer) clearTimeout(timer); reject(new ProcError(`${cmd} çalıştırılamadı: ${(e as Error).message}`)); });
    p.on("close", (code, signal) => {
      if (timer) clearTimeout(timer);
      if (code === 0) resolve({ stdout: out, stderr: err });
      else reject(new ProcError(`${path.basename(cmd)} ${signal ? `durduruldu (${signal})` : `hata kodu ${code}`}: ${err.trim().split("\n").slice(-4).join(" | ").slice(0, 600)}`));
    });
    if (o.input !== undefined) p.stdin.end(o.input); else p.stdin.end();
  });
}

export async function probeDuration(file: string): Promise<number> {
  const { stdout } = await runProc(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { nice: false, timeoutMs: 30_000 });
  const d = parseFloat(stdout.trim());
  if (!Number.isFinite(d) || d <= 0) throw new ProcError(`Süre okunamadı: ${path.basename(file)}`);
  return d;
}

export async function hasFfmpeg(): Promise<boolean> {
  try { await runProc(FFMPEG, ["-version"], { nice: false, timeoutMs: 10_000 }); return true; } catch { return false; }
}

/** Ara parça kodlaması: hızlı + kayıpsıza yakın (son kodlamada yeniden sıkıştırılır). */
const ENC = ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "15", "-pix_fmt", "yuv420p", "-r", String(FPS), "-threads", "2", "-an"];
const FINAL_THREADS = String(Math.max(1, Math.min(8, Number(process.env.VIDEO_THREADS) || 3)));
/** Sahne geçişi: kısa kararma ya da doğrudan kesme. */
export type Transition = "fade" | "cut";
const fades = (d: number, tr: Transition) => (tr === "cut" ? [] : [`fade=t=in:st=0:d=0.2,fade=t=out:st=${Math.max(0, d - 0.22).toFixed(3)}:d=0.2`]);

/** Kenarları beyaza yakın mı (tipik e-ticaret fotoğrafı)? Dört köşeden ölçülür. */
async function whiteEdges(img: sharp.Sharp): Promise<boolean> {
  const { data, info } = await img.clone().resize(64, 64, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number) => { const i = (y * info.width + x) * info.channels; return Math.min(data[i], data[i + 1], data[i + 2]); };
  const corners = [[1, 1], [62, 1], [1, 62], [62, 62], [32, 1], [32, 62], [1, 32], [62, 32]];
  return corners.every(([x, y]) => px(x, y) >= 236);
}

/** Ürün fotoğrafından sahne karesi (1,1× büyüklükte — hareket payı). Beyaz zeminli fotoğraf temiz beyaz zemine, diğerleri
 *  bulanık + hafif koyu zemine ortalanır (taşmadan). */
export async function composeStill(img: Buffer, w: number, h: number): Promise<Buffer> {
  const W = Math.round(w * 1.1 / 2) * 2, H = Math.round(h * 1.1 / 2) * 2;
  const base = sharp(img, { failOn: "none" }).rotate().flatten({ background: "#ffffff" });
  const white = await whiteEdges(base);
  const bg = white
    ? await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } }).png().toBuffer()
    : await base.clone().resize(W, H, { fit: "cover" }).blur(28).modulate({ brightness: 0.93 }).png().toBuffer();
  const fg = await base.clone().resize(Math.round(W * (white ? 0.86 : 0.82)), Math.round(H * (white ? 0.84 : 0.8)), { fit: "inside", withoutEnlargement: false }).png().toBuffer();
  return sharp(bg).composite([{ input: fg, gravity: "center" }]).png().toBuffer();
}

/** Durağan kareden sahne. Hareketli: yavaş yakınlaşma / uzaklaşma / kayma (sahne sırasına göre); kare önce 2× büyütülür
 *  (zoompan tam piksele yuvarlar; büyük kaynakta kayma titremesi görünmez — 3× lanczos fark etmiyor, ~%70 yavaş). Hareketsiz:
 *  kare olduğu gibi (çok hızlı). */
export async function stillSegment(stillPng: string, out: string, w: number, h: number, d: number, variant: number, o: { motion: boolean; transition: Transition }): Promise<void> {
  const n = Math.max(1, Math.round(d * FPS));
  if (!o.motion) {
    const vf = [`scale=${w}:${h}:force_original_aspect_ratio=increase`, `crop=${w}:${h}`, "setsar=1", ...fades(n / FPS, o.transition), "format=yuv420p"].join(",");
    await runProc(FFMPEG, ["-y", "-loop", "1", "-framerate", String(FPS), "-i", stillPng, "-vf", vf, "-frames:v", String(n), ...ENC, out], { timeoutMs: 5 * 60_000 });
    return;
  }
  const p = `(on/${n})`;
  const z = variant % 3 === 0 ? `1+0.07*${p}` : variant % 3 === 1 ? `1.07-0.07*${p}` : "1.06";
  const x = variant % 3 === 2 ? `(iw-iw/zoom)*${p}` : "iw/2-(iw/zoom/2)";
  const vf = [
    "scale=iw*2:ih*2:flags=bicubic",
    `zoompan=z='${z}':x='${x}':y='ih/2-(ih/zoom/2)':d=${n}:s=${w}x${h}:fps=${FPS}`,
    "setsar=1", ...fades(n / FPS, o.transition), "format=yuv420p",
  ].join(",");
  await runProc(FFMPEG, ["-y", "-i", stillPng, "-vf", vf, "-frames:v", String(n), ...ENC, out], { timeoutMs: 5 * 60_000 });
}

/** Video klipten sahne: kapla + kırp. Stok klip kısa kalırsa döngü; AI klipte son kare dondurulur (döngü tuhaf görünür). */
export async function clipSegment(clip: string, out: string, w: number, h: number, d: number, mode: "loop" | "hold", transition: Transition, start = 0): Promise<void> {
  const ss = start > 0 ? ["-ss", start.toFixed(2)] : [];
  const input = mode === "loop" ? [...ss, "-stream_loop", "-1", "-i", clip] : [...ss, "-i", clip];
  const vf = [
    `scale=${w}:${h}:force_original_aspect_ratio=increase`, `crop=${w}:${h}`, `fps=${FPS}`, "setsar=1",
    ...(mode === "hold" ? [`tpad=stop_mode=clone:stop_duration=${d.toFixed(3)}`] : []),
    ...fades(d, transition), "format=yuv420p",
  ].join(",");
  await runProc(FFMPEG, ["-y", ...input, "-t", d.toFixed(3), "-vf", vf, ...ENC, out], { timeoutMs: 5 * 60_000 });
}

/** Anlatım hızını değiştirir (perde korunur, atempo 0,5–2 arası). */
export async function retimeAudio(input: string, out: string, rate: number): Promise<void> {
  await runProc(FFMPEG, ["-y", "-i", input, "-filter:a", `atempo=${rate.toFixed(3)}`, "-c:a", "pcm_s16le", out], { timeoutMs: 2 * 60_000 });
}

/** Sahne seslerini zaman çizelgesine dizer: her sahne `lead` sn sessizlikle başlar, sahne süresine tamamlanır; ses düzeyi
 *  normalleştirilir (yayın standardı ~-16 LUFS). */
export async function narrationTrack(files: string[], scenes: { lead: number; duration: number }[], out: string): Promise<void> {
  const inputs = files.flatMap((f) => ["-i", f]);
  const parts = files.map((_, i) => `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,adelay=${Math.round(scenes[i].lead * 1000)}:all=1,apad=whole_dur=${scenes[i].duration.toFixed(3)},atrim=0:${scenes[i].duration.toFixed(3)}[a${i}]`);
  const fc = `${parts.join(";")};${files.map((_, i) => `[a${i}]`).join("")}concat=n=${files.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[out]`;
  await runProc(FFMPEG, ["-y", ...inputs, "-filter_complex", fc, "-map", "[out]", "-ac", "1", "-c:a", "pcm_s16le", out], { timeoutMs: 5 * 60_000 });
}

/** Parçaları birleştirir + ses + altyazı (ASS) + baştaki/sondaki karartma → MP4 (web için faststart). */
export async function finalize(workDir: string, segments: string[], narration: string, assFile: string | null, total: number, out: string): Promise<void> {
  const list = path.join(workDir, "parcalar.txt");
  await writeFile(list, segments.map((s) => `file '${s.replace(/'/g, "'\\''")}'`).join("\n") + "\n");
  // subtitles filtresi yol kaçışı karmaşık: ASS dosyası çalışma klasöründe, göreli adla verilir.
  const vf = [
    ...(assFile ? [`subtitles=${path.basename(assFile)}:fontsdir=${FONTS_DIR}`] : []),
    "fade=t=in:st=0:d=0.4", `fade=t=out:st=${Math.max(0, total - 0.6).toFixed(3)}:d=0.6`, "format=yuv420p",
  ].join(",");
  await runProc(FFMPEG, [
    "-y", "-f", "concat", "-safe", "0", "-i", list, "-i", narration,
    "-vf", vf, "-af", `afade=t=out:st=${Math.max(0, total - 0.6).toFixed(3)}:d=0.6`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-threads", FINAL_THREADS,
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-shortest", out,
  ], { cwd: workDir, timeoutMs: 20 * 60_000 });
}

/** Kapak karesi (JPEG). */
export async function posterFrame(video: string, at: number, out: string): Promise<void> {
  await runProc(FFMPEG, ["-y", "-ss", at.toFixed(2), "-i", video, "-frames:v", "1", "-q:v", "3", out], { timeoutMs: 60_000 });
}
