"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { MAIL_TEMPLATES } from "@/lib/mail-templates";
import { sendTestEmail } from "./actions";

export function TestEmailForm() {
  const [sending, setSending] = useState(false);
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSending(true);
    const res = await sendTestEmail(new FormData(e.currentTarget));
    setSending(false);
    if (res.ok) toast.success("Test e-postası gönderildi");
    else toast.error(res.error ?? "Gönderilemedi");
  };
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
      <div className="min-w-[220px] flex-1 space-y-1.5">
        <Label htmlFor="to">Test Adresi</Label>
        <Input id="to" name="to" type="email" placeholder="ornek@firma.com" required />
      </div>
      <div className="w-56 space-y-1.5">
        <Label htmlFor="key">Şablon</Label>
        <select id="key" name="key" className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
          {MAIL_TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      </div>
      <Button type="submit" disabled={sending}>{sending ? "Gönderiliyor…" : "Test Gönder"}</Button>
    </form>
  );
}
