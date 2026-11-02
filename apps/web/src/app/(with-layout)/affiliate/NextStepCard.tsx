import { Card, CardContent } from "@/components/ui/card";

/** Henüz geliştirilmemiş Affiliate bölümleri: ne yapılacağını anlatan kart. */
export function NextStepCard({ items }: { items: string[] }) {
  return (
    <Card>
      <CardContent className="space-y-3 py-5">
        <p className="text-sm font-semibold">Bu bölüm sıradaki geliştirme adımında açılacak</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{items.map((i) => <li key={i}>{i}</li>)}</ul>
      </CardContent>
    </Card>
  );
}
