// Saf yardımcılar (istemci de import eder): kategori ağacından "Üst › Alt" etiketleri.
export interface CatNode { id: string; parentId: string | null; name: string }

/** id → tam yol etiketi ("Ev ve Mutfak › Fritözler"). Döngüye karşı en çok 10 seviye. */
export function categoryPathLabels(rows: CatNode[]): Map<string, string> {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out = new Map<string, string>();
  for (const r of rows) {
    const parts: string[] = [];
    let cur: CatNode | undefined = r;
    for (let i = 0; cur && i < 10; i++) { parts.unshift(cur.name); cur = cur.parentId ? byId.get(cur.parentId) : undefined; }
    out.set(r.id, parts.join(" › "));
  }
  return out;
}

/** Bir kategorinin kendisi + tüm alt kategorileri (üst seçiminde döngüyü engellemek için). */
export function descendantIds(rows: CatNode[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of rows) if (r.parentId && out.has(r.parentId) && !out.has(r.id)) { out.add(r.id); grew = true; }
  }
  return out;
}
