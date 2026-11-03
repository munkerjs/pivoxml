// Teslimat kutusu: tarayıcı hesabı (components/product-body/delivery.js) PHP eşiyle (inc/core/Delivery.php) AYNI vakalarla.
// Çalıştırma: node tests/js/delivery.test.mjs (npm test bunu da çağırır). İl tablosu PHP'den okunur (tek kaynak).
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import * as D from '../../theme/pivomart/components/product-body/delivery.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const c = JSON.parse(readFileSync(join(root, 'tests/unit/fixtures/delivery-cases.json'), 'utf8'));
const php = "define('ABSPATH','x');require $argv[1];echo json_encode(Pivomart\\Provinces::LIST);";
const list = JSON.parse(execFileSync('php', ['-r', php, join(root, 'theme/pivomart/inc/core/Provinces.php')], { encoding: 'utf8' }));

let pass = 0, fail = 0;
const eq = (exp, got, msg) => {
	if (isDeepStrictEqual(exp, got)) { pass++; return; }
	fail++;
	console.error(`FAIL [js] ${msg}\n  beklenen: ${JSON.stringify(exp)}\n  gelen:    ${JSON.stringify(got)}`);
};
const trTs = (s) => {
	const [d, t] = s.split(' ');
	const [y, m, g] = d.split('-').map(Number), [h, i] = t.split(':').map(Number);
	return Date.UTC(y, m - 1, g, h, i) / 1000 - 10800;
};

for (const k of c.estimate) {
	const now = trTs(k.now), y = new Date((now + 10800) * 1000).getUTCFullYear();
	if (!c.holidays[y]) throw new Error(`fixture: ${y} tatilleri eksik`);
	const closed = [...c.holidays[y], ...(c.holidays[y + 1] || []), ...(k.extra || [])];
	const got = D.estimate({ now, lead: k.lead, cut: k.cut, ship: k.ship || [1, 2, 3, 4, 5], deliv: k.deliv || [1, 2, 3, 4, 5, 6], closed, transit: k.transit });
	eq(k.expect, got, k.name);
}
for (const k of c.day_label) eq(k.expect, D.dayLabel(k.s, k.today, c.names), 'gün ' + k.s);
for (const k of c.range_label) eq(k.expect, D.rangeLabel(k.a, k.b, c.names), 'aralık ' + k.a);
for (const k of c.left_label) eq(k.expect, D.leftLabel(k.sec, '{saat} sa {dakika} dk', '{dakika} dk'), 'kalan ' + k.sec);
for (const k of c.transit) eq(k.expect, D.transitClass(list, k.from, k.to), `yol ${k.from}→${k.to}`);
for (const k of c.nearest) eq(k.expect, D.nearest(list, k.lat, k.lon), `en yakın ${k.lat},${k.lon}`);
eq('istanbul', D.fold('İSTANBUL'), 'katlama');
eq('sanliurfa', D.fold('Şanlıurfa'), 'katlama 2');

console.log(`js geçen: ${pass}  kalan: ${fail}`);
process.exit(fail ? 1 : 0);
