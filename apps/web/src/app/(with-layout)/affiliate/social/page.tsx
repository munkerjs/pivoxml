import PageHeader from "@/components/layout/PageHeader";
import { getSocialAppView, listSocialAccounts, listSocialPosts } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { appBase } from "@/lib/affiliate/publish";
import { SocialManager } from "./SocialManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sosyal Medya" };

export default async function SocialPage({ searchParams }: { searchParams: Promise<{ sonuc?: string }> }) {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) return null;
  const [{ sonuc }, app, accounts, posts] = await Promise.all([searchParams, getSocialAppView(tid, "pinterest"), listSocialAccounts(tid), listSocialPosts(tid)]);
  const base = appBase();
  return (
    <div>
      <PageHeader title="Sosyal Medya" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Hesaplarınızı bağlayın; Otopilot yayınladığı blog yazılarını seçtiğiniz panoya kendisi göndersin. Hesap otomasyonu kurarken atanır; pano seçmezseniz Otopilot konuya göre kendi panolarını açar. Mevcut pano ve pinleri değiştirmez, silmez.
      </p>
      <SocialManager app={app} accounts={accounts} posts={posts} redirectUri={base ? `${base}/api/oauth/pinterest/callback` : null} result={sonuc ?? null} />
    </div>
  );
}
