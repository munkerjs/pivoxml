import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ReviewClient } from "./ReviewClient";

export default function ReviewQueuePage() {
  return (
    <div>
      <div className="mb-4">
        <PageHeader title="İnceleme Kuyruğu" parent="Tedarikçiler" parentHref="/suppliers" />
      </div>
      <Card><CardContent><ReviewClient /></CardContent></Card>
    </div>
  );
}
