import { PageSkeleton } from "@/components/layout/PageSkeleton";

// Panel sayfası sunucuda hazırlanırken içerik alanı anında iskelete döner (kabuk yerinde kalır).
export default function Loading() {
  return <PageSkeleton />;
}
