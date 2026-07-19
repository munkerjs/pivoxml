import { Mail, MessageCircle, Clock } from "lucide-react";
import { getPlatformSettings } from "@velocity/db";
import { ContactForm } from "./ContactForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "İletişim" };

export default async function ContactPage() {
  const s = await getPlatformSettings().catch(() => null);
  const email = s?.contactEmail || null;
  const whatsapp = s?.whatsappNumber || null;

  return (
    <section className="mx-auto max-w-5xl px-4 py-16">
      <div className="mb-10 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">İletişim</h1>
        <p className="mx-auto mt-3 max-w-xl text-muted-foreground">Sorunuz mu var, demo mu istiyorsunuz? Formu doldurun — genellikle aynı iş günü dönüş yaparız.</p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[300px_1fr]">
        <div className="space-y-4">
          {email && (
            <div className="flex items-start gap-3 rounded-xl border bg-card p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Mail className="size-5" /></span>
              <div><div className="text-sm font-semibold">E-posta</div><a href={`mailto:${email}`} className="text-sm text-muted-foreground hover:text-foreground hover:underline">{email}</a></div>
            </div>
          )}
          {whatsapp && (
            <div className="flex items-start gap-3 rounded-xl border bg-card p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600"><MessageCircle className="size-5" /></span>
              <div><div className="text-sm font-semibold">WhatsApp</div><a href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="text-sm text-muted-foreground hover:text-foreground hover:underline">{whatsapp}</a></div>
            </div>
          )}
          <div className="flex items-start gap-3 rounded-xl border bg-card p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Clock className="size-5" /></span>
            <div><div className="text-sm font-semibold">Çalışma Saatleri</div><p className="text-sm text-muted-foreground">Hafta içi 09.00 – 18.00<br />(mesajlar 7/24 alınır)</p></div>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-6 sm:p-8">
          <ContactForm />
        </div>
      </div>
    </section>
  );
}
