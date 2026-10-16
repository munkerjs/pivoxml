"use client";
// AI Kullanımı filtreleri: dönem / özellik / kullanıcı / durum → URL (?tab=usage&…); sayfa sunucuda yeniden çizilir.
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { SegmentedControl } from "@/components/v2/kit";

type Opt = { value: string; label: string };
const sel = "h-(--control-h) rounded-md border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring";

export function UsageFilters({ days, feature, user, status, features, users }: { days: string; feature: string; user: string; status: string; features: Opt[]; users: Opt[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = React.useTransition();
  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(sp.toString());
    p.set("tab", "usage"); p.delete("page");
    for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
    start(() => router.replace(`${pathname}?${p.toString()}`, { scroll: false }));
  };
  const any = feature || user || status;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SegmentedControl aria-label="Dönem" size="sm" value={days} onChange={(v) => set({ days: v })}
        options={[{ value: "1", label: "24 saat" }, { value: "7", label: "7 gün" }, { value: "30", label: "30 gün" }, { value: "90", label: "90 gün" }, { value: "0", label: "Tümü" }]} />
      <select aria-label="Özellik" className={sel} value={feature} onChange={(e) => set({ feature: e.target.value })}>
        <option value="">Tüm özellikler</option>
        {features.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
      </select>
      <select aria-label="Kullanıcı" className={sel} value={user} onChange={(e) => set({ user: e.target.value })}>
        <option value="">Tüm kullanıcılar</option>
        {users.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
      </select>
      <select aria-label="Durum" className={sel} value={status} onChange={(e) => set({ status: e.target.value })}>
        <option value="">Tüm durumlar</option><option value="ok">Başarılı</option><option value="error">Hatalı</option>
      </select>
      {any && <button type="button" onClick={() => set({ feature: "", user: "", status: "" })} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted"><X className="size-3.5" /> Filtreleri temizle</button>}
      {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
    </div>
  );
}
