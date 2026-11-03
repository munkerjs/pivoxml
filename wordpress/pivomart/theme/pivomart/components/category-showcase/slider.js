/* Kategori slider'ı: sayfa hesabı (saf; script.js ve tests/js/category-slider.test.mjs kullanır).
 * n = öğe sayısı, per = aynı anda görünen öğe. Son sayfa her zaman son "per" öğeyi gösterir (yarım sayfa boşluğu yok). */

/** Sayfa sayısı (en az 1). */
export function pages(n, per) {
	per = Math.max(1, per | 0);
	n = Math.max(0, n | 0);
	return n <= per ? 1 : Math.ceil((n - per) / per) + 1;
}

/** Sayfanın ilk öğesi. */
export function startOf(page, n, per) {
	per = Math.max(1, per | 0);
	return Math.max(0, Math.min(page * per, n - per));
}

/** Kaydırma konumundaki öğeden (idx) sayfa; atEnd = sona dayandı (son sayfa). */
export function pageOf(idx, n, per, atEnd) {
	var total = pages(n, per);
	if (atEnd) return total - 1;
	return Math.max(0, Math.min(total - 1, Math.round(idx / Math.max(1, per | 0))));
}

/** Bir sonraki/önceki sayfa (dir = ±1). loop: sondan başa, baştan sona; değilse uçta kalır. */
export function step(page, dir, total, loop) {
	var t = page + dir;
	if (t < 0) return loop ? total - 1 : 0;
	if (t >= total) return loop ? 0 : total - 1;
	return t;
}
