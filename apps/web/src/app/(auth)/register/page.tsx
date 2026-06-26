import { getPlatformSettings } from "@velocity/db";
import Register from "@/components/auth/Register";

export default async function RegisterPage() {
  const { registrationOpen } = await getPlatformSettings();
  if (!registrationOpen) {
    return (
      <div className="d-flex min-vh-100 align-items-center justify-content-center p-4">
        <div className="text-center">
          <h4>Kayıt şu anda kapalı</h4>
          <p className="text-muted">Daha sonra tekrar deneyin.</p>
          <a href="/login" className="btn btn-primary">Girişe dön</a>
        </div>
      </div>
    );
  }
  return <Register />;
}
