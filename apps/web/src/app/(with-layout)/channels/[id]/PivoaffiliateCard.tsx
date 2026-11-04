"use client";
// Site > Tasarım > PivoAffiliate: temanın ayar şemasından (sitedeki tema sürümünün KENDİ şeması) çizilen düzenleyici.
// Bölümler solda dikey menü (mobilde seçim kutusu); alan türleri text | textarea | color | number | toggle | select |
// order (ana sayfa bölüm sırası + görünürlük) | code (ham HTML/CSS/JS; AdSense, özel kod) | stamp (gizli, çizilmez).
// Bölüm türleri (kind): texts = aramalı metin listesi, cache = "Önbelleği temizle" (anında gönderilir), backup = ayarları
// JSON olarak indir / dosyadan yükle (başka siteye taşıma). Yalnız değişen alanlar gönderilir; doğrulama temada
// (geçersiz değer → hiçbir şey yazılmaz). Eski temalarda yeni anahtarlar yoktur → form yalnız gelen şemayı çizer.
import React from "react";
import { toast } from "sonner";
import { Loader2, Save, ArrowUp, ArrowDown, RefreshCw, Eraser, Download, Upload, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { getPivoaffiliateState, savePivoaffiliateSettings, type PaField, type PaSection, type PaState } from "./pivoaffiliateActions";

/** Boş metin ile tanımsız aynı sayılır (sayı alanını temizlemek, değeri olmayan alanı "değişti" yapmaz). */
const norm = (v: unknown) => (v === undefined || v === "" ? null : v);
const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
const fieldId = (path: string) => `pa-${path.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
const TEXTS_LIMIT = 60;
const EXPORT_TYPE = "pivoaffiliate-settings";

/** Sıra alanı: işaretli = görünür; oklarla sıra. Değer "a,b,c". */
function OrderField({ field, value, onChange }: { field: PaField; value: string; onChange: (v: string) => void }) {
  const opts = (field.options && !Array.isArray(field.options) ? field.options : {}) as Record<string, string>;
  const on = value.split(",").map((s) => s.trim()).filter((k) => k in opts);
  const keys = [...on, ...Object.keys(opts).filter((k) => !on.includes(k))];
  const emit = (list: string[], visible: string[]) => onChange(list.filter((k) => visible.includes(k)).join(","));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= keys.length) return;
    const next = [...keys];
    [next[i], next[j]] = [next[j], next[i]];
    emit(next, on);
  };
  return (
    <ol className="space-y-1.5">
      {keys.map((k, i) => (
        <li key={k} className={cn("flex items-center gap-2 rounded-md border px-3 py-2 text-sm", !on.includes(k) && "opacity-60")}>
          <Switch checked={on.includes(k)} onCheckedChange={(c) => emit(keys, c ? [...on, k] : on.filter((x) => x !== k))} aria-label={opts[k]} />
          <span className="flex-1">{opts[k]}</span>
          <Button type="button" size="icon" variant="ghost" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Yukarı"><ArrowUp className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" className="size-7" disabled={i === keys.length - 1} onClick={() => move(i, 1)} aria-label="Aşağı"><ArrowDown className="size-4" /></Button>
        </li>
      ))}
    </ol>
  );
}

function FieldInput({ field, value, onChange }: { field: PaField; value: unknown; onChange: (v: unknown) => void }) {
  const id = fieldId(field.path);
  switch (field.type) {
    case "toggle":
      return <Switch id={id} checked={!!value} onCheckedChange={(c) => onChange(c)} />;
    case "color":
      return (
        <div className="flex items-center gap-2">
          <input id={id} type="color" className="h-9 w-12 cursor-pointer rounded border" value={String(value || "#000000")} onChange={(e) => onChange(e.target.value)} />
          <Input className="w-28 font-mono" placeholder={field.placeholder} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    case "number":
      // Boş = varsayılana dön (tema ≥1.4.0 "" kabul eder); değeri olmayan alanı temizlemek "değişti" sayılmaz (norm).
      return (
        <Input id={id} type="number" className="w-28" min={field.min} max={field.max} placeholder={field.placeholder}
          value={value === undefined || value === null ? "" : String(value)}
          onChange={(e) => { const n = Number(e.target.value); onChange(e.target.value === "" || !Number.isFinite(n) ? "" : n); }} />
      );
    case "select": {
      const opts = Array.isArray(field.options) ? field.options : [];
      return (
        <select id={id} className="h-9 rounded-md border bg-background px-2 text-sm" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    }
    case "order":
      return <OrderField field={field} value={String(value ?? "")} onChange={onChange} />;
    case "textarea":
      return <textarea id={id} rows={3} maxLength={field.max_len} placeholder={field.placeholder} className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
    case "code":
      // Ham kod: olduğu gibi gönderilir (kırpma yok), satır kaydırma kapalı.
      return (
        <textarea id={id} rows={8} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" maxLength={field.max_len} placeholder={field.placeholder}
          className="w-full overflow-x-auto whitespace-pre rounded-md border bg-background px-3 py-2 font-mono text-xs leading-relaxed"
          value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      );
    default:
      return <Input id={id} maxLength={field.max_len} placeholder={field.placeholder} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
}

function DirtyDot({ show }: { show: boolean }) {
  return show ? <span className="ml-1 text-amber-600" title="Değişti">•</span> : null;
}

function FieldRow({ field, value, dirty, onChange }: { field: PaField; value: unknown; dirty: boolean; onChange: (v: unknown) => void }) {
  const help = field.help ? <p className="text-xs text-muted-foreground">{field.help}</p> : null;
  const label = (
    <Label htmlFor={fieldId(field.path)} className="text-sm font-medium">
      {field.label}
      {field.type === "code" && field.lang && <span className="ml-2 rounded border px-1.5 py-0.5 font-mono text-[10px] font-normal uppercase text-muted-foreground">{field.lang}</span>}
      <DirtyDot show={dirty} />
    </Label>
  );
  if (field.type === "toggle") {
    return (
      <div className="flex items-center justify-between gap-4">
        <div className="grid gap-1">{label}{help}</div>
        <FieldInput field={field} value={value} onChange={onChange} />
      </div>
    );
  }
  return (
    <div className="grid gap-1.5">
      {label}
      <FieldInput field={field} value={value} onChange={onChange} />
      {help}
    </div>
  );
}

/** Metinler: ~170 anahtar → arama + ilk 60 eşleşme. Boş = temanın varsayılanı (kaydedince geçersiz kılma silinir). */
function TextsSection({ fields, values, isDirty, setValue }: {
  fields: PaField[]; values: Record<string, unknown>; isDirty: (path: string) => boolean; setValue: (path: string, v: unknown) => void;
}) {
  const [q, setQ] = React.useState("");
  const needle = q.trim().toLocaleLowerCase("tr");
  const matches = React.useMemo(() => {
    if (!needle) return fields;
    return fields.filter((f) =>
      f.label.toLocaleLowerCase("tr").includes(needle) ||
      (f.placeholder ?? "").toLocaleLowerCase("tr").includes(needle) ||
      String(values[f.path] ?? "").toLocaleLowerCase("tr").includes(needle));
  }, [fields, needle, values]);
  const shown = matches.slice(0, TEXTS_LIMIT);
  const custom = fields.filter((f) => !same(values[f.path], undefined)).length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-8" placeholder="Anahtar ya da metin ara…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="text-xs text-muted-foreground">{fields.length} metin · {custom} özelleştirilmiş</span>
      </div>
      <p className="text-xs text-muted-foreground">Boş bırakılan metin temanın varsayılanını kullanır (gri yazı).</p>
      {shown.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">Eşleşen metin yok.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {shown.map((f) => (
            <li key={f.path} className="grid gap-1.5 px-3 py-2 sm:grid-cols-[minmax(0,14rem)_1fr] sm:items-center sm:gap-3">
              <Label htmlFor={fieldId(f.path)} className="truncate font-mono text-xs font-normal text-muted-foreground" title={f.label}>
                {f.label}<DirtyDot show={isDirty(f.path)} />
              </Label>
              <Input id={fieldId(f.path)} className="h-8 text-sm" maxLength={f.max_len} placeholder={f.placeholder} title={f.placeholder}
                value={String(values[f.path] ?? "")} onChange={(e) => setValue(f.path, e.target.value)} />
            </li>
          ))}
        </ul>
      )}
      {matches.length > TEXTS_LIMIT && (
        <p className="text-xs text-muted-foreground">{matches.length} eşleşmenin ilk {TEXTS_LIMIT} tanesi gösteriliyor — aramayı daraltın.</p>
      )}
    </div>
  );
}

interface PendingImport { values: Record<string, unknown>; skipped: number; version: string | null; fileName: string }

/** Yedekle / Taşı: ayarları JSON olarak indir, dosyadan yükle (tek istekte siteye yazar). */
function BackupSection({ channelId, state, dirty, onApplied }: { channelId: string; state: PaState; dirty: boolean; onApplied: () => void }) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [pending, setPending] = React.useState<PendingImport | null>(null);
  const [applying, setApplying] = React.useState(false);

  const allowed = React.useMemo(() => {
    const set = new Set<string>();
    for (const s of state.sections) for (const f of s.fields) if (f.type !== "stamp") set.add(f.path);
    for (const k of state.textKeys) set.add(`texts.${k}`);
    return set;
  }, [state]);
  const stampPaths = React.useMemo(() => new Set(state.sections.flatMap((s) => s.fields.filter((f) => f.type === "stamp").map((f) => f.path))), [state]);

  const exportFile = () => {
    const out: Record<string, unknown> = {};
    for (const s of state.sections) for (const f of s.fields) {
      if (f.type === "stamp") continue;
      const v = state.values[f.path];
      if (f.path.startsWith("texts.")) { if (v !== undefined && v !== null && v !== "") out[f.path] = v; continue; }
      if (v !== undefined) out[f.path] = v;
    }
    for (const [p, v] of Object.entries(state.values)) {
      if (p.startsWith("texts.") && !(p in out) && v !== undefined && v !== null && v !== "") out[p] = v;
    }
    const d = new Date();
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const blob = new Blob([JSON.stringify({ type: EXPORT_TYPE, version: state.version, exported_at: d.toISOString(), values: out }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pivoaffiliate-ayarlar-${ymd}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(`${Object.keys(out).length} alan indirildi.`);
    if (dirty) toast.info("Kaydedilmemiş değişiklikler dosyaya dahil edilmedi (sitedeki ayarlar indirildi).");
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    let data: unknown;
    try { data = JSON.parse(await file.text()); } catch { toast.error("Dosya okunamadı (geçerli JSON değil)."); return; }
    const d = data as { type?: unknown; version?: unknown; values?: unknown };
    if (!d || typeof d !== "object" || d.type !== EXPORT_TYPE || !d.values || typeof d.values !== "object" || Array.isArray(d.values)) {
      toast.error("Bu bir PivoAffiliate ayar dosyası değil.");
      return;
    }
    const values: Record<string, unknown> = {};
    let skipped = 0;
    for (const [p, v] of Object.entries(d.values as Record<string, unknown>)) {
      if (stampPaths.has(p) || !allowed.has(p) || v === undefined) { skipped++; continue; }
      values[p] = v;
    }
    if (!Object.keys(values).length) { toast.error(`Dosyada bu temanın tanıdığı alan yok (${skipped} alan atlandı).`); return; }
    setPending({ values, skipped, version: typeof d.version === "string" ? d.version : null, fileName: file.name });
  };

  const apply = async () => {
    if (!pending) return;
    setApplying(true);
    const r = await savePivoaffiliateSettings(channelId, pending.values);
    setApplying(false);
    if (!r.ok) { toast.error(r.error ?? "Yüklenemedi."); return; }
    toast.success(`Ayarlar yüklendi (${r.saved?.length ?? Object.keys(pending.values).length} alan).`);
    setPending(null);
    onApplied();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={exportFile}><Download className="size-4" /> Ayarları indir</Button>
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}><Upload className="size-4" /> Dosyadan yükle</Button>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void onFile(e)} />
      </div>
      {pending && (
        <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
          <p>
            <span className="font-medium">{pending.fileName}</span>
            {pending.version && <span className="text-muted-foreground"> · tema v{pending.version}</span>}
          </p>
          <p>
            {Object.keys(pending.values).length} alan yüklenecek{pending.skipped > 0 ? `, ${pending.skipped} bilinmeyen alan atlandı` : ""}.
            {" "}Dosyadaki değerler sitedeki ayarların üzerine yazılır.
          </p>
          {dirty && <p className="text-xs text-amber-700 dark:text-amber-400">Kaydedilmemiş değişiklikleriniz yükleme sonrası kaybolur.</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => void apply()} disabled={applying}>
              {applying ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Uygula ve siteye kaydet
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPending(null)} disabled={applying}>Vazgeç</Button>
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Başka bir PivoAffiliate sitesine taşımak için o sitenin Tasarım sekmesinde dosyayı yükleyin.</p>
    </div>
  );
}

export function PivoaffiliateCard({ channelId }: { channelId: string }) {
  const [state, setState] = React.useState<PaState | null>(null);
  const [values, setValues] = React.useState<Record<string, unknown>>({});
  const [tab, setTab] = React.useState<string>("");
  const [saving, setSaving] = React.useState(false);
  const [flushing, setFlushing] = React.useState(false);

  const load = React.useCallback(async () => {
    setState(null);
    const s = await getPivoaffiliateState(channelId);
    setState(s);
    setValues(s.values);
    setTab((t) => (t && s.sections.some((x) => x.key === t) ? t : s.sections[0]?.key || ""));
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  const setValue = React.useCallback((path: string, v: unknown) => setValues((p) => ({ ...p, [path]: v })), []);

  if (!state) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;
  if (!state.ok || !state.manageable) {
    return (
      <Card><CardContent className="py-4 text-sm text-muted-foreground">
        {state.error ?? state.reason ?? "PivoAffiliate bu sitede yönetilemiyor (tema etkin değil)."}
      </CardContent></Card>
    );
  }
  const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => !same(v, state.values[k])));
  const changedCount = Object.keys(changed).length;
  const dirty = changedCount > 0;
  const isDirty = (path: string) => path in changed;
  const sectionDirty = (s: PaSection) => s.fields.some((f) => f.path in changed);
  const section = state.sections.find((s) => s.key === tab) ?? state.sections[0];
  const visibleFields = (section?.fields ?? []).filter((f) => f.type !== "stamp");

  const save = async () => {
    setSaving(true);
    const r = await savePivoaffiliateSettings(channelId, changed);
    setSaving(false);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    toast.success(`Kaydedildi (${r.saved?.length ?? 0} alan).`);
    setState({ ...state, values: { ...state.values, ...changed } });
  };

  /** Önbellek bölümü: damga alanına şimdiki zamanı yaz → tema önbelleği boşaltır. Genel kayıttan bağımsız. */
  const flushCache = async (sec: PaSection) => {
    const path = sec.fields.find((f) => f.type === "stamp")?.path ?? "cache.flush";
    setFlushing(true);
    const r = await savePivoaffiliateSettings(channelId, { [path]: Math.floor(Date.now() / 1000) });
    setFlushing(false);
    if (!r.ok) { toast.error(r.error ?? "Önbellek temizlenemedi."); return; }
    toast.success("Önbellek temizlendi");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted-foreground">PivoAffiliate {state.version ? `v${state.version}` : ""} · ayarlar sitede saklanır; tema kendi şemasıyla doğrular.</p>
        <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="size-4" /> Yenile</Button>
      </div>

      {/* Mobil: bölüm seçimi */}
      <select aria-label="Bölüm" className="h-9 w-full rounded-md border bg-background px-2 text-sm lg:hidden" value={section?.key ?? ""} onChange={(e) => setTab(e.target.value)}>
        {state.sections.map((s) => <option key={s.key} value={s.key}>{s.title}{sectionDirty(s) ? " •" : ""}</option>)}
      </select>

      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav className="hidden self-start lg:sticky lg:top-4 lg:block" aria-label="Bölümler">
          <ul className="space-y-0.5">
            {state.sections.map((s) => (
              <li key={s.key}>
                <button type="button" aria-current={s.key === section?.key ? "page" : undefined} onClick={() => setTab(s.key)}
                  className={cn("flex w-full items-center rounded-md px-3 py-1.5 text-left text-sm",
                    s.key === section?.key ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted")}>
                  <span className="flex-1 truncate">{s.title}</span>
                  {sectionDirty(s) && <span className={cn("ml-2", s.key === section?.key ? "text-primary-foreground" : "text-amber-600")}>•</span>}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {section && (
          <Card className="min-w-0"><CardContent className="space-y-4 py-4">
            <div className="space-y-1 border-b pb-3">
              <h3 className="text-base font-semibold">{section.title}</h3>
              {section.description && <p className="text-sm text-muted-foreground">{section.description}</p>}
            </div>

            {section.kind === "texts" ? (
              <TextsSection fields={visibleFields} values={values} isDirty={isDirty} setValue={setValue} />
            ) : (
              <>
                {visibleFields.map((f) => (
                  <FieldRow key={f.path} field={f} value={values[f.path]} dirty={isDirty(f.path)} onChange={(v) => setValue(f.path, v)} />
                ))}
                {section.kind === "cache" && (
                  <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                    <Button type="button" variant="outline" onClick={() => void flushCache(section)} disabled={flushing}>
                      {flushing ? <Loader2 className="size-4 animate-spin" /> : <Eraser className="size-4" />} Önbelleği temizle
                    </Button>
                    <span className="text-xs text-muted-foreground">Hemen uygulanır; kaydetmeye gerek yok.</span>
                  </div>
                )}
                {section.kind === "backup" && (
                  <div className={cn(visibleFields.length > 0 && "border-t pt-4")}>
                    <BackupSection channelId={channelId} state={state} dirty={dirty} onApplied={() => void load()} />
                  </div>
                )}
                {!visibleFields.length && section.kind !== "backup" && section.kind !== "cache" && (
                  <p className="text-sm text-muted-foreground">Bu bölümde ayar yok.</p>
                )}
              </>
            )}
          </CardContent></Card>
        )}
      </div>

      <div className="sticky bottom-0 z-10 flex items-center justify-end gap-3 border-t bg-background/95 py-3 backdrop-blur">
        {dirty && <span className="mr-auto text-xs text-amber-700 dark:text-amber-400">{changedCount} alan değişti</span>}
        <Button onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Siteye kaydet</Button>
      </div>
    </div>
  );
}
