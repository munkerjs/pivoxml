import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";

export function Placeholder({ title, desc }: { title: string; desc: string }) {
  return (
    <div>
      <PageHeader title={title} parent="Velocity" parentHref="/dashboard" />
      <Card>
        <CardContent className="py-16 text-center text-muted-foreground">
          {desc}
          <div className="mt-1 text-sm">Bu modül yakında aktifleşecek.</div>
        </CardContent>
      </Card>
    </div>
  );
}
