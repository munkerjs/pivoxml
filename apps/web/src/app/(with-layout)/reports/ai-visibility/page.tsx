import Link from "next/link";
import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { Eye, ArrowRight, AlertTriangle } from "lucide-react";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { listTargets, listChannelsForNew, getVisibilitySetup } from "./actions";
import { HowItWorks, SetupSteps } from "./HowItWorks";
import { explainRunError, setupSteps } from "@/lib/aiVisibility/explain";
import { NewTarget } from "./NewTarget";

export const dynamic = "force-dynamic";

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "AI Görünürlük" };

export default async function AiVisibilityPage() {
  const gate = await requireModule("ai_visibility"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [targets, channels, setup] = await Promise.all([listTargets(), listChannelsForNew(), getVisibilitySetup()]);
  const steps = setupSteps({
    hasEngineKey: setup.hasEngineKey, hasTarget: targets.length > 0,
    enabledPrompts: targets.reduce((n, t) => n + t.enabledPromptCount, 0), hasSuccessRun: targets.some((t) => t.latestRunAt),
  });
  const allDone = steps.every((s) => s.done);

  return (
    <div>
      <PageHeader title="AI Görünürlük" parent="Raporlar" parentHref="/reports" />
      <p className="mb-3 text-sm text-muted-foreground">Yapay zekâya (Gemini, Perplexity) ürün soran müşterilere verilen cevaplarda mağazanızın ne sıklıkla anıldığını ve sitenize bağlantı verildiğini ölçer.</p>
      <HowItWorks open={!allDone} />
      {!allDone && <SetupSteps steps={steps} />}

      {channels.length > 0 && <div className="mb-4"><NewTarget channels={channels} /></div>}

      {targets.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
          <Eye className="size-8 opacity-50" />
          <p>Henüz izlenen site yok.{channels.length === 0 && " Önce bir WooCommerce sitesi ekleyin."}</p>
        </CardContent></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {targets.map((t) => (
            <Link key={t.id} href={`/reports/ai-visibility/${t.id}`}>
              <Card className="h-full transition-colors hover:border-primary/50">
                <CardContent className="p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="min-w-0"><p className="truncate font-medium">{t.channelName}</p><p className="truncate text-xs text-muted-foreground">{t.domain}</p></div>
                    {!t.enabled ? <Badge variant="outline">pasif</Badge> : t.weekly ? <Badge variant="secondary">haftalık</Badge> : null}
                  </div>
                  <div className="flex items-end justify-between">
                    <div className="flex gap-4">
                      <div><div className="text-xs text-muted-foreground">Görünürlük</div><div className="text-lg font-bold tabular-nums text-emerald-600">{t.latestPresence != null ? `%${t.latestPresence.toFixed(0)}` : "—"}</div></div>
                      <div><div className="text-xs text-muted-foreground">Citation</div><div className="text-lg font-bold tabular-nums">{t.latestCitation != null ? `%${t.latestCitation.toFixed(0)}` : "—"}</div></div>
                    </div>
                    <ArrowRight className="size-4 text-muted-foreground" />
                  </div>
                  <div className="mt-2 text-[11px] text-muted-foreground">{t.latestRunAt ? `Son başarılı ölçüm: ${new Date(t.latestRunAt).toLocaleDateString("tr-TR")}` : "Henüz başarılı ölçüm yok"} · {t.enabledPromptCount} soru</div>
                  {t.lastStatus === "error" && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-md bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                      <span><strong>{explainRunError(t.lastError).title}</strong> — {explainRunError(t.lastError).fix}</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
