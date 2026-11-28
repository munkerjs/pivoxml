// AI Görünürlük — kullanıcıya sade Türkçe açıklamalar (saf; istemci de import eder).

/** Ölçüm hata metnini (worker'ın yazdığı) kullanıcının anlayacağı cümleye + ne yapacağına çevirir. */
export function explainRunError(msg: string | null | undefined): { title: string; fix: string } {
  const m = (msg ?? "").toLowerCase();
  if (m.includes("aktif prompt yok") || m.includes("soru yok")) {
    return { title: "Ölçülecek soru yok", fix: "Sayfadaki \"Soru Ekle\" ile en az birkaç soru ekleyin (AI ile otomatik önerebilir) ya da kapalı soruları açın." };
  }
  if (m.includes("tüm sorular kapalı")) return { title: "Tüm sorular kapalı", fix: "Soru listesinde en az bir sorunun anahtarını açın." };
  if (m.includes("402") || m.includes("credits are depleted") || m.includes("billing") || m.includes("insufficient") || m.includes("balance")) {
    const who = m.includes("perplexity") ? "Perplexity" : "Gemini";
    return { title: `${who} hesabınızın kredisi bitmiş`, fix: who === "Gemini"
      ? "Google AI Studio'da (ai.studio → Projeler → Faturalandırma) ön ödemeli krediniz tükenmiş. Bakiye yükleyin ya da Araçlar → Entegrasyonlar'dan başka bir Gemini/Perplexity anahtarı girin, sonra \"Şimdi Çalıştır\"a basın."
      : "Perplexity hesabınızın bakiyesi tükenmiş. Perplexity API ayarlarından kredi yükleyin, sonra \"Şimdi Çalıştır\"a basın." };
  }
  if (m.includes("anahtar")) {
    return { title: "Gemini veya Perplexity anahtarı yok", fix: "Araçlar → Entegrasyonlar'dan bir Gemini (ücretsiz katmanı var) ya da Perplexity API anahtarı ekleyin." };
  }
  if (m.includes("401") || m.includes("403") || m.includes("api key") || m.includes("permission")) {
    return { title: "API anahtarı reddedildi", fix: "Araçlar → Entegrasyonlar'daki Gemini/Perplexity anahtarını kontrol edin; süresi dolmuş ya da yanlış olabilir." };
  }
  if (m.includes("429") || m.includes("quota") || m.includes("kota")) {
    return { title: "Yapay zekâ kotası doldu", fix: "Sağlayıcının günlük/aylık kotası doldu. Biraz sonra \"Şimdi Çalıştır\" ile tekrar deneyin." };
  }
  if (m.includes("tüm sağlayıcı çağrıları başarısız")) {
    return { title: "Yapay zekâ servislerine ulaşılamadı", fix: "Soruların hiçbiri yanıtlanamadı. Anahtarı kontrol edip \"Şimdi Çalıştır\" ile tekrar deneyin; sorun sürerse soru detayındaki hata metnine bakın." };
  }
  return { title: "Ölçüm tamamlanamadı", fix: msg ? `Teknik ayrıntı: ${msg}` : "\"Şimdi Çalıştır\" ile tekrar deneyin." };
}

export interface SetupState { hasTarget: boolean; hasEngineKey: boolean; enabledPrompts: number; hasSuccessRun: boolean }
export interface SetupStep { key: "key" | "target" | "prompts" | "run"; label: string; done: boolean; hint: string }

/** Boş durumda yol gösteren adımlar (sırayla). */
export function setupSteps(s: SetupState): SetupStep[] {
  return [
    { key: "key", label: "Gemini veya Perplexity anahtarı ekleyin", done: s.hasEngineKey, hint: "Araçlar → Entegrasyonlar (ya da Ücretsiz Modeller'deki Google AI Studio bağlantısı — önce o kullanılır). Ölçüm bu servislerin internette arama yapan yanıtlarıyla yapılır." },
    { key: "target", label: "İzlenecek sitenizi seçin", done: s.hasTarget, hint: "Aşağıdan siteyi ve markanızın adını (ör. \"Faks Fotokopi\") girin." },
    { key: "prompts", label: "Müşterilerinizin soracağı soruları ekleyin", done: s.enabledPrompts > 0, hint: "Site eklenince ürün kategorilerinize göre 10 soru otomatik hazırlanır; isterseniz düzenleyin." },
    { key: "run", label: "İlk ölçümü çalıştırın", done: s.hasSuccessRun, hint: "\"Şimdi Çalıştır\" düğmesi. Sonra her hafta kendiliğinden tekrarlanır." },
  ];
}
