import type { AnalysisResult } from "@velocity/db";

const SECTIONS: { key: keyof AnalysisResult; label: string }[] = [
  { key: "keywords", label: "Anahtar Kelimeler" },
  { key: "trends", label: "Trend Tahmini" },
  { key: "marketing", label: "Pazarlama Stratejisi" },
  { key: "contentHierarchy", label: "İçerik Hiyerarşisi" },
  { key: "seo", label: "SEO Optimizasyonu" },
  { key: "geo", label: "GEO Optimizasyonu" },
  { key: "humanizer", label: "Humanizer Kalıpları" },
  { key: "stockMonths", label: "Stok Yığma Ayları" },
  { key: "marketingMonths", label: "Dijital Pazarlama Ayları" },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/** Analizden düz metin üretir (mail gövdesi için). */
export function analysisToText(r: AnalysisResult, title: string): string {
  const lines = [`ÜRÜN ANALİZİ — ${title}`, ""];
  if (r.summary) lines.push("ÖZET", r.summary, "");
  for (const s of SECTIONS) { const items = arr(r[s.key]); if (items.length) { lines.push(s.label.toUpperCase(), ...items.map((x) => `- ${x}`), ""); } }
  if (r.salesForecast?.length) { lines.push("SATIŞ TAHMİNİ", ...r.salesForecast.map((f) => `- ${f.period}: ${f.note}`), ""); }
  if (r.sector) lines.push("SEKTÖR ANALİZİ", r.sector, "");
  return lines.join("\n");
}

/** Analizden HTML üretir (Word/.doc ve yazdır için). */
export function analysisToHtml(r: AnalysisResult, title: string): string {
  const parts = [`<h1>Ürün Analizi — ${esc(title)}</h1>`];
  if (r.summary) parts.push(`<h2>Özet</h2><p>${esc(r.summary)}</p>`);
  for (const s of SECTIONS) { const items = arr(r[s.key]); if (items.length) parts.push(`<h2>${esc(s.label)}</h2><ul>${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`); }
  if (r.salesForecast?.length) parts.push(`<h2>Satış Tahmini</h2><ul>${r.salesForecast.map((f) => `<li><b>${esc(f.period)}:</b> ${esc(f.note)}</li>`).join("")}</ul>`);
  if (r.sector) parts.push(`<h2>Sektör Analizi</h2><p>${esc(r.sector).replace(/\n/g, "<br>")}</p>`);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>body{font-family:Segoe UI,Arial,sans-serif;color:#111;max-width:800px;margin:24px auto;padding:0 16px}h1{font-size:20px}h2{font-size:15px;margin-top:18px;border-bottom:1px solid #ddd;padding-bottom:4px}li{margin:2px 0}</style>
    </head><body>${parts.join("")}</body></html>`;
}

/** Analizden CSV üretir (Excel için; UTF-8 BOM + ; ayraç, TR Excel uyumlu). */
export function analysisToCsv(r: AnalysisResult): string {
  const rows: string[][] = [["Bölüm", "Madde"]];
  if (r.summary) rows.push(["Özet", r.summary]);
  for (const s of SECTIONS) for (const x of arr(r[s.key])) rows.push([s.label, x]);
  if (r.salesForecast?.length) for (const f of r.salesForecast) rows.push(["Satış Tahmini", `${f.period}: ${f.note}`]);
  if (r.sector) rows.push(["Sektör Analizi", r.sector]);
  const cell = (c: string) => `"${c.replace(/"/g, '""')}"`;
  return "﻿" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}

function download(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const slug = (s: string) => (s || "urun-analizi").toLocaleLowerCase("tr").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "urun-analizi";

export function exportAnalysis(kind: "pdf" | "word" | "excel" | "mail", r: AnalysisResult, title: string): void {
  const name = slug(title);
  if (kind === "excel") return download(`${name}.csv`, "text/csv;charset=utf-8", analysisToCsv(r));
  if (kind === "word") return download(`${name}.doc`, "application/msword", analysisToHtml(r, title));
  if (kind === "mail") { window.location.href = `mailto:?subject=${encodeURIComponent(`Ürün Analizi — ${title}`)}&body=${encodeURIComponent(analysisToText(r, title).slice(0, 1800))}`; return; }
  // pdf → yazdır penceresi (kullanıcı "PDF olarak kaydet" seçer)
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(analysisToHtml(r, title));
  w.document.close();
  w.onload = () => { w.focus(); w.print(); };
}
