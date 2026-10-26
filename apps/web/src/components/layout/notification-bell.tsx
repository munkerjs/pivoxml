"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent } from "@/components/ui/dropdown-menu";
import { timeAgo } from "@/lib/feeds/format";
import { getMyNotifications, getUnreadCount, markRead, markAllRead, type NotificationDto } from "@/lib/notifications-actions";

const DOT: Record<string, string> = {
  info: "bg-sky-500", success: "bg-emerald-500", warning: "bg-amber-500", error: "bg-destructive",
};

export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [unread, setUnread] = React.useState(0);
  const [items, setItems] = React.useState<NotificationDto[]>([]);
  const [loading, setLoading] = React.useState(false);

  const refreshCount = React.useCallback(async () => {
    try { setUnread(await getUnreadCount()); } catch { /* sessiz */ }
  }, []);

  React.useEffect(() => {
    refreshCount();
    const t = setInterval(refreshCount, 30000);
    return () => clearInterval(t);
  }, [refreshCount]);

  const loadList = async () => {
    setLoading(true);
    try { setItems(await getMyNotifications(10)); } finally { setLoading(false); }
  };

  const onOpenChange = (o: boolean) => {
    setOpen(o);
    if (o) loadList();
  };

  const onClickItem = async (n: NotificationDto) => {
    if (!n.read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      await markRead(n.id);
    }
    if (n.link) { setOpen(false); router.push(n.link); }
  };

  const onMarkAll = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    setUnread(0);
    await markAllRead();
  };

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Bildirimler">
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Bildirimler</span>
          {items.some((i) => !i.read) && (
            <button type="button" onClick={onMarkAll} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <CheckCheck className="size-3.5" /> Tümünü okundu
            </button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {loading && <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
          {!loading && items.length === 0 && (
            <div className="py-10 text-center text-sm text-muted-foreground">Bildirim yok</div>
          )}
          {!loading && items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => onClickItem(n)}
              className={cn(
                "flex w-full items-start gap-2.5 border-b px-3 py-2.5 text-left transition-colors hover:bg-accent/50 last:border-0",
                !n.read && "bg-primary/5",
              )}
            >
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[n.level] ?? DOT.info)} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className={cn("truncate text-sm", !n.read ? "font-semibold" : "font-medium")}>{n.title}</p>
                  {!n.read && <span className="size-1.5 shrink-0 rounded-full bg-primary" />}
                </div>
                {n.body && <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">{n.body}</p>}
                <p className="mt-0.5 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
              </div>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => { setOpen(false); router.push("/notifications"); }}
          className="w-full border-t px-3 py-2.5 text-center text-sm font-medium text-primary hover:bg-accent/50"
        >
          Tüm Bildirimler
        </button>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
