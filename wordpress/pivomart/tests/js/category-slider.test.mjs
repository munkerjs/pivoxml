// Kategori slider'ı sayfa hesabı (components/category-showcase/slider.js). Çalıştırma: node tests/js/category-slider.test.mjs
import { isDeepStrictEqual } from 'node:util';
import { pages, startOf, pageOf, step } from '../../theme/pivomart/components/category-showcase/slider.js';

let pass = 0, fail = 0;
const eq = (exp, got, msg) => {
	if (isDeepStrictEqual(exp, got)) { pass++; return; }
	fail++;
	console.error(`FAIL [js] ${msg}\n  beklenen: ${JSON.stringify(exp)}\n  gelen:    ${JSON.stringify(got)}`);
};

eq(1, pages(0, 6), 'boş liste tek sayfa');
eq(1, pages(4, 6), 'sığıyorsa tek sayfa');
eq(1, pages(6, 6), 'tam sığıyorsa tek sayfa');
eq(2, pages(12, 6), '12 öğe / 6');
eq(3, pages(13, 6), '13 öğe / 6 → son sayfa son 6 öğe');
eq(12, pages(12, 1), 'telefonda tek tek');
eq(10, pages(10, 0), 'görünen 0 ölçülürse en az 1 sayılır');

eq([0, 6, 7], [0, 1, 2].map((p) => startOf(p, 13, 6)), 'sayfa başları (son sayfa yarım kalmaz)');
eq(0, startOf(0, 3, 6), 'sığan listede 0');

eq(0, pageOf(0, 13, 6, false), 'başta');
eq(1, pageOf(6, 13, 6, false), 'ikinci sayfa');
eq(2, pageOf(6, 13, 6, true), 'sona dayandıysa son sayfa');
eq(1, pageOf(4, 13, 6, false), 'yarı kaydırılmış → en yakın sayfa');

eq(1, step(0, 1, 3, false), 'ileri');
eq(2, step(2, 1, 3, false), 'döngüsüz sonda kalır');
eq(0, step(2, 1, 3, true), 'döngüde başa');
eq(0, step(0, -1, 3, false), 'döngüsüz başta kalır');
eq(2, step(0, -1, 3, true), 'döngüde baştan sona');

console.log(`js(slider) geçen: ${pass}  kalan: ${fail}`);
process.exit(fail ? 1 : 0);
