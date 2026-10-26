"use client";
// İçerik içe aktarma: JSON dosyasındaki yeni ad/meta/açıklamaları mevcut kartla yan yana önizle; onaylananları sırayla uygula
// (alanlar kilitlenir, yalnız içerik siteye gönderilir, SEF URL değişmez).
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ChevronDown, ExternalLink, FileJson, Loader2, Lock, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { Thumb } from "../competition/Thumb";
import { previewContentImport, applyContentItem, type ContentPreviewRow } from "./actions";

const CONF: Record<string, { label: string; cls: string }> = {
  high: { label: "Yüksek", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  medium: { label: "Orta", cls: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  low: { label: "Düşük", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
};
type RowState = { status: "idle" | "running" | "done" | "error"; msg?: string };

export function ContentImport() {
  const [text, setText] = React.useState("");
  const [rows, setRows] = React.useState<ContentPreviewRow[] | null>(null);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [open, setOpen] = React.useState<string | null>(null);
  const [push, setPush] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [state, setState] = React.useState<Record<string, RowState>>({});

  const preview = async (src: string) => {
    if (!src.trim()) { toast.error("Önce dosya seçin ya da JSON yapıştırın."); return; }
    setBusy(true);
    const r = await previewContentImport(src).catch((e) => ({ ok: false, rows: [], errors: [(e as Error).message] }));
    setBusy(false);
    setRows(r.rows); setErrors(r.errors); setState({});
    // Varsayılan: kartı bulunan ve güveni yüksek/orta olanlar.
    setSel(new Set(r.rows.filter((x) => x.current && x.item.confidence !== "low").map((x) => x.item.mscId)));
  };
  const onFile = async (f: File | undefined) => { if (!f) return; const t = await f.text(); setText(t); preview(t); };

  const apply = async () => {
    const todo = (rows ?? []).filter((r) => r.current && sel.has(r.item.mscId) && state[r.item.mscId]?.status !== "done");
    if (!todo.length) return;
    if (!(await confirmDialog({ title: `${todo.length} ürünün içeriği güncellensin mi?`, text: `Ad, meta ve açıklamalar karta yazılır ve bu alanlar kilitlenir (feed/AI ezmez).${push ? " İçerik yayındaki sitelere de gönderilir." : ""} SEF URL değişmez.`, confirmText: "Uygula" }))) return;
    setBusy(true);
    let ok = 0, fail = 0;
    for (const r of todo) {
      setState((s) => ({ ...s, [r.item.mscId]: { status: "running" } }));
      const res = await applyContentItem(r.item, push).catch((e) => ({ ok: false, error: (e as Error).message }));
      if (res.ok) ok++; else fail++;
      setState((s) => ({ ...s, [r.item.mscId]: { status: res.ok ? "done" : "error", msg: res.ok ? (push ? `${("synced" in res ? res.synced : 0) ?? 0} sitede güncellendi` : "Karta yazıldı") : res.error } }));
    }
    setBusy(false);
    if (fail) toast.warning(`${ok} ürün güncellendi, ${fail} üründe hata — satırlardaki mesaja bakın.`); else toast.success(`${ok} ürün güncellendi.`);
  };

  const list = rows ?? [];
  const found = list.filter((r) => r.current);
  const count = (c: string) => found.filter((r) => (r.item.confidence ?? "") === c).length;
  const done = Object.values(state).filter((s) => s.status === "done").length;
  const running = Object.values(state).some((s) => s.status === "running");
  const allOn = found.length > 0 && found.every((r) => sel.has(r.item.mscId));

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Hazırlanan içerik dosyasını (ör. içerik pilotu çıktısı <code>output.json</code>) yükleyin. Her ürünün mevcut adı ile yenisi yan yana görünür;
        onayladıklarınız karta yazılır, ad/açıklama/meta alanları <strong>kilitlenir</strong> (feed ve AI ezmez) ve yayındaki sitelere gönderilir. <strong>SEF URL değişmez</strong> — Google&apos;daki adresler korunur.
      </p>

      {!rows && (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center hover:bg-muted/30">
            <Upload className="size-6 text-muted-foreground" />
            <span className="text-sm font-medium">JSON dosyası seç</span>
            <span className="text-xs text-muted-foreground">[{"{"} mscId, name, metaTitle, metaDescription, metaKeywords, shortDescription, longDescription, compatiblePrinters, sources, confidence, notes {"}"}]</span>
            <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">ya da JSON yapıştır</summary>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className="mt-2 w-full rounded-md border bg-transparent p-2 font-mono text-xs" placeholder="[ { &quot;mscId&quot;: &quot;…&quot;, &quot;name&quot;: &quot;…&quot; } ]" />
            <Button size="sm" className="mt-2" disabled={busy} onClick={() => preview(text)}>{busy ? <Loader2 className="size-4 animate-spin" /> : <FileJson className="size-4" />} Önizle</Button>
          </details>
        </div>
      )}

      {errors.length > 0 && (
        <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
          {errors.slice(0, 8).map((e, i) => <div key={i} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{e}</div>)}
          {errors.length > 8 && <div className="text-xs">+{errors.length - 8} uyarı daha</div>}
        </div>
      )}

      {rows && (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm">
            <span><b className="tabular-nums">{found.length}</b> ürün</span>
            {(["high", "medium", "low"] as const).map((c) => <span key={c} className={cn("rounded px-1.5 py-0.5 text-xs font-medium", CONF[c].cls)}>{CONF[c].label}: {count(c)}</span>)}
            {done > 0 && <span className="text-[var(--sev-success)]">· {done} uygulandı</span>}
            <div className="ml-auto flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs"><Switch checked={push} onCheckedChange={setPush} /> Sitelere de gönder</label>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setRows(null); setErrors([]); setText(""); }}>Başka dosya</Button>
              <Button size="sm" disabled={busy || !sel.size} onClick={apply}>{running ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Seçilenleri uygula ({[...sel].filter((id) => state[id]?.status !== "done").length})</Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-8 px-2 py-2"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(found.map((r) => r.item.mscId)))} aria-label="Tümünü seç" /></th>
                  <th className="px-2 py-2">Ürün adı (mevcut → yeni)</th><th className="w-24 px-2 py-2">Güven</th>
                  <th className="w-64 px-2 py-2">Uyumlu yazıcılar</th><th className="w-40 px-2 py-2">Durum</th><th className="w-10 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.map((r) => {
                  const id = r.item.mscId, on = sel.has(id), st = state[id], c = r.item.confidence ? CONF[r.item.confidence] : null;
                  return (
                    <React.Fragment key={id}>
                      <tr className={cn(on && "bg-primary/5", !r.current && "opacity-50")}>
                        <td className="px-2 py-2 align-top"><input type="checkbox" disabled={!r.current} checked={on} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })} aria-label="Seç" /></td>
                        <td className="px-2 py-2">
                          <div className="flex items-start gap-2">
                            <Thumb src={r.current?.image ?? null} title={r.item.name} className="size-10" />
                            <div className="min-w-0">
                              <div className="text-xs text-muted-foreground line-through decoration-muted-foreground/50">{r.current?.name ?? "Kart bulunamadı"}</div>
                              <div className="font-medium leading-snug">{r.item.name}</div>
                              <div className="text-[11px] text-muted-foreground">{r.item.name.length} karakter{r.current && <> · <Link href={`/msc/${id}?from=sold`} className="text-[var(--link)] hover:underline" target="_blank">kartı aç</Link></>}{r.current?.lockedFields.includes("name") && <> · <Lock className="inline size-3" /> ad zaten kilitli</>}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2 align-top">{c ? <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", c.cls)}>{c.label}</span> : <span className="text-xs text-muted-foreground">—</span>}</td>
                        <td className="px-2 py-2 align-top text-xs">
                          <div className="flex flex-wrap gap-1">{r.item.compatiblePrinters.slice(0, 4).map((p) => <span key={p} className="rounded bg-muted px-1.5 py-0.5">{p}</span>)}{r.item.compatiblePrinters.length > 4 && <span className="text-muted-foreground">+{r.item.compatiblePrinters.length - 4}</span>}</div>
                          {r.item.sources.length > 0 && <div className="mt-1 text-[11px] text-muted-foreground">{r.item.sources.length} kaynak</div>}
                        </td>
                        <td className="px-2 py-2 align-top text-xs">
                          {!st ? <span className="text-muted-foreground">{r.current ? "Bekliyor" : "Atlanır"}</span>
                            : st.status === "running" ? <span className="inline-flex items-center gap-1"><Loader2 className="size-3.5 animate-spin" /> Uygulanıyor</span>
                            : st.status === "done" ? <span className="inline-flex items-center gap-1 text-[var(--sev-success)]"><CheckCircle2 className="size-3.5" /> {st.msg}</span>
                            : <span className="inline-flex items-start gap-1 text-destructive"><XCircle className="mt-px size-3.5 shrink-0" /> {st.msg}</span>}
                        </td>
                        <td className="px-2 py-2 align-top"><Button size="icon" variant="ghost" className="size-8" onClick={() => setOpen((o) => (o === id ? null : id))} aria-label="Ayrıntı"><ChevronDown className={cn("size-4 transition-transform", open === id && "rotate-180")} /></Button></td>
                      </tr>
                      {open === id && (
                        <tr className="bg-muted/20"><td />
                          <td colSpan={5} className="px-2 pb-4 pt-1">
                            <div className="grid gap-3 lg:grid-cols-2">
                              <div className="space-y-2 text-xs">
                                <Meta label="Meta başlık" now={r.current?.metaTitle} next={r.item.metaTitle} max={60} />
                                <Meta label="Meta açıklama" now={r.current?.metaDescription} next={r.item.metaDescription} max={155} />
                                {r.item.metaKeywords.length > 0 && <div><span className="font-medium">Anahtar kelimeler:</span> {r.item.metaKeywords.join(", ")}</div>}
                                <div className="text-muted-foreground">SEF URL (değişmez): <code>{r.current?.sefUrl ?? "—"}</code></div>
                                {r.item.notes && <div className="rounded bg-amber-500/10 p-2 text-amber-800 dark:text-amber-300"><b>Not:</b> {r.item.notes}</div>}
                                {r.item.sources.length > 0 && <div className="space-y-0.5"><div className="font-medium">Kaynaklar</div>{r.item.sources.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 truncate text-[var(--link)] hover:underline"><ExternalLink className="size-3 shrink-0" />{u}</a>)}</div>}
                                {r.shortHtml && <div><div className="mb-1 font-medium">Kısa açıklama</div><div className="prose prose-sm max-w-none rounded border bg-background p-2 dark:prose-invert" dangerouslySetInnerHTML={{ __html: r.shortHtml }} /></div>}
                              </div>
                              <div className="text-xs">
                                <div className="mb-1 font-medium">Uzun açıklama {r.current && <span className="font-normal text-muted-foreground">(mevcut {r.current.longLen} karakter → yeni {r.item.longDescription?.length ?? 0})</span>}</div>
                                <div className="prose prose-sm max-h-96 max-w-none overflow-y-auto rounded border bg-background p-3 dark:prose-invert" dangerouslySetInnerHTML={{ __html: r.longHtml || "<p>—</p>" }} />
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Meta({ label, now, next, max }: { label: string; now: string | null | undefined; next: string | null; max: number }) {
  return (
    <div>
      <div className="font-medium">{label} {next && <span className={cn("font-normal", next.length > max ? "text-amber-600" : "text-muted-foreground")}>({next.length}/{max})</span>}</div>
      {now && <div className="text-muted-foreground line-through decoration-muted-foreground/50">{now}</div>}
      <div>{next ?? <span className="text-muted-foreground">değişmez</span>}</div>
    </div>
  );
}
