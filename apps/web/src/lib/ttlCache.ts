// Süreç içi kısa süreli önbellek: her sayfa geçişinde aynı ağır ama sık değişmeyen sorgunun (menü sayacı, liste
// süzgeç seçenekleri) tekrar koşmasını önler. Aynı anahtara eşzamanlı istekler tek sorguyu paylaşır. Kiracı kimliği
// anahtarın parçası olmalı. Hata önbelleğe alınmaz.
type Entry = { at: number; value?: unknown; pending?: Promise<unknown> };
const store = new Map<string, Entry>();
const MAX_KEYS = 2000;

export async function ttlCached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && "value" in hit && now - hit.at < ttlMs) return hit.value as T;
  if (hit?.pending) return hit.pending as Promise<T>;
  const pending = fn().then(
    (value) => { store.set(key, { at: Date.now(), value }); return value; },
    (e) => { store.delete(key); throw e; },
  );
  store.set(key, { at: now, pending, ...(hit && "value" in hit ? { value: hit.value } : {}) });
  if (store.size > MAX_KEYS) store.delete(store.keys().next().value as string);
  return pending;
}

/** Bir kiracının önbellekteki kayıtlarını düşür (ör. kart açma/silme sonrası sayaç hemen tazelensin). */
export function ttlInvalidate(prefix: string): void {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}
