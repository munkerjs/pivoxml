"use client";
// "Google'da kimler var?" — bir kelimenin Google ilk 10 sonucu (serper.dev, 14 gün önbellek). Kendi sitelerimiz işaretli.
import React from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { serpLookupAction, type SerpLookup } from "@/app/(with-layout)/seo/serpActions";

export function SerpLookupModal({ query, onClose }: { query: string | null; onClose: () => void }) {
  const [q, setQ] = React.useState(query ?? "");
  const [data, setData] = React.useState<SerpLookup | null>(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const run = React.useCallback(async (text: string, force = false) => {
    if (!text.trim()) return;
    setBusy(true); setError("");
    try {
      const r = await serpLookupAction(text, force);
      if (r.ok) setData(r.data); else { setData(null); setError(r.error); }
    } catch (e) {
      setError((e as Error).message || "Arama yapılamadı.");
    } finally { setBusy(false); }
  }, []);

  React.useEffect(() => {
    setQ(query ?? ""); setData(null); setError("");
    if (query) void run(query);
  }, [query, run]);

  return (
    <Modal open={query !== null} onClose={onClose} title="Google'da kimler var?" className="max-w-3xl">
      <div className="space-y-3 text-sm">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(q); }}>
          <input className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Aranacak kelime" />
          <Button type="submit" disabled={busy || !q.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : "Ara"}</Button>
        </form>
        {error && <p className="rounded-lg border border-destructive/40 p-3 text-destructive">{error}</p>}
        {data && (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Bizim sıramız: <b className="text-foreground">{data.ourPosition ?? "ilk 10'da yok"}</b></span>
              {data.titleLengthMedian != null && <span>Rakip başlık uzunluğu (ortanca): {data.titleLengthMedian} karakter</span>}
              {data.snippetLengthMedian != null && <span>Açıklama: {data.snippetLengthMedian} karakter</span>}
              <span>{data.cached ? "Kayıttan" : "Şimdi alındı"} · {new Date(data.fetchedAt).toLocaleString("tr-TR")}</span>
              {data.cached && (
                <button type="button" className="inline-flex items-center gap-1 underline" disabled={busy} onClick={() => void run(data.query, true)}>
                  <RefreshCw className="size-3" /> Yenile (1 arama)
                </button>
              )}
            </div>
            <ol className="space-y-2">
              {data.organic.map((o) => (
                <li key={`${o.position}-${o.link}`} className={`rounded-lg border p-3 ${o.own ? "border-emerald-500/60 bg-emerald-500/5" : ""}`}>
                  <div className="text-xs text-muted-foreground">{o.position}. {o.domain}{o.own ? " · bizim site" : ""}</div>
                  <a href={o.link} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-[var(--link)] hover:underline">{o.title}</a>
                  {o.snippet && <p className="mt-1 text-muted-foreground">{o.snippet}</p>}
                </li>
              ))}
              {!data.organic.length && <li className="text-muted-foreground">Sonuç gelmedi.</li>}
            </ol>
            {data.questions.length > 0 && (
              <div><b>Kullanıcılar şunları da soruyor</b><ul className="mt-1 list-disc pl-5 text-muted-foreground">{data.questions.map((x) => <li key={x}>{x}</li>)}</ul></div>
            )}
            {data.related.length > 0 && (
              <div><b>İlgili aramalar</b><p className="mt-1 text-muted-foreground">{data.related.join(" · ")}</p></div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
