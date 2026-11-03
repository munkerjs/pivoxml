/* Teslimat kutusu hesabı (saf) — inc/core/Delivery.php ve inc/core/Provinces.php'nin tarayıcı eşi.
   İki taraf tests/unit/fixtures/delivery-cases.json vakalarıyla birlikte doğrulanır; birini değiştiren ötekini de değiştirir.
   Türkiye saati UTC+3 sabit. Tarihler 'YYYY-MM-DD' metni. Ayrı dosya olarak yüklenmez: product-body/script.js'e paketlenir. */

var OFFSET = 10800;
var DAY = 86400;

var pad = function (n) { return n < 10 ? '0' + n : String(n); };
var ymd = function (t) { var d = new Date(t * 1000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
/* ISO gün no: Pazartesi 1 … Pazar 7 */
var dow = function (t) { var w = new Date(t * 1000).getUTCDay(); return w === 0 ? 7 : w; };

export function ts(s) {
	var p = String(s).split('-').map(Number);
	return Date.UTC(p[0], (p[1] || 1) - 1, p[2] || 1) / 1000;
}

/* o: now (unix sn), lead, cut ('SS:DD' | ''), ship [1-7], deliv [1-7], closed ['YYYY-MM-DD'], transit [min,max] | null */
export function estimate(o) {
	var now = Math.floor(Number(o.now));
	var lead = Math.max(1, Math.floor(Number(o.lead) || 1));
	var ship = (o.ship || []).map(Number), deliv = (o.deliv || []).map(Number);
	var closed = {};
	(o.closed || []).forEach(function (d) { closed[d] = true; });
	var is = function (t, days) { return days.indexOf(dow(t)) > -1 && !closed[ymd(t)]; };
	var next = function (t, days) {
		for (var i = 0; i < 60; i++) { t += DAY; if (is(t, days)) return t; }
		return null;
	};
	var day0 = Math.floor((now + OFFSET) / DAY) * DAY;
	var left = null, d = null;
	var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(o.cut || ''));
	if (m && is(day0, ship)) {
		var cut = day0 + Number(m[1]) * 3600 + Number(m[2]) * 60 - OFFSET;
		if (now < cut) { d = day0; left = cut - now; }
	}
	if (d === null) d = next(day0, ship);
	for (var i = 1; d !== null && i < lead; i++) d = next(d, ship);
	if (d === null) return null;
	var eta = null, t = o.transit;
	if (t && t.length === 2) {
		var min = Math.max(0, Math.floor(Number(t[0]) || 0)), max = Math.max(min, Math.floor(Number(t[1]) || 0));
		var add = function (from, n) { for (var j = 0; from !== null && j < n; j++) from = next(from, deliv); return from; };
		var a = add(d, min), b = add(d, max);
		eta = a !== null && b !== null ? [ymd(a), ymd(b)] : null;
	}
	return { today: ymd(day0), ship: ymd(d), left: left, eta: eta };
}

/* n: { today, tomorrow, days[7], months[12] } */
export function dateLabel(s, n) {
	var t = ts(s), d = new Date(t * 1000);
	return n.days[dow(t) - 1] + ', ' + d.getUTCDate() + ' ' + n.months[d.getUTCMonth()];
}

export function dayLabel(s, today, n) {
	var diff = Math.round((ts(s) - ts(today)) / DAY);
	if (diff === 0) return n.today;
	if (diff === 1) return n.tomorrow;
	return diff > 1 && diff <= 6 ? n.days[dow(ts(s)) - 1] : dateLabel(s, n);
}

export function rangeLabel(a, b, n) {
	if (a === b) return dateLabel(a, n);
	var da = new Date(ts(a) * 1000), db = new Date(ts(b) * 1000);
	var ma = n.months[da.getUTCMonth()], mb = n.months[db.getUTCMonth()];
	return ma === mb ? da.getUTCDate() + '-' + db.getUTCDate() + ' ' + mb : da.getUTCDate() + ' ' + ma + ' - ' + db.getUTCDate() + ' ' + mb;
}

export function leftLabel(sec, tplH, tplM) {
	var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60);
	if (h === 0) return tplM.split('{dakika}').join(String(Math.max(1, m)));
	return tplH.split('{saat}').join(String(h)).split('{dakika}').join(pad(m));
}

/* İller: list = [[ad, bölge, enlem, boylam], …] (plaka sırası). Uzak bölgeler: 5 Doğu, 6 Güneydoğu Anadolu. */
var FAR = [5, 6];
export function transitClass(list, from, to) {
	if (!list[from - 1] || !list[to - 1]) return '';
	if (from === to) return 'same';
	var a = list[from - 1][1], b = list[to - 1][1];
	if (a === b) return 'region';
	return FAR.indexOf(a) > -1 || FAR.indexOf(b) > -1 ? 'far' : 'other';
}

export function nearest(list, lat, lon) {
	var best = 0, min = Infinity, k = Math.cos(lat * Math.PI / 180);
	list.forEach(function (p, i) {
		var dx = (lon - p[3]) * k, dy = lat - p[2], d = dx * dx + dy * dy;
		if (d < min) { min = d; best = i + 1; }
	});
	return best;
}

/* Türkçe küçük harf + aksan katlama (il araması) */
var FOLD = { 'ı': 'i', 'ş': 's', 'ğ': 'g', 'ü': 'u', 'ö': 'o', 'ç': 'c', 'â': 'a', 'î': 'i', 'û': 'u' };
export function fold(s) {
	return String(s == null ? '' : s).toLocaleLowerCase('tr').split('').map(function (c) { return FOLD[c] || c; }).join('');
}
