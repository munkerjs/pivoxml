import PageHeader from "@/components/layout/PageHeader";
import Link from "next/link";
import { getAffiliateSettings, getAffiliateListFacets } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { AffiliateProductsManager } from "./AffiliateProductsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Ürünler" };

export default async function AffiliateProductsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const [facets, settings] = tid ? await Promise.all([getAffiliateListFacets(tid), getAffiliateSettings(tid)]) : [null, null];
  return (
    <div>
      <PageHeader title="Ürünler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Amazon, Etsy ya da eBay ürün linkini ekleyin; başlık, görseller, videolar, özellikler, teknik bilgiler ve (varsa) müşteri
        yorumları otomatik toplanır — Etsy ve eBay&apos;de yalnız resmi API ile. Kategori ve marka platformdaki bilgiden oluşturulur,
        sonradan değiştirebilirsiniz. Aynı ürün birden çok platformdaysa birini ana ürün yapıp diğerlerini teklif olarak bağlayın:
        sitede tek inceleme sayfası ve her platform için ayrı satın alma düğmesi çıkar.
        Toplanan yorum ve görseller sonraki adımda içerik (yazı, video, YouTube) üretiminde kullanılacak.
      </p>
      {settings && !settings.amazonTag && (
        <div className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          Ürün eklemeden önce <strong>Amazon Ortaklık kimliğinizi</strong> kaydedin; “Amazon&apos;dan satın al” bağlantıları bu kimlikle oluşur.{" "}
          <Link href="/affiliate/platforms" className="font-medium underline">Kimliği kaydet →</Link>
        </div>
      )}
      {settings && !settings.hasToken && (
        <p className="mb-4 text-xs text-muted-foreground">
          Amazon ABD / Kanada / Meksika / Brezilya ürünleri için <Link href="/affiliate/platforms" className="underline">scrape.do bağlayın</Link>; bağlı değilken bu ülkelerde sayfa HTML&apos;ini yüklemeniz gerekir.
        </p>
      )}
      {facets && <AffiliateProductsManager facets={facets} sites={facets.sites.map((x) => ({ id: x.id, name: x.name, storeUrl: x.storeUrl }))} />}
    </div>
  );
}
