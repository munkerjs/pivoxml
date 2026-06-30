"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runFeedNow } from "../runActions";

export function RunFeedButton({ feedId }: { feedId: string }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const run = async () => {
    setRunning(true);
    const res = await runFeedNow(feedId);
    setRunning(false);
    if (!res.ok) { toast.error(res.error ?? "Çalıştırma başarısız"); return; }
    toast.success(`Tamamlandı — ${res.inserted} eklendi · ${res.updated} güncellendi · ${res.skipped} atlandı`);
    router.refresh();
  };
  return <Button onClick={run} disabled={running}><Play className="size-4" /> {running ? "Çalışıyor…" : "Şimdi Çalıştır"}</Button>;
}
