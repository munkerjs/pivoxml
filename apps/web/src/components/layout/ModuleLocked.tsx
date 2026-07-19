import Link from "next/link";
import { Lock } from "lucide-react";

/** Paket kapsamı dışı bir modüle girildiğinde gösterilen kilit ekranı (yükseltme çağrısıyla). */
export function ModuleLocked({ moduleLabel }: { moduleLabel: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="max-w-md rounded-xl border border-amber-500/30 bg-amber-500/5 p-8 text-center">
        <Lock className="mx-auto mb-3 size-8 text-amber-600" />
        <h1 className="mb-2 text-lg font-semibold">{moduleLabel} paketinizde yok</h1>
        <p className="text-sm text-muted-foreground">
          Bu özellik mevcut aboneliğinize dahil değil. Kullanmaya başlamak için paketinizi yükseltin.
        </p>
        <Link
          href="/settings?tab=abonelik"
          className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Paketi Yükselt
        </Link>
      </div>
    </div>
  );
}
