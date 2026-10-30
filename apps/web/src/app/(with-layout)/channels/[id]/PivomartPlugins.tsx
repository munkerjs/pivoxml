"use client";
// Site > Tasarım > Pivomart > Eklentiler: sitedeki WordPress eklentilerini listeler; her biri için "Dokunma / Pasifle / Sil /
// Etkinleştir" seçilir, seçimler sırayla uygulanır. activate=true → Pivomart'a geçiş: önce seçimler, sonra tema etkinleşir
// (ardından iç sayfa taşıma sihirbazı açılır). Sayfa kurucu eklentileri (Elementor, WoodMart Core…) site tarafında KİLİTLİ:
// Pivomart etkin ve iç sayfalar taşınmadan kapatılamaz/silinemez (yoksa site bozulur). WooCommerce + Velocity korumalı.
import React from "react";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Lock, Power, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { listSitePlugins, manageSitePlugin, type SitePlugin } from "./pivomartActions";

type Choice = "keep" | "deactivate" | "delete" | "activate";
const ROLE: Record<string, string> = { builder: "Sayfa kurucu", duplicate: "Pivomart'ta var", measure: "Ölçüm" };
const sel = "h-8 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export function PivomartPluginsModal({ channelId, activate, onClose, onActivate }: {
  channelId: string;
  /** Pivomart'a geçiş akışı: seçimler uygulanınca tema etkinleştirilir. */
  activate?: boolean;
  onClose: () => void;
  /** activate akışında seçimler uygulandıktan sonra çağrılır (temayı etkinleştirir). */
  onActivate?: () => Promise<void> | void;
}) {
  const [list, setList] = React.useState<SitePlugin[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [choice, setChoice] = React.useState<Record<string, Choice>>({});
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState<{ name: string; error: string }[]>([]);

  const load = React.useCallback(async () => {
    setList(null); setError(null);
    const r = await listSitePlugins(channelId);
    if (!r.ok) setError(r.error ?? "Liste alınamadı.");
    setList(r.plugins);
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  const picked = (list ?? []).filter((p) => (choice[p.file] ?? "keep") !== "keep");
  const deletes = picked.filter((p) => choice[p.file] === "delete");

  const apply = async () => {
    const lines = picked.map((p) => `${p.name} → ${choice[p.file] === "delete" ? "SİL" : choice[p.file] === "deactivate" ? "pasifle" : "etkinleştir"}`).join(" · ");
    const themeWarn = "Pivomart etkinleşince sitenin görünümü HEMEN değişir. Elementor ile yapılmış iç sayfalar taşınana kadar bozuk görünür — ardından açılacak \"İç sayfaları taşı\" adımını hemen tamamlayın. Geri dönmek için WordPress > Görünüm > Temalar'dan eski temayı etkinleştirebilirsiniz.";
    if ((picked.length || activate) && !(await confirmDialog({
      title: activate ? "Pivomart etkinleştirilsin mi?" : `${picked.length} eklentide işlem yapılsın mı?`,
      text: [picked.length ? `${lines}.` : "", deletes.length ? "Silinen eklentinin dosyaları siteden kaldırılır; geri almak için yeniden kurmanız gerekir." : "", activate ? themeWarn : ""].filter(Boolean).join(" "),
      confirmText: activate ? "Uygula ve etkinleştir" : "Uygula", danger: deletes.length > 0,
    }))) return;
    setBusy(true); setFailed([]);
    const errs: { name: string; error: string }[] = [];
    try {
      for (const [i, p] of picked.entries()) {
        setProgress(`${i + 1}/${picked.length} · ${p.name}`);
        const r = await manageSitePlugin(channelId, p.file, choice[p.file] as Exclude<Choice, "keep">);
        if (!r.ok) errs.push({ name: p.name, error: r.error ?? "Başarısız" });
      }
      setFailed(errs);
      if (errs.length) {
        toast.error(`${errs.length} eklentide işlem yapılamadı${activate ? " — tema etkinleştirilmedi" : ""}.`);
        setChoice({}); await load(); return;
      }
      if (picked.length) toast.success(`${picked.length} eklentide işlem yapıldı.`);
      if (activate && onActivate) { setProgress("Pivomart etkinleştiriliyor…"); await onActivate(); onClose(); return; }
      setChoice({}); await load();
    } finally { setBusy(false); setProgress(null); }
  };

  return (
    <Modal open onClose={() => !busy && onClose()} title={activate ? "Pivomart'a geçiş — eklentiler" : "Sitedeki eklentiler"} className="max-w-4xl">
      <div className="space-y-3 text-sm">
        {activate
          ? <p className="text-muted-foreground">Pivomart&apos;a geçerken artık gerekmeyecek eklentileri pasifleyebilir ya da silebilirsiniz. Seçimler uygulanır, ardından tema etkinleşir ve iç sayfa taşıma sihirbazı açılır.
              Elementor / WoodMart Core gibi sayfa kurucular, sayfalar taşınmadan kapatılamaz — taşıma sonrası buradan (Pivomart kartı &gt; Eklentiler) kapatırsınız.</p>
          : <p className="text-muted-foreground">Seçtiğiniz işlemler sırayla uygulanır. Rozetler yalnız öneridir; karar sizin.</p>}
        {error && <p className="flex items-center gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300"><AlertTriangle className="size-4" /> {error}</p>}
        {!list && !error && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Eklentiler okunuyor…</div>}
        {!!failed.length && (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
            {failed.map((f) => <div key={f.name}><b>{f.name}:</b> {f.error}</div>)}
          </div>
        )}
        {list && !!list.length && (
          <div className="max-h-[55vh] overflow-auto rounded-md border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-muted/60 text-xs text-muted-foreground">
                <tr><th className="p-2">Eklenti</th><th className="p-2">Durum</th><th className="p-2">Öneri</th><th className="w-36 p-2">İşlem</th></tr>
              </thead>
              <tbody className="divide-y">
                {list.map((p) => (
                  <tr key={p.file} className="align-top">
                    <td className="p-2"><div className="font-medium">{p.name}</div><div className="text-xs text-muted-foreground">v{p.version}{p.author ? ` · ${p.author}` : ""}</div></td>
                    <td className="p-2">{p.active ? <Badge variant="success">aktif</Badge> : <Badge variant="outline">pasif</Badge>}</td>
                    <td className="p-2 text-xs text-muted-foreground">
                      {p.role && <Badge variant="secondary" className="mb-1">{ROLE[p.role]}</Badge>}
                      {p.hint && <div>{p.hint}</div>}
                      {p.locked && <div className="mt-1 flex items-start gap-1 text-amber-700 dark:text-amber-400"><Lock className="mt-0.5 size-3 shrink-0" /> {p.locked}</div>}
                    </td>
                    <td className="p-2">
                      <select className={sel} disabled={busy || (!!p.locked && p.active)} value={choice[p.file] ?? "keep"} aria-label={`${p.name} işlemi`}
                        onChange={(e) => setChoice((c) => ({ ...c, [p.file]: e.target.value as Choice }))}>
                        <option value="keep">Dokunma</option>
                        {p.active && !p.locked && <option value="deactivate">Pasifle</option>}
                        {!p.active && <option value="activate">Etkinleştir</option>}
                        {!p.locked && <option value="delete">Sil</option>}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          {progress && <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> {progress}</span>}
          {!activate && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void load()}><RefreshCw className="size-4" /> Yenile</Button>}
          <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>Vazgeç</Button>
          {activate
            ? <Button size="sm" disabled={busy || !list} onClick={apply}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Power className="size-4" />} {picked.length ? `${picked.length} işlemi uygula ve etkinleştir` : "Eklentilere dokunmadan etkinleştir"}</Button>
            : <Button size="sm" disabled={busy || !picked.length} onClick={apply}>{busy && <Loader2 className="size-4 animate-spin" />} {picked.length ? `${picked.length} işlemi uygula` : "İşlem seçin"}</Button>}
        </div>
      </div>
    </Modal>
  );
}
