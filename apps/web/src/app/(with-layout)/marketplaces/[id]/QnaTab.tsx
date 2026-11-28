"use client";
// Trendyol müşteri soruları: cevap bekleyenler önce; yapay zekâ taslağı → düzenle → "Gönder" (yalnız kullanıcı onayıyla Trendyol'a gider).
import React from "react";
import { toast } from "sonner";
import { ExternalLink, Loader2, MessageCircleQuestion, RefreshCw, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/lib/confirm";
import { draftAnswerAction, listQuestionsAction, sendAnswerAction, type TyQuestion, type TyQuestionStatus } from "./qnaActions";

const TABS: { v: TyQuestionStatus | ""; label: string }[] = [
  { v: "WAITING_FOR_ANSWER", label: "Cevap bekleyen" }, { v: "WAITING_FOR_APPROVE", label: "Onay bekleyen" },
  { v: "ANSWERED", label: "Cevaplanan" }, { v: "REJECTED", label: "Reddedilen" }, { v: "", label: "Tümü" },
];
const STATUS_LABEL: Record<string, string> = { WAITING_FOR_ANSWER: "Cevap bekliyor", WAITING_FOR_APPROVE: "Trendyol onayında", ANSWERED: "Cevaplandı", REPORTED: "Şikâyet edildi", REJECTED: "Cevap reddedildi" };
const ago = (iso: string | null) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 60 ? `${Math.max(1, m)} dk önce` : m < 1440 ? `${Math.round(m / 60)} sa önce` : `${Math.round(m / 1440)} gün önce`;
};
const LOCAL_RULES = (t: string): string | null => {
  const s = t.trim();
  if (s.length < 10) return "En az 10 karakter";
  if (s.length > 2000) return "En çok 2000 karakter";
  return null;
};

export function QnaTab({ channelId }: { channelId: string }) {
  const [status, setStatus] = React.useState<TyQuestionStatus | "">("WAITING_FOR_ANSWER");
  const [items, setItems] = React.useState<TyQuestion[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (st: TyQuestionStatus | "") => {
    setLoading(true); setError(null);
    try {
      const r = await listQuestionsAction(channelId, st);
      if (r.ok) { setItems(r.items ?? []); setTotal(r.total ?? 0); } else { setError(r.error ?? "Sorular alınamadı"); setItems([]); }
    } catch { setError("Sorular alınamadı — sayfayı yenileyip tekrar deneyin."); setItems([]); } finally { setLoading(false); }
  }, [channelId]);
  React.useEffect(() => { load(status); }, [load, status]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap rounded-md border p-0.5 text-sm">
          {TABS.map((t) => (
            <button key={t.v || "all"} type="button" onClick={() => setStatus(t.v)}
              className={cn("rounded px-2.5 py-1", status === t.v ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>{t.label}</button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => load(status)} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        <span className="ml-auto text-xs text-muted-foreground">Son 14 gün · {total.toLocaleString("tr-TR")} soru</span>
      </div>
      <p className="text-xs text-muted-foreground">Sorular Trendyol&apos;dan canlı okunur. &quot;Taslak yaz&quot; ürün bilgisinden cevap önerir; siz düzenleyip &quot;Gönder&quot; demeden Trendyol&apos;a hiçbir şey gitmez. Trendyol cevapları yayınlamadan önce inceler; cevapta telefon, e-posta ya da web adresi olamaz.</p>
      {error && <p className="rounded-lg border border-[var(--sev-critical-fg)]/30 p-3 text-sm text-[var(--sev-critical-fg)]">{error}</p>}
      {items == null
        ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="vt-skel h-28 rounded-lg" />)}</div>
        : items.length === 0 && !error
          ? <div className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground"><MessageCircleQuestion className="mx-auto mb-2 size-6" />Bu durumda soru yok.</div>
          : <div className="space-y-2">{items.map((q) => <QuestionCard key={q.id} channelId={channelId} q={q} onAnswered={() => setItems((xs) => (xs ?? []).filter((x) => status !== "WAITING_FOR_ANSWER" || x.id !== q.id))} />)}</div>}
    </div>
  );
}

function QuestionCard({ channelId, q, onAnswered }: { channelId: string; q: TyQuestion; onAnswered: () => void }) {
  const [text, setText] = React.useState("");
  const [drafting, setDrafting] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const canAnswer = q.status === "WAITING_FOR_ANSWER" && !sent;

  const draft = async () => {
    setDrafting(true);
    try {
      const r = await draftAnswerAction(channelId, { text: q.text, productName: q.productName });
      if (r.ok && r.text) { setText(r.text); if (!r.usedCard) toast.message("Panelde eşleşen kart bulunamadı; taslak yalnız ürün adına göre yazıldı, kontrol edin."); }
      else toast.error(r.error ?? "Taslak üretilemedi");
    } catch { toast.error("Taslak üretilemedi — tekrar deneyin."); } finally { setDrafting(false); }
  };
  const send = async () => {
    const bad = LOCAL_RULES(text);
    if (bad) { toast.error(bad); return; }
    if (!(await confirmDialog({ title: "Cevabı gönder", text: "Bu cevap Trendyol'a gönderilecek ve onaylanınca müşteriye görünecek. Gönderilen cevap panelden geri alınamaz.", confirmText: "Gönder" }))) return;
    setSending(true);
    try {
      const r = await sendAnswerAction(channelId, q.id, text);
      if (r.ok) { setSent(true); toast.success("Cevap gönderildi; Trendyol onayından sonra yayınlanır."); onAnswered(); }
      else toast.error(r.error ?? "Gönderilemedi");
    } catch { toast.error("Gönderilemedi — tekrar deneyin."); } finally { setSending(false); }
  };

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {q.image ? <img src={q.image} alt="" className="size-12 shrink-0 rounded border bg-white object-contain" /> : <div className="size-12 shrink-0 rounded border bg-muted" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="truncate font-medium text-foreground" title={q.productName}>{q.productName}</span>
            {q.url && <a href={q.url} target="_blank" rel="noopener noreferrer" className="hover:text-foreground" title="Trendyol'da aç"><ExternalLink className="size-3.5" /></a>}
            <Badge variant={q.status === "WAITING_FOR_ANSWER" ? "outline" : q.status === "REJECTED" ? "destructive" : "secondary"}>{sent ? "Gönderildi" : STATUS_LABEL[q.status] ?? q.status}</Badge>
            <span>{q.userName ?? "Müşteri"} · {ago(q.createdAt)}</span>
          </div>
          <p className="mt-1 text-sm">{q.text}</p>
          {q.answer && <p className="mt-1.5 rounded-md bg-muted/40 px-2 py-1.5 text-sm"><span className="text-xs text-muted-foreground">Cevabınız: </span>{q.answer}</p>}
          {q.rejectedReason && <p className="mt-1 text-xs text-[var(--sev-critical-fg)]">Ret nedeni: {q.rejectedReason}</p>}
        </div>
      </div>
      {canAnswer && (
        <div className="space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} placeholder="Cevabınızı yazın ya da yapay zekâya taslak yazdırın…"
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={draft} disabled={drafting}>{drafting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Taslak yaz</Button>
            <span className="text-[11px] tabular-nums text-muted-foreground">{text.trim().length}/2000</span>
            <Button type="button" size="sm" className="ml-auto" onClick={send} disabled={sending || text.trim().length < 10}>{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Gönder</Button>
          </div>
        </div>
      )}
    </div>
  );
}
