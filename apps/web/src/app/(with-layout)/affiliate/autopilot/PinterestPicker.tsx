"use client";
// Otopilot için Pinterest hesabı + pano seçimi. Pano boşsa Otopilot konuya göre kendisi pano açar.
import React from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { listPinterestBoardsAction } from "./actions";

const selectClass = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

export function PinterestPicker({ accounts, accountId, boardId, onChange }: { accounts: { id: string; name: string }[]; accountId: string; boardId: string; onChange: (accountId: string, boardId: string) => void }) {
  const [boards, setBoards] = React.useState<{ id: string; name: string }[] | null>(null);
  React.useEffect(() => {
    if (!accountId) { setBoards([]); return; }
    let live = true;
    setBoards(null);
    listPinterestBoardsAction(accountId)
      .then((r) => { if (!live) return; if (r.ok) setBoards(r.data ?? []); else { setBoards([]); toast.error(r.error); } })
      .catch(() => { if (live) { setBoards([]); toast.error("Panolar alınamadı; sayfayı yenileyip tekrar deneyin."); } });
    return () => { live = false; };
  }, [accountId]);
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="ap-pin-account">Pinterest hesabı</Label>
        <select id="ap-pin-account" className={selectClass} value={accountId} onChange={(e) => onChange(e.target.value, "")}>
          <option value="">Otomatik paylaşma</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        {!accounts.length && <p className="text-xs text-muted-foreground">Hesabı Affiliate Marketing &gt; Sosyal Medya&apos;dan bağlayın.</p>}
      </div>
      {accountId && (
        <div className="space-y-1.5">
          <Label htmlFor="ap-pin-board">Pinterest panosu</Label>
          <select id="ap-pin-board" className={selectClass} value={boardId} onChange={(e) => onChange(accountId, e.target.value)} disabled={!boards}>
            <option value="">{boards ? "Otopilot yönetsin (konuya göre pano açar)" : "Yükleniyor…"}</option>
            {(boards ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      )}
    </>
  );
}
