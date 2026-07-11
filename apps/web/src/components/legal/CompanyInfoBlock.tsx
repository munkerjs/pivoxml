// Yasal sayfaların altında "veri sorumlusu / şirket bilgileri" bloğu (Genel Ayarlar > Şirket Bilgileri).
import { getCachedSettings } from "@/lib/settings-cache";

export async function CompanyInfoBlock() {
  const s = await getCachedSettings().catch(() => null);
  const c = s?.companyInfo;
  if (!c || !Object.values(c).some((v) => v && String(v).trim() !== "")) return null;

  const rows: [string, string | undefined][] = [
    ["Ticari Unvan", c.legalName],
    ["Adres", c.address],
    ["Vergi Dairesi / No", [c.taxOffice, c.taxNumber].filter(Boolean).join(" / ") || undefined],
    ["MERSİS No", c.mersisNo],
    ["Telefon", c.phone],
    ["E-posta", c.email],
    ["KEP Adresi", c.kepAddress],
  ];

  return (
    <div className="mt-10 rounded-lg border bg-muted/30 p-4 text-sm">
      <p className="mb-2 font-semibold">Veri Sorumlusu / Şirket Bilgileri</p>
      <dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
        {rows.filter(([, v]) => v && v.trim() !== "").map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <dt className="shrink-0 text-muted-foreground">{k}:</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
