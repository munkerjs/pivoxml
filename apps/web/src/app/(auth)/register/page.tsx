import Link from "next/link";
import { getPlatformSettings } from "@velocity/db";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { RegisterForm } from "@/components/auth/RegisterForm";

export default async function RegisterPage() {
  const { registrationOpen } = await getPlatformSettings();
  if (!registrationOpen) {
    return (
      <AuthShell title="Kayıt şu anda kapalı" subtitle="Daha sonra tekrar deneyin.">
        <Button asChild className="w-full"><Link href="/login">Girişe dön</Link></Button>
      </AuthShell>
    );
  }
  return <RegisterForm />;
}
