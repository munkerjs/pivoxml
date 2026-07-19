import { getPublishedLegalDocument } from "@velocity/db";
import { CompanyInfoBlock } from "@/components/legal/CompanyInfoBlock";

export const dynamic = "force-dynamic";

export const metadata = { title: "KVKK Aydınlatma Metni" };

export default async function KvkkPage() {
  const doc = await getPublishedLegalDocument("kvkk");
  return (
    <section className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">{doc?.title ?? "KVKK Aydınlatma Metni"}</h1>
      {doc ? (
        <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: doc.bodyHtml }} />
      ) : (
        <p className="text-muted-foreground">Bu metin henüz yayınlanmadı.</p>
      )}
      <CompanyInfoBlock />
    </section>
  );
}
