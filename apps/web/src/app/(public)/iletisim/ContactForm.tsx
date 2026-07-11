"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Send, CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { sendContactMessage } from "./actions";

export function ContactForm() {
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [f, setF] = React.useState({ name: "", email: "", phone: "", subject: "", message: "", website: "" });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await sendContactMessage(f);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Gönderilemedi"); return; }
    setSent(true);
  };

  if (sent) {
    return (
      <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-8 text-center">
        <CheckCircle2 className="mx-auto mb-3 size-10 text-emerald-600" />
        <h2 className="font-semibold">Mesajınız alındı</h2>
        <p className="mt-1 text-sm text-muted-foreground">En kısa sürede size dönüş yapacağız. Teşekkürler!</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="name">Ad Soyad *</Label><Input id="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></div>
        <div className="space-y-1.5"><Label htmlFor="email">E-posta *</Label><Input id="email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="phone">Telefon</Label><Input id="phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="subject">Konu</Label><Input id="subject" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></div>
      </div>
      {/* Honeypot — insanlar görmez, botlar doldurur */}
      <input type="text" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <div className="space-y-1.5">
        <Label htmlFor="message">Mesaj *</Label>
        <textarea id="message" rows={5} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} required
          className="w-full rounded-md border border-input bg-transparent p-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
      </div>
      <Button type="submit" disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Gönder</Button>
    </form>
  );
}
