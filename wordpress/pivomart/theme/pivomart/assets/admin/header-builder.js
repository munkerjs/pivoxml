/* Pivomart — Header oluşturucu (derlenmez). Veri: window.PMHB. Kullanıcı metinleri textContent ile yazılır. */
(function () {
	'use strict';
	var D = window.PMHB, root = document.getElementById('pm-hb');
	if (!D || !root) return;

	var ROWS = [['top', 'Üst şerit'], ['main', 'Ana satır'], ['bottom', 'Alt satır']];
	var COLS = [['l', 'Sol'], ['c', 'Orta'], ['r', 'Sağ']];
	var BG = [['surface', 'Beyaz'], ['surface2', 'Açık gri'], ['dark', 'Koyu'], ['primary', 'Ana renk'], ['secondary', 'İkincil renk']];
	var T = {}; D.types.forEach(function (t) { T[t.t] = t; });
	var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
	var hb = clone(D.hb), cur = 0, dev = 'd', sel = null, dirty = false, saving = false, drag = null;

	function el(tag, attrs, kids) {
		var e = document.createElement(tag);
		Object.keys(attrs || {}).forEach(function (k) {
			var v = attrs[k];
			if (k === 'text') e.textContent = v;
			else if (k === 'on') Object.keys(v).forEach(function (ev) { e.addEventListener(ev, v[ev]); });
			else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
		});
		(kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
		return e;
	}
	var dash = function (i) { return el('span', { 'class': 'dashicons dashicons-' + i, 'aria-hidden': 'true' }); };
	var btn = function (label, on, cls, title) { return el('button', { type: 'button', 'class': 'button ' + (cls || ''), title: title || null, on: { click: on } }, [label]); };
	var uid = function () { return 'h' + Math.random().toString(36).slice(2, 8); };
	var H = function () { return hb.headers[cur]; };
	var rows = function () { return H()[dev === 'd' ? 'desktop' : 'mobile']; };
	var allowed = function (t) { return T[t] && T[t].d.indexOf(dev) > -1; };
	function mark() { dirty = true; status(); }

	/* ───── Üst araç çubuğu ───── */
	function toolbar() {
		var bar = el('div', { 'class': 'pm-hb-bar' });
		if (hb.headers.length) {
			var pick = el('select', { 'aria-label': 'Düzenlenen header', on: { change: function () { cur = Number(pick.value); sel = null; draw(); } } });
			hb.headers.forEach(function (h, i) { var o = el('option', { value: i }, [h.name]); if (i === cur) o.selected = true; pick.appendChild(o); });
			var name = el('input', { type: 'text', 'class': 'regular-text', value: H().name, 'aria-label': 'Header adı', maxlength: 60, on: { input: function () { H().name = name.value; pick.options[cur].textContent = name.value || '—'; mark(); } } });
			bar.appendChild(el('label', { 'class': 'pm-hb-f' }, [el('span', { text: 'Düzenlenen' }), pick]));
			bar.appendChild(el('label', { 'class': 'pm-hb-f' }, [el('span', { text: 'Adı' }), name]));
		}
		var add = el('select', { 'aria-label': 'Yeni header', on: { change: function () {
			if (!add.value) return;
			var v = add.value === 'empty' ? clone(D.empty) : clone(D.presets[add.value].v);
			hb.headers.push({ id: uid(), name: add.value === 'empty' ? 'Yeni header' : D.presets[add.value].n, sticky: true, desktop: v.desktop, mobile: v.mobile });
			cur = hb.headers.length - 1; sel = null; mark(); draw();
		} } }, [el('option', { value: '' }, ['+ Yeni header…']), el('option', { value: 'empty' }, ['Boş'])]);
		Object.keys(D.presets).forEach(function (k) { add.appendChild(el('option', { value: k }, ['Hazır: ' + D.presets[k].n])); });
		if (hb.headers.length < 8) bar.appendChild(add);
		if (hb.headers.length) {
			bar.appendChild(btn('Çoğalt', function () { if (hb.headers.length >= 8) return; var c = clone(H()); c.id = uid(); c.name = H().name + ' (kopya)'; hb.headers.push(c); cur = hb.headers.length - 1; mark(); draw(); }));
			bar.appendChild(btn('Sil', function () {
				if (!confirm('"' + H().name + '" silinsin mi?')) return;
				if (hb.active === H().id) hb.active = '';
				hb.headers.splice(cur, 1); cur = 0; sel = null; mark(); draw();
			}, 'button-link-delete'));
		}
		var act = el('select', { 'aria-label': 'Sitede kullanılan header', on: { change: function () { hb.active = act.value; mark(); draw(); } } }, [el('option', { value: '' }, ['Klasik (Header ve duyuru ayarı)'])]);
		hb.headers.forEach(function (h) { var o = el('option', { value: h.id }, [h.name]); if (hb.active === h.id) o.selected = true; act.appendChild(o); });
		bar.appendChild(el('span', { 'class': 'pm-hb-sp' }));
		bar.appendChild(el('label', { 'class': 'pm-hb-f pm-hb-f--act' }, [el('span', { text: 'Sitede kullanılan' }), act]));
		return bar;
	}

	/* ───── Satırlar ───── */
	function rowBox(rk, rl) {
		var r = rows()[rk];
		var head = el('div', { 'class': 'pm-hb-row__h' });
		var on = el('input', { type: 'checkbox', on: { change: function () { r.on = on.checked; mark(); draw(); } } }); on.checked = !!r.on;
		head.appendChild(el('label', { 'class': 'pm-hb-row__t' }, [on, el('strong', { text: rl })]));
		var h = el('input', { type: 'number', min: 30, max: 160, step: 2, value: r.h, 'class': 'small-text', 'aria-label': rl + ' yüksekliği', on: { change: function () { r.h = Math.max(30, Math.min(160, Number(h.value) || 50)); h.value = r.h; mark(); } } });
		head.appendChild(el('label', { 'class': 'pm-hb-mini' }, ['Yükseklik ', h, ' px']));
		var bg = el('select', { 'aria-label': rl + ' arka planı', on: { change: function () { r.bg = bg.value; mark(); draw(); } } });
		BG.forEach(function (b) { var o = el('option', { value: b[0] }, [b[1]]); if (r.bg === b[0]) o.selected = true; bg.appendChild(o); });
		head.appendChild(el('label', { 'class': 'pm-hb-mini' }, ['Arka plan ', bg]));
		var bd = el('input', { type: 'checkbox', on: { change: function () { r.border = bd.checked; mark(); } } }); bd.checked = !!r.border;
		head.appendChild(el('label', { 'class': 'pm-hb-mini' }, [bd, ' Alt çizgi']));
		var cols = el('div', { 'class': 'pm-hb-cols' });
		COLS.forEach(function (c) { cols.appendChild(zone(rk, c[0], c[1])); });
		return el('div', { 'class': 'pm-hb-row pm-hb-bg-' + r.bg + (r.on ? '' : ' is-off') }, [head, cols]);
	}

	function zone(rk, ck, cl) {
		var list = rows()[rk][ck];
		var z = el('div', { 'class': 'pm-hb-zone', 'data-r': rk, 'data-c': ck });
		z.appendChild(el('span', { 'class': 'pm-hb-zone__l', text: cl }));
		var items = el('div', { 'class': 'pm-hb-zone__i' });
		list.forEach(function (e, i) { items.appendChild(chip(rk, ck, i, e)); });
		z.appendChild(items);
		var plus = el('select', { 'class': 'pm-hb-plus', 'aria-label': cl + ' bölgesine öğe ekle', on: { change: function () {
			if (!plus.value) return;
			list.push(fresh(plus.value)); sel = { r: rk, c: ck, i: list.length - 1 }; mark(); draw();
		} } }, [el('option', { value: '' }, ['+'])]);
		D.types.forEach(function (t) { if (allowed(t.t)) plus.appendChild(el('option', { value: t.t }, [t.l])); });
		z.appendChild(plus);
		z.addEventListener('dragover', function (e) { if (!drag) return; e.preventDefault(); z.classList.add('is-over'); });
		z.addEventListener('dragleave', function () { z.classList.remove('is-over'); });
		z.addEventListener('drop', function (e) {
			if (!drag) return;
			e.preventDefault(); z.classList.remove('is-over');
			var before = e.target.closest('.pm-hb-chip'), at = before && before.parentNode === items ? Number(before.getAttribute('data-i')) : list.length;
			var item;
			if (drag.from) {
				var src = rows()[drag.from.r][drag.from.c];
				item = src.splice(drag.from.i, 1)[0];
				if (src === list && drag.from.i < at) at--;
			} else { item = fresh(drag.t); }
			list.splice(at, 0, item);
			sel = { r: rk, c: ck, i: at }; drag = null; mark(); draw();
		});
		return z;
	}

	function fresh(t) {
		var o = {};
		(T[t].opts || []).forEach(function (x) { o[x.k] = x.type === 'bool' ? (t === 'account' || t === 'cart') : ''; });
		return { t: t, o: o };
	}

	function chip(rk, ck, i, e) {
		var t = T[e.t] || { l: e.t, i: 'marker' };
		var on = sel && sel.r === rk && sel.c === ck && sel.i === i;
		var c = el('div', { 'class': 'pm-hb-chip' + (on ? ' is-sel' : ''), draggable: 'true', 'data-i': i, role: 'button', tabindex: '0', 'aria-pressed': on ? 'true' : 'false', title: 'Sürükleyin ya da ayarları için tıklayın' }, [
			dash(t.i), el('span', { text: e.t === 'text' && e.o.text ? e.o.text : t.l })
		]);
		var x = el('button', { type: 'button', 'class': 'pm-hb-chip__x', 'aria-label': t.l + ' kaldır', on: { click: function (ev) { ev.stopPropagation(); rows()[rk][ck].splice(i, 1); sel = null; mark(); draw(); } } }, [dash('no-alt')]);
		c.appendChild(x);
		var pick = function () { sel = on ? null : { r: rk, c: ck, i: i }; draw(); };
		c.addEventListener('click', pick);
		c.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } });
		c.addEventListener('dragstart', function (ev) { drag = { from: { r: rk, c: ck, i: i } }; ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', e.t); } catch (er) { /* */ } });
		c.addEventListener('dragend', function () { drag = null; });
		return c;
	}

	/* ───── Öğe paleti ve seçenekler ───── */
	function palette() {
		var p = el('div', { 'class': 'pm-hb-pal' }, [el('p', { 'class': 'pm-hb-pal__t', text: 'Öğeler — bir bölgeye sürükleyin' })]);
		D.types.forEach(function (t) {
			if (!allowed(t.t)) return;
			var c = el('div', { 'class': 'pm-hb-chip pm-hb-chip--pal', draggable: 'true' }, [dash(t.i), el('span', { text: t.l })]);
			c.addEventListener('dragstart', function (ev) { drag = { t: t.t }; ev.dataTransfer.effectAllowed = 'copy'; try { ev.dataTransfer.setData('text/plain', t.t); } catch (er) { /* */ } });
			c.addEventListener('dragend', function () { drag = null; });
			p.appendChild(c);
		});
		return p;
	}

	function options() {
		if (!sel) return null;
		var list = rows()[sel.r][sel.c], e = list[sel.i];
		if (!e) { sel = null; return null; }
		var t = T[e.t], box = el('div', { 'class': 'pm-hb-opts' }, [el('p', { 'class': 'pm-hb-opts__t' }, [dash(t.i), el('strong', { text: t.l })])]);
		if (!t.opts.length) box.appendChild(el('p', { 'class': 'description', text: noteFor(e.t) }));
		t.opts.forEach(function (o) {
			var id = 'pm-hb-o-' + o.k, w;
			if (o.type === 'bool') {
				w = el('input', { type: 'checkbox', id: id, on: { change: function () { e.o[o.k] = w.checked; mark(); } } }); w.checked = !!e.o[o.k];
				box.appendChild(el('label', { 'class': 'pm-hb-mini', 'for': id }, [w, ' ' + o.label]));
			} else {
				w = el('input', { type: o.type === 'url' ? 'url' : 'text', id: id, 'class': 'regular-text', value: e.o[o.k] || '', placeholder: o.type === 'url' ? '/kampanyalar/ ya da https://…' : '', on: { input: function () { e.o[o.k] = w.value; mark(); }, change: function () { draw(); } } });
				box.appendChild(el('label', { 'class': 'pm-hb-f', 'for': id }, [el('span', { text: o.label }), w]));
			}
		});
		if (t.opts.length) { var n = noteFor(e.t); if (n) box.appendChild(el('p', { 'class': 'description', text: n })); }
		box.appendChild(el('div', { 'class': 'pm-hb-opts__b' }, [
			btn('← Sola', function () { if (sel.i > 0) { list.splice(sel.i - 1, 0, list.splice(sel.i, 1)[0]); sel.i--; mark(); draw(); } }),
			btn('Sağa →', function () { if (sel.i < list.length - 1) { list.splice(sel.i + 1, 0, list.splice(sel.i, 1)[0]); sel.i++; mark(); draw(); } }),
			btn('Kaldır', function () { list.splice(sel.i, 1); sel = null; mark(); draw(); }, 'button-link-delete')
		]));
		return box;
	}
	function noteFor(t) {
		return {
			promo: 'Bağlantı ve metin: Header ve duyuru → Neon kampanya düğmesi.',
			topmenu: 'Menü: Görünüm → Menüler → "Üst şerit" konumu.',
			menu: 'Menü: Görünüm → Menüler → "Ana menü" konumu.',
			phone: 'Numara: Mağaza bilgileri → Telefon.',
			social: 'Bağlantılar: Footer stili → Sosyal bağlantılar.',
			compare: 'Yalnız Mağaza modu → Ürün karşılaştırma açıkken görünür.',
			wishlist: 'Favoriler sayfası varsa görünür.',
			burger: 'Soldan açılan kategori/menü çekmecesini açar.'
		}[t] || '';
	}

	/* ───── Çizim, kayıt ───── */
	var stEl, saveBtn;
	function status() {
		if (!stEl) return;
		stEl.textContent = saving ? 'Kaydediliyor…' : dirty ? 'Kaydedilmemiş değişiklikler var' : '';
		stEl.className = 'pm-hb-st' + (dirty ? ' is-dirty' : '');
		saveBtn.disabled = !dirty || saving;
	}
	function draw() {
		root.textContent = '';
		root.appendChild(toolbar());
		if (!hb.headers.length) {
			root.appendChild(el('div', { 'class': 'pm-p-card pm-hb-empty' }, [el('p', { text: 'Henüz header yok. Yukarıdaki "+ Yeni header…" listesinden hazır bir düzenle başlayın (ör. Lider düzeni) ve sonra öğeleri değiştirin.' })]));
		} else {
			var tabs = el('div', { 'class': 'pm-hb-tabs', role: 'tablist' });
			[['d', 'Masaüstü', 'desktop'], ['m', 'Mobil', 'smartphone']].forEach(function (x) {
				tabs.appendChild(el('button', { type: 'button', role: 'tab', 'class': 'pm-hb-tab' + (dev === x[0] ? ' is-on' : ''), 'aria-selected': dev === x[0] ? 'true' : 'false', on: { click: function () { dev = x[0]; sel = null; draw(); } } }, [dash(x[2]), x[1]]));
			});
			if (dev === 'd') {
				var st = el('input', { type: 'checkbox', on: { change: function () { H().sticky = st.checked; mark(); } } }); st.checked = !!H().sticky;
				tabs.appendChild(el('label', { 'class': 'pm-hb-mini pm-hb-sticky' }, [st, ' Kaydırınca sabit kalsın (üst şerit gizlenir)']));
			}
			root.appendChild(tabs);
			var canvas = el('div', { 'class': 'pm-hb-canvas pm-hb-canvas--' + dev });
			ROWS.forEach(function (r) { canvas.appendChild(rowBox(r[0], r[1])); });
			root.appendChild(canvas);
			var o = options();
			root.appendChild(el('div', { 'class': 'pm-hb-side' }, [o, palette()]));
		}
		stEl = el('span', { 'class': 'pm-hb-st', 'aria-live': 'polite' });
		saveBtn = btn('Kaydet', save, 'button-primary');
		var prev = hb.headers.length ? el('a', { 'class': 'button', href: D.site + (D.site.indexOf('?') > -1 ? '&' : '?') + 'pm_hb=' + encodeURIComponent(H().id), target: '_blank', rel: 'noopener', title: 'Kaydettikten sonra bu header\'ı sitede (yalnız size) gösterir' }, ['Önizle ↗']) : null;
		root.appendChild(el('div', { 'class': 'pm-hb-foot' }, [stEl, prev, saveBtn]));
		status();
	}
	function save() {
		saving = true; status();
		var fd = new FormData();
		fd.append('action', 'pm_hb_save'); fd.append('nonce', D.nonce); fd.append('hb', JSON.stringify(hb));
		fetch(D.ajax, { method: 'POST', body: fd, credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (j) {
				saving = false;
				if (!j || !j.success) { alert((j && j.data && j.data.message) || 'Kaydedilemedi.'); status(); return; }
				var id = H() && H().id;
				hb = j.data.hb; dirty = false;
				cur = Math.max(0, hb.headers.findIndex(function (h) { return h.id === id; }));
				draw();
				stEl.textContent = 'Kaydedildi'; stEl.className = 'pm-hb-st is-ok';
			})
			.catch(function () { saving = false; alert('Kaydedilemedi (bağlantı).'); status(); });
	}
	window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
	draw();
})();
