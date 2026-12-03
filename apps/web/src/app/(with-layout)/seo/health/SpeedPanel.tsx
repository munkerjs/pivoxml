"use client";
// Site Sağlığı: hız (PageSpeed, mobil) + yapay zekâ erişimi (robots.txt AI botları, llms.txt) özeti.
import Link from "next/link";
import type { FieldMetric, LlmsInfo, PsiSummary, RobotsExtra } from "@/lib/siteHealth/core";

const sec = (ms: number | null) => (ms == null ? "—" : `${(ms / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn`);
const tone = (n: number | null) => (n == null ? "" : n >= 90 ? "text-emerald-600" : n >= 50 ? "text-amber-600" : "text-destructive");
const CAT: Record<FieldMetric["cat"], { label: string; cls: string }> = {
  FAST: { label: "İyi", cls: "text-emerald-600" }, AVERAGE: { label: "İyileştirilmeli", cls: "text-amber-600" }, SLOW: { label: "Kötü", cls: "text-destructive" },
};

function Field({ name, m, fmt }: { name: string; m: FieldMetric | null; fmt: (p: number) => string }) {
  return (
    <div className="rounded-lg border p-2">
      <div className="text-xs text-muted-foreground">{name}</div>
      {m ? <div className="text-sm"><b>{fmt(m.p)}</b> <span className={CAT[m.cat].cls}>· {CAT[m.cat].label}</span></div> : <div className="text-sm text-muted-foreground">Veri yok</div>}
    </div>
  );
}

export function SpeedPanel({ pagespeed, robotsExtra, llms }: { pagespeed?: PsiSummary | "no_key" | null; robotsExtra?: RobotsExtra | null; llms?: LlmsInfo | null }) {
  if (pagespeed === undefined && robotsExtra === undefined && llms === undefined) return null; // eski denetim sonucu
  const ps = pagespeed && typeof pagespeed === "object" ? pagespeed : null;
  return (
    <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
      <div className="rounded-xl border p-4">
        <div className="text-sm font-medium">Hız (mobil, Google PageSpeed)</div>
        {pagespeed === "no_key" && <p className="mt-1 text-sm text-muted-foreground">Kapalı. <Link className="underline" href="/tools/ai">Entegrasyonlar</Link>&apos;a ücretsiz PageSpeed anahtarı girin; sonraki denetimde ölçülür.</p>}
        {pagespeed === null && <p className="mt-1 text-sm text-muted-foreground">Bu denetimde ölçülemedi (anahtar/kota hatası Entegrasyonlar&apos;da görünür).</p>}
        {ps && (
          <>
            {ps.field && (
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <Field name="Ana içerik yüklenmesi (LCP)" m={ps.field.lcp} fmt={(p) => sec(p)} />
                <Field name="Tıklamaya yanıt (INP)" m={ps.field.inp} fmt={(p) => `${p} ms`} />
                <Field name="Sayfa kayması (CLS)" m={ps.field.cls} fmt={(p) => (p / 100).toLocaleString("tr-TR")} />
              </div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">{ps.field ? "Üstteki üçü gerçek Chrome ziyaretçilerinin son 28 günüdür; Google sıralamada bunları kullanır." : "Gerçek ziyaretçi verisi yok (Google'ın ölçmesi için yeterli trafik yok); aşağıdaki laboratuvar ölçümü esas alınır."}</p>
            <table className="mt-2 w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-normal">Sayfa</th><th className="font-normal">Hız</th><th className="font-normal">SEO</th><th className="font-normal">Erişilebilirlik</th><th className="font-normal">LCP</th></tr></thead>
              <tbody>
                {ps.pages.map((p) => (
                  <tr key={p.url} className="border-t">
                    <td className="max-w-[260px] truncate py-1"><a className="underline" href={p.url} target="_blank" rel="noopener noreferrer">{p.kind === "home" ? "Ana sayfa" : decodeURIComponent(new URL(p.url).pathname)}</a></td>
                    <td className={`tabular-nums ${tone(p.scores.performance)}`}>{p.scores.performance ?? "—"}</td>
                    <td className={`tabular-nums ${tone(p.scores.seo)}`}>{p.scores.seo ?? "—"}</td>
                    <td className={`tabular-nums ${tone(p.scores.accessibility)}`}>{p.scores.accessibility ?? "—"}</td>
                    <td className="tabular-nums">{sec(p.lab.lcpMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
      <div className="rounded-xl border p-4 text-sm">
        <div className="font-medium">Yapay zekâ erişimi</div>
        <ul className="mt-2 space-y-1">
          <li>ChatGPT / Perplexity arama botları: {robotsExtra == null ? "—" : robotsExtra.answerBlocked.length ? <span className="text-destructive">engelli ({robotsExtra.answerBlocked.join(", ")})</span> : <span className="text-emerald-600">açık</span>}</li>
          <li>Eğitim botları: {robotsExtra == null ? "—" : robotsExtra.trainingBlocked.length ? `${robotsExtra.trainingBlocked.length} tanesi engelli` : "açık"}</li>
          <li>Sepet/sıralama/süzgeç adresleri: {robotsExtra == null ? "—" : robotsExtra.crawlTrapOpen ? <span className="text-amber-600">taranmaya açık</span> : <span className="text-emerald-600">kapalı</span>}</li>
          <li>llms.txt: {llms == null ? "—" : llms.found ? <span className="text-emerald-600">var ({llms.links} bağlantı)</span> : <span className="text-muted-foreground">yok</span>}</li>
        </ul>
      </div>
    </div>
  );
}
