// Kategori ağacı filtresi (grid "Kategori" alanının yanındaki ağaç seçici). Feed kategorileri birleşik metin gelir:
// "YAPI GEREÇLERİ,Elektrik Ürünleri,Prizler" · "Ev > Mutfak > Bardak" · "A | B". Ayraçlar (, > | » → ›) kırılım
// sayılır; "/" ad içinde geçebildiği için (Kağıt/Karton) ayraç DEĞİL. İstemcideki lib/categoryTree.ts ile AYNI kural.
import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/** Kategori metnini "A>B>C" (küçük harf, ayraç çevresi boşluksuz) biçimine getiren SQL. */
export function normCategorySql(col: AnyPgColumn | SQL): SQL {
  return sql`lower(trim(both '>' from regexp_replace(btrim(coalesce(${col}, '')), '\\s*[>,|»→›]+\\s*', '>', 'g')))`;
}

/** Seçilen ağaç düğümü ("A>B") ve altındaki her şey. Yol en fazla 500 karakter; LIKE kullanılmaz (%/_ kaçışı derdi yok). */
export function categoryPathCond(col: AnyPgColumn | SQL, path: string): SQL | null {
  const p = path.split(">").map((x) => x.trim()).filter(Boolean).join(">").slice(0, 500);
  if (!p) return null;
  const n = normCategorySql(col);
  return sql`(${n} = lower(${p}) or left(${n}, char_length(${p}) + 1) = lower(${p}) || '>')`;
}

export interface CategoryCount { category: string; count: number }
export const CATEGORY_COUNT_LIMIT = 5000;
