import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getCachedSettings } from "@/lib/settings-cache";
import { getSiteBrand } from "@/lib/brand";

export const metadata = { title: "Kayıt Ol" };

export default async function RegisterPage() {
  const { registrationOpen } = await getCachedSettings();
  const brand = await getSiteBrand();
  if (!registrationOpen) {
    return (
      <AuthShell title="Kayıt şu anda kapalı" subtitle="Daha sonra tekrar deneyin.">
        <Button asChild className="w-full"><Link href="/login">Girişe dön</Link></Button>
      </AuthShell>
    );
  }
  return <RegisterForm brand={brand} />;
}
