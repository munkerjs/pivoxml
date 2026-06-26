import { getPlatformSettings } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { saveSettings } from "./actions";

export default async function AdminSettingsPage() {
  const s = await getPlatformSettings();
  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Genel Ayarlar" parent="Yönetim" parentHref="/admin" />
        <form action={saveSettings}>
          <div className="card">
            <div className="card-header"><h5 className="mb-0">Site Kimliği</h5></div>
            <div className="card-body row g-3">
              <div className="col-md-4">
                <label className="form-label">Site Adı</label>
                <input className="form-control" name="siteName" defaultValue={s.siteName} />
              </div>
              <div className="col-md-4">
                <label className="form-label">Logo URL</label>
                <input className="form-control" name="logoUrl" defaultValue={s.logoUrl ?? ""} />
              </div>
              <div className="col-md-4">
                <label className="form-label">İletişim E-postası</label>
                <input className="form-control" name="contactEmail" defaultValue={s.contactEmail ?? ""} />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h5 className="mb-0">Kayıt</h5></div>
            <div className="card-body">
              <div className="form-check form-switch mb-2">
                <input className="form-check-input" type="checkbox" id="registrationOpen" name="registrationOpen" defaultChecked={s.registrationOpen} />
                <label className="form-check-label" htmlFor="registrationOpen">Self-serve kayıt açık</label>
              </div>
              <div className="form-check form-switch">
                <input className="form-check-input" type="checkbox" id="requireEmailVerification" name="requireEmailVerification" defaultChecked={s.requireEmailVerification} />
                <label className="form-check-label" htmlFor="requireEmailVerification">E-posta doğrulaması zorunlu</label>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h5 className="mb-0">Varsayılanlar</h5></div>
            <div className="card-body row g-3">
              <div className="col-md-4">
                <label className="form-label">Dil</label>
                <input className="form-control" name="defaultLocale" defaultValue={s.defaultLocale} />
              </div>
              <div className="col-md-4">
                <label className="form-label">Para Birimi</label>
                <input className="form-control" name="defaultCurrency" defaultValue={s.defaultCurrency} />
              </div>
              <div className="col-md-4">
                <label className="form-label">Kur Kaynağı</label>
                <select className="form-select" name="exchangeRateSource" defaultValue={s.exchangeRateSource}>
                  <option value="tcmb">TCMB</option>
                  <option value="manuel">Manuel</option>
                </select>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h5 className="mb-0">AI &amp; SMTP</h5></div>
            <div className="card-body row g-3">
              <div className="col-md-6">
                <label className="form-label">
                  Anthropic API Anahtarı{" "}
                  {s.anthropicKeySet ? <span className="badge bg-success ms-1">kayıtlı</span> : <span className="badge bg-secondary ms-1">boş</span>}
                </label>
                <input className="form-control" name="anthropicApiKey" type="password" placeholder={s.anthropicKeySet ? "Değiştirmek için yeni anahtar girin" : "sk-..."} />
              </div>
              <div className="col-md-6">
                <label className="form-label">
                  SMTP Şifresi{" "}
                  {s.smtpPassSet ? <span className="badge bg-success ms-1">kayıtlı</span> : <span className="badge bg-secondary ms-1">boş</span>}
                </label>
                <input className="form-control" name="smtpPass" type="password" placeholder={s.smtpPassSet ? "Değiştirmek için yeni şifre girin" : ""} />
              </div>
              <div className="col-md-3"><label className="form-label">SMTP Host</label><input className="form-control" name="smtpHost" defaultValue={s.smtpHost ?? ""} /></div>
              <div className="col-md-3"><label className="form-label">SMTP Port</label><input className="form-control" name="smtpPort" type="number" defaultValue={s.smtpPort ?? ""} /></div>
              <div className="col-md-3"><label className="form-label">SMTP Kullanıcı</label><input className="form-control" name="smtpUser" defaultValue={s.smtpUser ?? ""} /></div>
              <div className="col-md-3"><label className="form-label">Gönderen (From)</label><input className="form-control" name="smtpFrom" defaultValue={s.smtpFrom ?? ""} /></div>
            </div>
          </div>

          <div className="text-end mb-4">
            <button className="btn btn-primary" type="submit">Kaydet</button>
          </div>
        </form>
      </div>
    </div>
  );
}
