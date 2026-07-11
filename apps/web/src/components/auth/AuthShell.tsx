import Link from "next/link";
import { Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export function AuthShell({ title, subtitle, children, brand }: { title: string; subtitle?: string; children: React.ReactNode; brand?: { name: string; logoUrl: string | null } }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex items-center justify-center gap-2">
          {brand?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.logoUrl} alt={brand.name} className="h-9 max-w-44 object-contain" />
          ) : (
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Zap className="size-5" />
            </span>
          )}
          <span className="text-xl font-bold tracking-tight">{brand?.name ?? "Velocity"}</span>
        </Link>
        <Card>
          <CardContent className="p-6">
            <div className="mb-6 text-center">
              <h1 className="text-lg font-semibold">{title}</h1>
              {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
            </div>
            {children}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
