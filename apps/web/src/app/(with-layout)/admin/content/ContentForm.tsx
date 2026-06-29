"use client";
import React, { useState } from "react";
import type { LegalDocumentRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { RichEditor } from "@/components/ui/RichEditor";
import { saveLegalDocument } from "./actions";

export function ContentForm({ docType, label, doc }: { docType: string; label: string; doc?: LegalDocumentRow }) {
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await saveLegalDocument(fd); }} className="space-y-5">
      <input type="hidden" name="docType" value={docType} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="title">Başlık</Label><Input id="title" name="title" defaultValue={doc?.title ?? label} required /></div>
        <div className="space-y-1.5"><Label htmlFor="version">Versiyon</Label><Input id="version" name="version" defaultValue={doc?.version ?? "1.0"} /></div>
      </div>
      <div className="space-y-1.5">
        <Label>İçerik</Label>
        <RichEditor name="bodyHtml" defaultValue={doc?.bodyHtml ?? ""} />
      </div>
      <div className="flex items-center gap-3">
        <Switch id="isPublished" name="isPublished" defaultChecked={doc?.isPublished ?? false} />
        <Label htmlFor="isPublished">Yayında</Label>
      </div>
      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
