import { LoginPageBody } from "@/components/auth/LoginForm";
import { getSiteBrand } from "@/lib/brand";
import { getCachedSettings } from "@/lib/settings-cache";

export const dynamic = "force-dynamic";

export const metadata = { title: "Giriş" };

export default async function LoginPage() {
  const brand = await getSiteBrand();
  const s = await getCachedSettings().catch(() => null);
  const googleEnabled = !!(s?.googleClientId && s?.googleClientSecretSet);
  return <LoginPageBody brand={brand} googleEnabled={googleEnabled} />;
}
