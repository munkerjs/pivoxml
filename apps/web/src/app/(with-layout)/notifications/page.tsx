"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Loader2, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/feeds/format";
import { confirmDialog } from "@/lib/confirm";
import { getMyNotificationsPage, markRead, markAllRead, deleteAllMyNotifications, type NotificationDto } from "@/lib/notifications-actions";

const DOT: Record<string, string> = {
  info: "bg-sky-500", success: "bg-emerald-500", warning: "bg-amber-500", error: "bg-destructive",
};
const PAGE_SIZE = 20;

export default function NotificationsPage() {
  const router = useRouter();
  const [items, setItems] = React.useState<NotificationDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [page, setPage] = React.useState(0);
  const [total, setTotal] = React.useState(0);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    setLoading(true);
    getMyNotificationsPage(page, PAGE_SIZE).then((r) => { setItems(r.items); setTotal(r.total); setLoading(false); });
  }, [page]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const onClickItem = async (n: NotificationDto) => {
    if (!n.read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      await markRead(n.id);
    }
    if (n.link) router.push(n.link);
  };

  const onMarkAll = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    await markAllRead();
  };

  const onDeleteAll = async () => {
    const ok = await confirmDialog({
      title: "Tüm bildirimler silinsin mi?",
      text: "Bildirimleriniz listeden kalıcı olarak kalkar. Bu işlem geri alınamaz.",
      confirmText: "Evet, hepsini sil",
      cancelText: "Vazgeç",
      danger: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      const res = await deleteAllMyNotifications();
      if (!res.ok) { toast.error("Bildirimler silinemedi"); return; }
      setItems([]); setTotal(0); setPage(0);
      toast.success(res.count > 0 ? `${res.count} bildirim silindi` : "Silinecek bildirim yoktu");
      router.refresh(); // zildeki okunmamış rozeti de tazelensin
    } catch { toast.error("Bildirimler silinemedi"); }
    finally { setDeleting(false); }
  };

  const anyUnread = items.some((i) => !i.read);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><Bell className="size-5" /> Tüm Bildirimler</h1>
        <div className="flex items-center gap-2">
          {anyUnread && (
            <Button variant="outline" size="sm" onClick={onMarkAll}><CheckCheck className="size-4" /> Tümünü okundu işaretle</Button>
          )}
          {total > 0 && (
            <Button
              variant="outline" size="sm" onClick={onDeleteAll} disabled={deleting}
              title="Tüm bildirimleri sil"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              <span className="sr-only">Tüm bildirimleri sil</span>
            </Button>
          )}
        </div>
      </div>

      <div className="divide-y rounded-lg border">
        {loading && <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>}
        {!loading && items.length === 0 && <div className="py-16 text-center text-sm text-muted-foreground">Bildirim yok</div>}
        {!loading && items.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => onClickItem(n)}
            className={cn(
              "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50",
              !n.read && "bg-primary/5",
            )}
          >
            <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", DOT[n.level] ?? DOT.info)} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className={cn("text-sm", !n.read ? "font-semibold" : "font-medium")}>{n.title}</p>
                {n.source === "admin" && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Yönetici</span>}
                {!n.read && <span className="size-1.5 shrink-0 rounded-full bg-primary" />}
              </div>
              {n.body && <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground">{n.body}</p>}
              <p className="mt-1 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
            </div>
          </button>
        ))}
      </div>

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Toplam {total} bildirim · Sayfa {page + 1}/{pageCount}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => setPage((p) => Math.max(0, p - 1))}><ChevronLeft className="size-4" /> Önceki</Button>
            <Button variant="outline" size="sm" disabled={page + 1 >= pageCount || loading} onClick={() => setPage((p) => p + 1)}>Sonraki <ChevronRight className="size-4" /></Button>
          </div>
        </div>
      )}
    </div>
  );
}
