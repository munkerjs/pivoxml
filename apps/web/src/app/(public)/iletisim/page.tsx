import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function ContactPage() {
  return (
    <section className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold tracking-tight">İletişim</h1>
      <p className="mt-2 text-muted-foreground">
        Sorularınız için: <a href="mailto:info@velocity.app" className="text-foreground hover:underline">info@velocity.app</a>
      </p>
      <form className="mt-6 space-y-4" action="#">
        <div className="space-y-1.5">
          <Label htmlFor="name">Ad Soyad</Label>
          <Input id="name" name="name" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">E-posta</Label>
          <Input id="email" type="email" name="email" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="message">Mesaj</Label>
          <textarea id="message" name="message" rows={4} className="w-full rounded-md border border-input bg-transparent p-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
        </div>
        <Button type="submit">Gönder</Button>
        <p className="text-sm text-muted-foreground">Form gönderimi yakında aktifleşecek.</p>
      </form>
    </section>
  );
}
