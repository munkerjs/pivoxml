import Link from "next/link";
import { CheckCircle2, Circle, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { SetupStep } from "@/lib/aiVisibility/explain";

/** "Nasıl çalışır?" — teknik olmayan kullanıcı için sade açıklama (açılır kapanır). */
export function HowItWorks({ open = false }: { open?: boolean }) {
  return (
    <details className="mb-4 rounded-lg border bg-card px-4 py-3 text-sm" open={open}>
      <summary className="flex cursor-pointer items-center gap-2 font-medium"><Info className="size-4 text-primary" /> Nasıl çalışır?</summary>
      <div className="mt-3 space-y-2 text-muted-foreground">
        <p>Müşteriler artık ürün ararken Google&apos;ın yanında <strong>yapay zekâya da soruyor</strong>: &quot;En iyi akrilik boya hangisi, nereden alırım?&quot; gibi.
          Bu sayfa, yapay zekânın bu sorulara verdiği cevaplarda <strong>sizin mağazanızın geçip geçmediğini</strong> ölçer.</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li><strong>Sorular:</strong> Müşterinizin soracağı, marka adı geçmeyen sorular (ör. &quot;okul için uygun fiyatlı kuru boya seti&quot;). Site eklenince ürün kategorilerinize göre otomatik hazırlanır; düzenleyebilirsiniz.</li>
          <li><strong>Ölçüm:</strong> Her soru, internette arama yapabilen yapay zekâlara (Gemini, Perplexity) sorulur. Kendi API anahtarınız kullanılır; soru başına birkaç kuruşluk kullanım düşer.</li>
          <li><strong>Sonuç:</strong> <em>Görünürlük</em> = cevapta markanızın adı geçen soruların oranı. <em>Kaynak (citation)</em> = cevapta sitenizin adresine bağlantı verilen soruların oranı.</li>
          <li><strong>Takip:</strong> Ölçüm her hafta kendiliğinden tekrarlanır; trend grafiğinden iyileşip iyileşmediğinizi görürsünüz.</li>
        </ol>
        <p>Oranı artırmak için: ürün ve kategori açıklamalarınızı zenginleştirin, blog yazıları yayınlayın, sitenizde net iletişim/kargo/iade bilgisi olsun (bkz. Pazarlama → Toplu SEO Editörü).</p>
      </div>
    </details>
  );
}

/** Kurulum adımları (boş durumda yol gösterir). */
export function SetupSteps({ steps }: { steps: SetupStep[] }) {
  const next = steps.find((s) => !s.done)?.key;
  return (
    <Card className="mb-4">
      <CardContent className="space-y-2.5 py-4">
        <p className="text-sm font-medium">Başlamak için</p>
        {steps.map((s, i) => (
          <div key={s.key} className={`flex items-start gap-2.5 text-sm ${s.done ? "text-muted-foreground" : ""}`}>
            {s.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <Circle className={`mt-0.5 size-4 shrink-0 ${s.key === next ? "text-primary" : "text-muted-foreground"}`} />}
            <div>
              <p className={s.key === next ? "font-medium" : ""}>{i + 1}. {s.label}</p>
              {!s.done && <p className="text-xs text-muted-foreground">{s.hint}{s.key === "key" && <> — <Link href="/tools/ai" className="text-primary hover:underline">Entegrasyonlar&apos;a git</Link></>}</p>}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
