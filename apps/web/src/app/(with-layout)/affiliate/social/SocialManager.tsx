"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import type { SocialAccountView, SocialAppView, SocialPostRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { confirmDialog } from "@/lib/confirm";
import { connectPinterestAction, deleteSocialAccountAction, savePinterestAppAction } from "./actions";

const fmt = (d: Date | string) => new Date(d).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });
const RESULT: Record<string, [boolean, string]> = { baglandi: [true, "Pinterest hesabı bağlandı."], iptal: [false, "Pinterest bağlantısı tamamlanmadı."], hata: [false, "Pinterest bağlantısı kurulamadı; uygulama bilgilerini kontrol edin."] };

export function SocialManager({ app, accounts, posts, redirectUri, result }: { app: SocialAppView; accounts: SocialAccountView[]; posts: SocialPostRow[]; redirectUri: string | null; result: string | null }) {
  const router = useRouter();
  const [clientId, setClientId] = React.useState(app.clientId);
  const [clientSecret, setClientSecret] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    const r = result ? RESULT[result] : null;
    if (r) { if (r[0]) toast.success(r[1]); else toast.error(r[1]); router.replace("/affiliate/social"); }
  }, [result, router]);
  const act = async <T,>(fn: () => Promise<{ ok: true; data?: T } | { ok: false; error: string }>, done: (d?: T) => void) => {
    setBusy(true);
    try { const r = await fn(); if (r.ok) done(r.data); else toast.error(r.error); }
    catch { toast.error("İşlem tamamlanamadı; sayfayı yenileyip tekrar deneyin."); }
    finally { setBusy(false); }
  };
  const columns: SimpleColumn<SocialPostRow>[] = [
    { id: "title", header: "Yazı", sortValue: (r) => r.title, cell: (r) => <a href={r.link} target="_blank" rel="noreferrer" className="hover:underline">{r.title}</a> },
    { id: "account", header: "Hesap", sortValue: (r) => r.accountName, cell: (r) => r.accountName },
    { id: "status", header: "Durum", sortValue: (r) => r.status, cell: (r) => <span title={r.lastError ?? undefined}><Badge variant={r.status === "error" ? "destructive" : "default"}>{r.status === "error" ? "Hata" : "Paylaşıldı"}</Badge></span> },
    { id: "date", header: "Tarih", sortValue: (r) => new Date(r.createdAt).getTime(), cell: (r) => fmt(r.createdAt) },
  ];
  return (
    <div className="space-y-4">
      <Card><CardContent className="space-y-4 p-5">
        <h3 className="font-medium">Pinterest</h3>
        <p className="text-xs text-muted-foreground">developers.pinterest.com adresinde uygulama açıp kimlik ve gizli anahtarı buraya yazın. Pinlerin herkese açık çıkması için uygulamanızın Pinterest onayından geçmesi gerekir. Pinlerde Amazon görseli kullanılmaz; kapak stok görselle hazırlanır ve bağlantı sitenizdeki yazıya gider.</p>
        {redirectUri && <p className="break-all text-xs text-muted-foreground">Pinterest uygulamasına eklenecek yönlendirme adresi: <code>{redirectUri}</code></p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="pin-id">Uygulama Kimliği</Label><Input id="pin-id" value={clientId} onChange={(e) => setClientId(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="pin-secret">Gizli Anahtar</Label><Input id="pin-secret" type="password" value={clientSecret} placeholder={app.hasSecret ? "•••••• (kayıtlı — değiştirmek için yazın)" : ""} onChange={(e) => setClientSecret(e.target.value)} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => act(() => savePinterestAppAction({ clientId, clientSecret }), () => { toast.success("Kaydedildi."); setClientSecret(""); router.refresh(); })}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
          <Button variant="outline" disabled={busy || !app.hasSecret} onClick={() => act(connectPinterestAction, (url) => { if (url) window.location.href = url; })}>Pinterest hesabı bağla</Button>
        </div>
        {accounts.length > 0 && (
          <ul className="divide-y rounded-md border text-sm">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 p-2">
                <span>{a.name}{a.lastError && <span className="ml-2 text-xs text-destructive">{a.lastError}</span>}</span>
                <Button variant="ghost" size="sm" aria-label={`${a.name} hesabını kaldır`} disabled={busy} onClick={async () => {
                  if (await confirmDialog({ title: "Hesap kaldırılsın mı?", text: "Pinterest'teki pinler silinmez; yalnız bağlantı kaldırılır.", confirmText: "Kaldır" }))
                    act(() => deleteSocialAccountAction(a.id), () => { toast.success("Kaldırıldı."); router.refresh(); });
                }}><Trash2 className="size-4" /></Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent></Card>
      <Card><CardContent className="p-5"><h3 className="font-medium">YouTube</h3><p className="text-sm text-muted-foreground">Yakında.</p></CardContent></Card>
      <Card><CardContent className="p-4">
        <SimpleGrid columns={columns} rows={posts} getRowId={(r) => r.id} searchText={(r) => `${r.title} ${r.accountName}`} searchPlaceholder="Paylaşım ara…" emptyText="Henüz paylaşım yok." />
      </CardContent></Card>
    </div>
  );
}
