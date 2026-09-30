const failures = {
  plan: "Asistan veri sorgusunu hazırlayamadı. Bu bir API anahtarı hatası değildir; mesajınızı yeniden deneyin.",
  truncated:
    "Modelin yanıtı çıktı sınırında kesildi. Daha kısa bir yanıt isteyin veya başka model seçin.",
  quota: "Aylık AI istek kotası doldu. Yeni çağrı yapılmadı.",
  lease: "Yanıt için ayrılan süre doldu. Mesajınızı yeniden deneyin.",
  empty:
    "Model boş yanıt verdi. Mesajınızı yeniden deneyin veya başka model seçin.",
  unknown:
    "Yanıt tamamlanamadı. Lütfen yeniden deneyin; sürerse başka model seçin.",
};
export const assistantFailureMessages = Object.values(failures);
/** Sağlayıcı hata gövdelerini ve sorgu metnini kullanıcıya/loglara sızdırma. */
export function classifyAssistantFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const code =
    message ===
    "Asistan sorguyu hazırlayamadı. Sorunuzu daha açık yazarak tekrar deneyin."
      ? "plan"
      : message === "AI çıktısı token sınırında kesildi; içerik kaydedilmedi."
        ? "truncated"
        : message === failures.quota
          ? "quota"
          : message === "Sohbet isteğinin süresi doldu."
            ? "lease"
            : message === "Asistan boş yanıt verdi. Tekrar deneyin."
              ? "empty"
              : "unknown";
  return { code, message: failures[code] };
}
