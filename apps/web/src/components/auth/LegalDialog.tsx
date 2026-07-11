"use client";
// Kayıt sayfasında yasal metinleri yeni sekme yerine popup (modal) içinde gösterir.
import React from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { fetchLegalDoc, type LegalDocKey } from "./legalActions";

export function LegalLink({ doc, children }: { doc: LegalDocKey; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [data, setData] = React.useState<{ title: string; bodyHtml: string } | null>(null);

  const onOpen = (e: React.MouseEvent) => {
    e.preventDefault();
    setOpen(true);
    if (!data) fetchLegalDoc(doc).then(setData);
  };

  return (
    <>
      <button type="button" onClick={onOpen} className="text-foreground underline-offset-2 hover:underline">{children}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={data?.title ?? "Yükleniyor…"}>
        {data
          ? <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: data.bodyHtml }} />
          : <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>}
      </Modal>
    </>
  );
}
