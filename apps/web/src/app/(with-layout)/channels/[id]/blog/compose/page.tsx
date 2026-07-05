import { ContentWizard } from "../wizard/ContentWizard";

export default async function BlogComposePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ post?: string }>;
}) {
  const { id } = await params;
  const { post } = await searchParams;
  const postId = post ? Number(post) : undefined;
  return <ContentWizard channelId={id} postId={Number.isFinite(postId) ? postId : undefined} />;
}
