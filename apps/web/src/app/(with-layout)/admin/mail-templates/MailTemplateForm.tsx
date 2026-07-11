"use client";
import React, { useState } from "react";
import type { MailTemplateRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { RichEditor } from "@/components/ui/RichEditor";
import { saveMailTemplate } from "./actions";

export function MailTemplateForm({ keyName, defaultSubject, defaultHtml, tpl }: { keyName: string; defaultSubject: string; defaultHtml?: string; tpl?: MailTemplateRow }) {
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await saveMailTemplate(fd); }} className="space-y-5">
      <input type="hidden" name="key" value={keyName} />
      <div className="space-y-1.5"><Label htmlFor="subject">Konu</Label><Input id="subject" name="subject" defaultValue={tpl?.subject ?? defaultSubject} /></div>
      <div className="space-y-1.5">
        <Label>İçerik</Label>
        <RichEditor name="bodyHtml" defaultValue={tpl?.bodyHtml?.trim() ? tpl.bodyHtml : (defaultHtml ?? "")} />
      </div>
      <div className="flex items-center gap-3"><Switch id="isActive" name="isActive" defaultChecked={tpl?.isActive ?? true} /><Label htmlFor="isActive">Aktif</Label></div>
      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
