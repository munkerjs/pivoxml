import { ContentWizard } from "../wizard/ContentWizard";
import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Blog Yazısı" };

export default async function BlogComposePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ post?: string }>;
}) {
  const gate = await requireModule("blog"); if (gate) return gate;
  const { id } = await params;
  const { post } = await searchParams;
  const postId = post ? Number(post) : undefined;
  return <ContentWizard channelId={id} postId={Number.isFinite(postId) ? postId : undefined} />;
}
