import { redirect } from "next/navigation";
import { getDailyTaskCounts } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import { buildDailyTasks } from "@/lib/dailyTasks/tasks";
import { getCompetitorDashboard } from "../../pricing-rules/competitors/actions";
import { TasksView, type Opportunity } from "./TasksView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Günlük Görevler" };

const tl = (n: number) => `₺${n.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;

export default async function DailyTasksPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [hasMsc, hasComp] = [(await requireModule("msc")) === null, (await requireModule("competitor_tracking")) === null];
  const counts = await getDailyTaskCounts(tid, 30);
  const { tasks, streak } = buildDailyTasks(counts, { competition: hasMsc, suggestions: hasComp });
  const o = counts.opportunities;
  // Rakipten pahalı olunan ürünler (birim fiyat kıyasıyla) — yalnız modül açıksa.
  const expensive = hasComp && o.trackedProducts > 0 ? (await getCompetitorDashboard().catch(() => null))?.products.filter((p) => p.status === "expensive").length ?? 0 : 0;
  const opps: Opportunity[] = [];
  if (hasMsc && o.cheaperCards) opps.push({ tone: "good", icon: "coins", title: `${o.cheaperCards.toLocaleString("tr-TR")} kartının daha ucuz tedarikçisi var`, sub: `Adet başı toplam fark ${tl(o.cheaperSaving)} — tedarikçi değiştirerek ya da pazarlık ederek marjını artır.`, href: "/msc/competition", cta: "Rekabet Analizi" });
  if (hasMsc && o.backupCards) opps.push({ tone: "warn", icon: "stock", title: `${o.backupCards.toLocaleString("tr-TR")} kartının tedarikçisinde stok bitti`, sub: "Başka tedarikçide stokta — kaynağı değiştirip satışı kaçırma (ürün detayı › Tedarikçi Kaynakları).", href: "/msc/competition", cta: "Stok yedeklerine bak" });
  if (hasComp && counts.pending.strongSuggestions) opps.push({ tone: "good", icon: "radar", title: `${counts.pending.strongSuggestions.toLocaleString("tr-TR")} güçlü rakip önerisi takibe alınmayı bekliyor`, sub: "Barkod / model kodu / sayfadan doğrulanmış eşleşmeler — tek tuşla hepsini takibe alabilirsin.", href: "/pricing-rules/competitors?tab=suggestions", cta: "Ürün önerileri" });
  if (hasComp && expensive) opps.push({ tone: "warn", icon: "trend", title: `Rakipten pahalı olduğun ${expensive.toLocaleString("tr-TR")} ürün var`, sub: o.activeRepriceRules ? "Fiyat karşılaştırmasından incele; gerekiyorsa kuralı güncelle." : "Henüz otomatik fiyatlama kuralın yok — kâr tabanını koruyarak rakibe göre fiyatlamayı açabilirsin.", href: o.activeRepriceRules ? "/pricing-rules/competitors" : "/pricing-rules/competitors?tab=rules", cta: o.activeRepriceRules ? "Fiyat karşılaştırma" : "Kural ekle" });
  if (hasComp && o.targetsNeverDiscovered) opps.push({ tone: "info", icon: "search", title: `${o.targetsNeverDiscovered} rakip sitede ürün keşfi hiç yapılmadı`, sub: "“Ürünleri bul” ile rakibin sitemap'inden ürünlerini bulup seninkilerle eşleştir.", href: "/pricing-rules/competitors?tab=targets", cta: "Rakip siteler" });
  if (hasComp && o.targetsWatchOff) opps.push({ tone: "info", icon: "bell", title: `${o.targetsWatchOff} rakip sitede değişiklik izleme kapalı`, sub: "Bu sitelerin güncelleme zamanı güvenilir — izlemeyi açarsan fiyatı değişen ürün hemen yakalanır.", href: "/pricing-rules/competitors?tab=targets", cta: "İzlemeyi aç" });
  if (hasComp && !o.competitorTargets) opps.push({ tone: "info", icon: "radar", title: "Henüz rakip site eklemedin", sub: "Rakibinin adresini ekle; ürünlerini otomatik bulup fiyatlarını takip edelim.", href: "/pricing-rules/competitors?tab=targets", cta: "Rakip site ekle" });
  if (hasMsc && o.boxOffers) opps.push({ tone: "info", icon: "box", title: `${o.boxOffers.toLocaleString("tr-TR")} kartında koli alımında daha ucuz teklif var`, sub: "Çok satan ürünlerde koli alımı birim maliyetini düşürebilir.", href: "/msc/competition", cta: "İncele" });

  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Günlük Görevler" parent="Kontrol Paneli" />
      <TasksView tasks={tasks} streak={streak} history={counts.history.slice(-14)} opportunities={opps} />
    </div>
  );
}
