import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { saveCompany } from "../actions";

export const metadata = { title: "Şirket Bilgileri" };

export default function CompanyPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Fatura & Şirket Bilgileri</h1>
      <p className="mb-6 text-muted-foreground">Faturalandırma için resmi bilgilerinizi girin.</p>
      <Card><CardContent>
        <form action={saveCompany} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="legalName">Resmi Şirket Ünvanı</Label><Input id="legalName" name="legalName" required /></div>
          <div className="space-y-1.5"><Label htmlFor="taxOffice">Vergi Dairesi</Label><Input id="taxOffice" name="taxOffice" required /></div>
          <div className="space-y-1.5"><Label htmlFor="taxNumber">Vergi / TC No</Label><Input id="taxNumber" name="taxNumber" required /></div>
          <div className="space-y-1.5"><Label htmlFor="website">Web Sitesi</Label><Input id="website" name="website" /></div>
          <div className="space-y-1.5"><Label htmlFor="phone">Telefon</Label><Input id="phone" name="phone" required /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="billingAddress">Fatura Adresi</Label><Input id="billingAddress" name="billingAddress" required /></div>
          <div className="space-y-1.5"><Label htmlFor="city">İl</Label><Input id="city" name="city" required /></div>
          <div className="space-y-1.5"><Label htmlFor="district">İlçe</Label><Input id="district" name="district" /></div>
          <div className="space-y-1.5"><Label htmlFor="postalCode">Posta Kodu</Label><Input id="postalCode" name="postalCode" /></div>
          <div className="space-y-1.5"><Label htmlFor="email">Fatura E-postası</Label><Input id="email" name="email" type="email" required /></div>
          <div className="sm:col-span-2 flex justify-end"><Button type="submit">Tamamla ve Başla</Button></div>
        </form>
      </CardContent></Card>
    </div>
  );
}
