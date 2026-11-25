"use client";
import React from "react";
import { HelpCircle, ChevronDown } from "lucide-react";

/** Alan Eşleştirmeleri kılavuzu — kullanıcıya XML alanlarını sistem alanlarına nasıl bağlayacağını anlatır. */
export function MappingHelp() {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="mb-4 rounded-lg border bg-muted/20">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 p-3 text-left text-sm font-medium">
        <HelpCircle className="size-4 text-primary" /> Alan eşleştirmesi nasıl yapılır? <ChevronDown className={`ml-auto size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t p-3 text-sm text-muted-foreground">
          <p>Tedarikçinin XML&apos;indeki alanları, Velocity&apos;deki <strong>standart ürün alanlarına</strong> bağlarsınız. Böylece her ürün doğru yere yazılır (ad, fiyat, stok, görsel…).</p>
          <div>
            <p className="mb-1 font-medium text-foreground">Adım adım</p>
            <ol className="ml-4 list-decimal space-y-1">
              <li><strong>Ürün Bloğu</strong>: XML&apos;de her ürünü temsil eden tekrarlayan düğüm (ör. <code className="rounded bg-muted px-1">Product</code>, <code className="rounded bg-muted px-1">item</code>). Doğru seçilmezse hiçbir ürün okunmaz.</li>
              <li><strong>Eşleştirme (matchValue)</strong>: Ürünü tekilleştiren alan — genelde <strong>stok kodu (SKU)</strong> ya da <strong>barkod</strong>. Aynı ürün her çekimde bununla bulunur; boş olursa ürün atlanır.</li>
              <li><strong>Zorunlu alanlar</strong>: En az <strong>ad</strong>, <strong>fiyat</strong> ve eşleştirme değeri gerekir. Zorunlu bir alan eşleşmezse o ürün havuza girmez.</li>
              <li><strong>Kaynak Yolu</strong>: XML&apos;deki alanın yolu (ör. <code className="rounded bg-muted px-1">price</code>, <code className="rounded bg-muted px-1">attributes.color</code>). Nokta ile iç içe düğümlere inilir; <code className="rounded bg-muted px-1">@attr</code> ile öznitelik alınır.</li>
              <li><strong>Dönüşüm / Şablon</strong>: Değeri olduğu gibi al, ya da büyük/küçük harf, kırp, ön-ek/son-ek ekle gibi dönüşümler uygula.</li>
              <li><strong>Birden çok değer</strong>: Aynı ada birden çok düğüm varsa (ör. çoklu görsel) stratejiyle birleştir (ilkini al / hepsini birleştir…).</li>
            </ol>
          </div>
          <div>
            <p className="mb-1 font-medium text-foreground">İpuçları</p>
            <ul className="ml-4 list-disc space-y-1">
              <li>Fiyat/stok gibi <strong>sayısal alanlar</strong>: &quot;199,90 TL&quot; gibi biçimli değerler otomatik sayıya çevrilir — endişelenmeyin.</li>
              <li>Emin değilseniz <strong>İşlemler → Ürün Teşhis</strong> ile bir matchValue girip alanların doğru okunup okunmadığını, kurallardan geçip geçmediğini görün.</li>
              <li>Görselleri <code className="rounded bg-muted px-1">https</code> ile başlayan tam URL olarak eşleyin.</li>
              <li><strong>Adet Artış Miktarı (Min. Sipariş Adedi)</strong>: ürünün kaçarlı satıldığı (koli/paket). Ürün kartındaki adet artışını ve sitede alınabilecek adetleri belirler.</li>
              <li><strong>Maks. Sipariş Adedi</strong>: tedarikçinin bir siparişte verdiği en fazla adet. Yalnız bilgi amaçlıdır, karta ve sitelere gitmez. <strong>Stok değildir</strong> — stok etiketini “Stok Adedi”na eşleyin.</li>
            </ul>
          </div>
          <p className="text-xs">Eşleştirmeyi kaydettikten sonra <strong>İşlemler → Manuel Tetikleme</strong> ile bir çekim yapıp sonucu Ürün Havuzu&apos;nda görün.</p>
        </div>
      )}
    </div>
  );
}
