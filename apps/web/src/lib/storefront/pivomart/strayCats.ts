// AI Mağaza Kurucu — kurucu seçiminin DIŞINDA kalıp sitede yayında olan ürünler (önceki tur / elle yayın) PivoXML kategori
// YOLUYLA ("A,B,C") düz kategoriye düşmüş olabilir. Bu saf yardımcı yolu kurulan ağacın düğümüne eşler: yolun SON adı düğüm
// adıyla aynı olmalı; aynı adlı birden çok düğümde üst düğüm adları yolda geçen kazanır. Eşleşmezse null (ürüne dokunulmaz).
import type { CategoryNode } from "../types";

const norm = (s: string) => s.trim().toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");

/** "A,B,C" / "A > B > C" / "A/B/C" → ["a","b","c"] (boşlar atılır). */
export function pathSegments(path: string): string[] {
  return path.split(/\s*(?:,|>|\/|\|)\s*/).map(norm).filter(Boolean);
}

export function matchTreeNode(path: string, nodes: CategoryNode[]): string | null {
  const segs = pathSegments(path);
  const last = segs[segs.length - 1];
  if (!last) return null;
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const inPath = new Set(segs.slice(0, -1));
  let best: { key: string; score: number } | null = null;
  for (const n of nodes) {
    if (norm(n.name) !== last) continue;
    let score = 0;
    for (let p = n.parentKey ? byKey.get(n.parentKey) : undefined, guard = 0; p && guard < 10; p = p.parentKey ? byKey.get(p.parentKey) : undefined, guard++) {
      if (inPath.has(norm(p.name))) score++;
    }
    if (!best || score > best.score) best = { key: n.key, score };
  }
  return best?.key ?? null;
}
