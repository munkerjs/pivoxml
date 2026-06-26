import { redirect } from "next/navigation";
import { signIn } from "@/auth";

// Next.js 15: searchParams is a Promise and must be awaited.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  async function login(formData: FormData) {
    "use server";
    const email = String(formData.get("email"));
    const password = String(formData.get("password"));
    try {
      await signIn("credentials", { email, password, redirectTo: "/" });
    } catch (e) {
      // Auth.js throws a redirect on success; rethrow it.
      if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
      redirect("/login?error=1");
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center">
      <form action={login} className="flex flex-col gap-3 w-72">
        <h1 className="text-xl font-bold">Velocity — Giriş</h1>
        {error && <p className="text-red-600 text-sm">Geçersiz e-posta veya şifre.</p>}
        <input name="email" type="email" placeholder="E-posta" required className="border rounded px-3 py-2" />
        <input name="password" type="password" placeholder="Şifre" required className="border rounded px-3 py-2" />
        <button type="submit" className="bg-black text-white rounded px-3 py-2">Giriş yap</button>
      </form>
    </main>
  );
}
