// Rekabet Analizi — saf gruplama: kabul edilmiş kenarlardan bağlı bileşenler (union-find). Zincir hatası koruması:
// bileşende birbiriyle çelişen (adet/ölçü/renk) üyeler varsa bileşen yalnız güçlü kenarlarla (barkod, model, onay)
// yeniden kurulur; yine çelişki kalırsa "karışık" işaretlenir.
import { conflictOf, type Terms } from "./match";

export interface Edge {
  a: string; b: string; strong: boolean;
  /** Kullanıcının doğrudan bağladığı çift (onay / manuel muadil): adet/renk farkı olsa da çelişki sayılmaz. */
  trusted?: boolean;
}
export interface GroupNode { id: string; supplierId: string; terms: Terms }

function components(ids: string[], edges: Edge[]): string[][] {
  const parent = new Map(ids.map((i) => [i, i]));
  const find = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; let c = x; while (parent.get(c) !== r) { const n = parent.get(c)!; parent.set(c, r); c = n; } return r; };
  for (const e of edges) { if (!parent.has(e.a) || !parent.has(e.b)) continue; const ra = find(e.a), rb = find(e.b); if (ra !== rb) parent.set(ra, rb); }
  const by = new Map<string, string[]>();
  for (const i of ids) { const r = find(i); by.set(r, [...(by.get(r) ?? []), i]); }
  return [...by.values()];
}

function hasConflict(members: string[], nodes: Map<string, GroupNode>, trusted: Set<string>): boolean {
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
    const a = nodes.get(members[i]), b = nodes.get(members[j]);
    const key = members[i] < members[j] ? `${members[i]}|${members[j]}` : `${members[j]}|${members[i]}`;
    if (trusted.has(key)) continue;
    if (a && b && conflictOf(a.terms, b.terms)) return true;
  }
  return false;
}

export interface BuiltGroup { members: string[]; mixed: boolean }

/** En az iki farklı tedarikçiyi içeren gruplar. */
export function buildGroups(nodes: GroupNode[], edges: Edge[]): BuiltGroup[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const trusted = new Set(edges.filter((e) => e.trusted).map((e) => (e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`)));
  const out: BuiltGroup[] = [];
  const multiSupplier = (m: string[]) => new Set(m.map((id) => byId.get(id)?.supplierId)).size >= 2;
  for (const comp of components(nodes.map((n) => n.id), edges)) {
    if (comp.length < 2) continue;
    if (comp.length > 60 || hasConflict(comp, byId, trusted)) {
      // Zayıf kenarları (isim/AI) at, yalnız güçlülerle yeniden böl.
      const set = new Set(comp);
      const strong = edges.filter((e) => e.strong && set.has(e.a) && set.has(e.b));
      for (const sub of components(comp, strong)) {
        if (sub.length >= 2 && multiSupplier(sub)) out.push({ members: sub, mixed: hasConflict(sub, byId, trusted) });
      }
      continue;
    }
    if (multiSupplier(comp)) out.push({ members: comp, mixed: false });
  }
  return out;
}
