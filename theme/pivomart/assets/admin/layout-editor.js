/* Pivomart → Sayfa düzenleri: form tabanlı düzen düzenleyici.
 * Veri: window.PMLE { layout, comps, terms, menus, icons, imgs, sources }. Kayıtta #pm-le-json doldurulur
 * (sunucuda Layout::validate + çizimde Schema ile temizlenir). Ham JSON elle değiştirilirse o kaydedilir. */
(function () {
	'use strict';
	var D = window.PMLE, root = document.getElementById('pm-le');
	if (!D || !root) return;
	var state = JSON.parse(JSON.stringify(D.layout || {}));
	state.schema = 1;
	state.sections = Array.isArray(state.sections) ? state.sections : [];
	var open = {}, rawDirty = false, raw = document.getElementById('pm-le-json');
	raw.addEventListener('input', function () { rawDirty = true; });
	document.getElementById('pm-le-form').addEventListener('submit', function () {
		if (!rawDirty) raw.value = JSON.stringify(state);
	});

	function el(tag, attrs, kids) {
		var e = document.createElement(tag);
		Object.keys(attrs || {}).forEach(function (k) {
			if (k === 'text') e.textContent = attrs[k];
			else if (k === 'on') Object.keys(attrs.on).forEach(function (ev) { e.addEventListener(ev, attrs.on[ev]); });
			else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
		});
		(kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
		return e;
	}
	function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
	function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
	function select(opts, cur, onchange, cls) {
		var s = el('select', { 'class': cls || '' });
		opts.forEach(function (o) {
			var v = Array.isArray(o) ? o[0] : (o && typeof o === 'object' ? o.value : o);
			var l = Array.isArray(o) ? o[1] : (o && typeof o === 'object' ? (o.label || o.title || o.value) : o);
			var op = el('option', { value: String(v), text: String(l) });
			if (String(v) === String(cur)) op.selected = true;
			s.appendChild(op);
		});
		s.addEventListener('change', function () { onchange(s.value); });
		return s;
	}
	function btn(label, title, fn, cls) {
		return el('button', { type: 'button', 'class': 'button ' + (cls || ''), title: title, 'aria-label': title, on: { click: fn } }, [label]);
	}
	/* Uzun kategori/marka listesi: üstte arama kutusu, yazdıkça seçenekler daralır (Türkçe büyük/küçük harf duyarsız). */
	function norm(t) { return String(t).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i'); }
	function termSelect(list, cur, onchange) {
		var all = [[0, '— Seçilmedi —']].concat(list || []);
		var s = select(all, cur, onchange, 'pm-le-term');
		var q = el('input', { type: 'search', placeholder: 'Kategori ara…', 'class': 'pm-le-q', 'aria-label': 'Listede ara' });
		q.addEventListener('input', function () {
			var n = norm(q.value.trim()), keep = s.value;
			s.innerHTML = '';
			all.forEach(function (o, i) {
				if (i && n && norm(o[1]).indexOf(n) === -1 && String(o[0]) !== String(keep)) return;
				var op = el('option', { value: String(o[0]), text: String(o[1]) });
				if (String(o[0]) === String(keep)) op.selected = true;
				s.appendChild(op);
			});
			// Tek eşleşme varsa doğrudan seç (seçili olan + boş seçenek dışında).
			var hits = [].filter.call(s.options, function (op) { return op.value !== '0' && op.value !== String(keep); });
			if (n && hits.length === 1) { s.value = hits[0].value; onchange(s.value); }
		});
		return el('div', { 'class': 'pm-le-search' }, [q, s]);
	}
	/* Elle ürün seçimi: ada göre ara (WooCommerce Store API — yalnız yayımlanmış ürünler), sıralı çipler. */
	function productPicker(v) {
		v.ids = Array.isArray(v.ids) ? v.ids.map(Number).filter(Boolean) : [];
		var D2 = D.prods || (D.prods = {});
		var wrap = el('div', { 'class': 'pm-le-pp' });
		var chips = el('ol', { 'class': 'pm-le-pp__chips' });
		var q = el('input', { type: 'search', placeholder: 'Ürün adı ya da kodu yazın…', 'class': 'regular-text', 'aria-label': 'Ürün ara' });
		var res = el('ul', { 'class': 'pm-le-pp__res', hidden: true });
		function chipsPaint() {
			chips.innerHTML = '';
			if (!v.ids.length) chips.appendChild(el('li', { 'class': 'pm-le-pp__empty', text: 'Henüz ürün seçilmedi.' }));
			v.ids.forEach(function (id, i) {
				var d = D2[id] || ['#' + id, '', true];
				chips.appendChild(el('li', { 'class': 'pm-le-pp__chip' + (d[2] ? '' : ' is-out') }, [
					d[1] ? el('img', { src: d[1], alt: '' }) : null,
					el('span', { text: d[0] + (d[2] ? '' : ' — stokta yok (gösterilmez)') }),
					btn('↑', 'Yukarı taşı', function () { if (i) { v.ids.splice(i - 1, 0, v.ids.splice(i, 1)[0]); chipsPaint(); } }),
					btn('↓', 'Aşağı taşı', function () { if (i < v.ids.length - 1) { v.ids.splice(i + 1, 0, v.ids.splice(i, 1)[0]); chipsPaint(); } }),
					btn('×', 'Kaldır', function () { v.ids.splice(i, 1); chipsPaint(); }, 'button-link-delete')
				]));
			});
		}
		var t, seq = 0;
		q.addEventListener('input', function () {
			clearTimeout(t);
			var term = q.value.trim();
			if (term.length < 2) { res.hidden = true; return; }
			t = setTimeout(function () {
				var my = ++seq;
				res.hidden = false; res.innerHTML = ''; res.appendChild(el('li', { text: 'Aranıyor…' }));
				fetch(D.search + (D.search.indexOf('?') > -1 ? '&' : '?') + 'per_page=12&search=' + encodeURIComponent(term), { credentials: 'same-origin' })
					.then(function (r) { return r.json(); })
					.then(function (list) {
						if (my !== seq) return;
						res.innerHTML = '';
						if (!Array.isArray(list) || !list.length) { res.appendChild(el('li', { text: 'Sonuç yok.' })); return; }
						list.forEach(function (p) {
							var name = el('span', {}); name.innerHTML = p.name; // Store API adı HTML-kaçışlı döner → metne çevir.
							var label = name.textContent;
							var thumb = p.images && p.images[0] ? (p.images[0].thumbnail || p.images[0].src) : '';
							var ok = !!p.is_in_stock && !(p.stock_availability && /out|tukendi/i.test(p.stock_availability.class || ''));
							var b = el('button', { type: 'button', 'class': 'pm-le-pp__hit', disabled: !ok || v.ids.indexOf(p.id) > -1 }, [
								thumb ? el('img', { src: thumb, alt: '' }) : null,
								el('span', { text: label + (p.sku ? ' · ' + p.sku : '') + (ok ? '' : ' — stokta yok') })
							]);
							b.addEventListener('click', function () {
								D2[p.id] = [label, thumb, ok]; v.ids.push(p.id); chipsPaint(); b.disabled = true;
							});
							res.appendChild(el('li', {}, [b]));
						});
					})
					.catch(function () { if (my === seq) { res.innerHTML = ''; res.appendChild(el('li', { text: 'Arama yapılamadı.' })); } });
			}, 300);
		});
		chipsPaint();
		wrap.appendChild(chips);
		wrap.appendChild(q);
		wrap.appendChild(res);
		return wrap;
	}
	function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; render(); }
	function def(f) {
		if (f.default !== undefined) return clone(f.default);
		return { text: '', textarea: '', richtext: '', number: 0, toggle: false, select: '', color: '', image: 0, link: { url: '', label: '', new_tab: false }, icon: '', menu: 0, term: 0, product_source: { type: 'latest', limit: 8 }, repeater: [] }[f.type];
	}

	/* ───── Alan çizimleri ───── */
	function field(f, obj, key) {
		if (obj[key] === undefined) obj[key] = def(f);
		var v = obj[key], set = function (nv) { obj[key] = nv; };
		var box = el('div', { 'class': 'pm-le-f pm-le-f--' + f.type });
		box.appendChild(el('label', { 'class': 'pm-le-f__l', text: f.label || key }));
		var w;
		switch (f.type) {
			case 'textarea':
			case 'richtext':
				w = el('textarea', { rows: f.type === 'richtext' ? 5 : 3, 'class': 'large-text' });
				w.value = v || ''; w.addEventListener('input', function () { set(w.value); });
				if (f.type === 'richtext') box.appendChild(el('p', { 'class': 'description', text: 'Basit HTML kullanılabilir (<p>, <strong>, <a>, <ul>…).' }));
				break;
			case 'number':
				w = el('input', { type: 'number', min: f.min, max: f.max, style: 'width:110px' });
				w.value = v; w.addEventListener('input', function () { set(w.value === '' ? '' : Number(w.value)); });
				break;
			case 'toggle':
				w = el('input', { type: 'checkbox' }); w.checked = !!v;
				w.addEventListener('change', function () { set(w.checked); });
				break;
			case 'select':
				w = select([['', '— Varsayılan —']].concat(f.options || []), v, set);
				break;
			case 'icon':
				w = select([['', '— Yok —']].concat(D.icons.map(function (n) { return [n, n]; })), v, set);
				break;
			case 'menu':
				w = select([[0, '— Seçilmedi —']].concat(D.menus), v, function (x) { set(Number(x)); });
				break;
			case 'term':
				w = termSelect(D.terms[f.taxonomy || 'product_cat'] || [], v, function (x) { set(Number(x)); });
				break;
			case 'image':
				w = image(v, set);
				break;
			case 'link':
				v = v && typeof v === 'object' ? v : { url: typeof v === 'string' ? v : '', label: '', new_tab: false }; set(v);
				var u = el('input', { type: 'text', placeholder: '/kategori/... ya da https://...', 'class': 'regular-text' }); u.value = v.url || '';
				u.addEventListener('input', function () { v.url = u.value; });
				var nt = el('input', { type: 'checkbox' }); nt.checked = !!v.new_tab; nt.addEventListener('change', function () { v.new_tab = nt.checked; });
				w = el('div', { 'class': 'pm-le-row' }, [u, el('label', {}, [nt, ' Yeni sekmede aç'])]);
				break;
			case 'product_source':
				w = source(v && typeof v === 'object' ? v : def(f), set);
				break;
			case 'repeater':
				w = repeater(f, Array.isArray(v) ? v : (set([]), obj[key]));
				break;
			case 'color':
				w = el('input', { type: 'text', placeholder: 'surface2, primary ya da #ffffff', style: 'width:220px' }); w.value = v || '';
				w.addEventListener('input', function () { set(w.value); });
				break;
			default:
				w = el('input', { type: 'text', 'class': 'regular-text' }); w.value = v == null ? '' : v;
				w.addEventListener('input', function () { set(w.value); });
		}
		box.appendChild(w);
		return box;
	}

	function image(id, set) {
		var wrap = el('div', { 'class': 'pm-le-img' });
		function paint(nid, url) {
			wrap.innerHTML = '';
			if (nid && (url || D.imgs[nid])) wrap.appendChild(el('img', { src: url || D.imgs[nid], alt: '' }));
			else if (nid) wrap.appendChild(el('span', { 'class': 'pm-le-img__id', text: '#' + nid }));
			wrap.appendChild(btn(nid ? 'Değiştir' : 'Görsel seç', 'Medya kütüphanesinden görsel seç', function () {
				var fr = wp.media({ title: 'Görsel seç', library: { type: 'image' }, multiple: false, button: { text: 'Bu görseli kullan' } });
				fr.on('select', function () {
					var a = fr.state().get('selection').first().toJSON();
					var thumb = a.sizes && (a.sizes.thumbnail || a.sizes.medium) ? (a.sizes.thumbnail || a.sizes.medium).url : a.url;
					D.imgs[a.id] = thumb; set(a.id); paint(a.id, thumb);
				});
				fr.open();
			}));
			if (nid) wrap.appendChild(btn('Kaldır', 'Görseli kaldır', function () { set(0); paint(0); }, 'button-link-delete'));
		}
		paint(Number(id) || 0);
		return wrap;
	}

	function source(v, set) {
		set(v);
		var wrap = el('div', { 'class': 'pm-le-src' });
		function paint() {
			wrap.innerHTML = '';
			var types = Object.keys(D.sources).map(function (k) { return [k, D.sources[k]]; });
			wrap.appendChild(select(types, v.type, function (x) { v.type = x; v.term = 0; paint(); }));
			if (v.type === 'category' || v.type === 'brand') {
				var tax = v.type === 'category' ? 'product_cat' : 'product_brand';
				wrap.appendChild(termSelect(D.terms[tax] || [], v.term || 0, function (x) { v.term = Number(x); }));
			}
			if (v.type === 'ids') {
				wrap.appendChild(productPicker(v));
			}
			var lim = el('input', { type: 'number', min: 1, max: 24, style: 'width:80px', title: 'En fazla ürün' }); lim.value = v.limit || 8;
			lim.addEventListener('input', function () { v.limit = Number(lim.value) || 8; });
			wrap.appendChild(el('label', {}, ['En fazla ', lim]));
		}
		paint();
		return wrap;
	}

	function repeater(f, rows) {
		var wrap = el('div', { 'class': 'pm-le-rep' });
		function paint() {
			wrap.innerHTML = '';
			rows.forEach(function (row, i) {
				var head = el('div', { 'class': 'pm-le-rep__h' }, [
					el('strong', { text: (i + 1) + '.' }),
					btn('↑', 'Yukarı', function () { var j = i - 1; if (j >= 0) { rows.splice(j, 0, rows.splice(i, 1)[0]); paint(); } }),
					btn('↓', 'Aşağı', function () { if (i + 1 < rows.length) { rows.splice(i + 1, 0, rows.splice(i, 1)[0]); paint(); } }),
					btn('Sil', 'Bu satırı sil', function () { rows.splice(i, 1); paint(); }, 'button-link-delete')
				]);
				var body = el('div', { 'class': 'pm-le-rep__b' });
				(f.fields || []).forEach(function (sf) { body.appendChild(field(sf, row, sf.key)); });
				wrap.appendChild(el('div', { 'class': 'pm-le-rep__row' }, [head, body]));
			});
			if (!f.max || rows.length < f.max) {
				wrap.appendChild(btn('+ Satır ekle', 'Yeni satır ekle', function () { var r = {}; (f.fields || []).forEach(function (sf) { r[sf.key] = def(sf); }); rows.push(r); paint(); }));
			}
		}
		paint();
		return wrap;
	}

	/* ───── Bölüm ve bileşen ───── */
	var BG = [['', 'Yok'], ['surface2', 'Açık gri'], ['primary', 'Ana renk'], ['secondary', 'İkincil renk'], ['dark', 'Koyu'], ['darker', 'Daha koyu']];
	var SP = [['none', 'Yok'], ['sm', 'Az'], ['md', 'Orta'], ['lg', 'Çok']];
	var CT = [['boxed', 'Kutulu (sayfa genişliği)'], ['wide', 'Geniş'], ['full', 'Tam genişlik']];
	var SPAN = [[12, 'Tam'], [9, '3/4'], [8, '2/3'], [6, 'Yarım'], [4, '1/3'], [3, '1/4']];

	function item(sec, it, i) {
		var c = D.comps[it.c];
		it.p = it.p && typeof it.p === 'object' && !Array.isArray(it.p) ? it.p : {};
		it.span = it.span || { lg: 12, md: 12, sm: 12 };
		it.hide = it.hide || {};
		var key = 'i:' + it.id;
		var d = el('details', { 'class': 'pm-le-item', open: open[key] ? true : false });
		d.addEventListener('toggle', function () { open[key] = d.open; });
		var sum = el('summary', {}, [el('strong', { text: c ? c.title : it.c }), it.p.title ? el('span', { 'class': 'pm-le-sub', text: ' · ' + it.p.title }) : null]);
		d.appendChild(sum);
		if (!c) { d.appendChild(el('p', { text: 'Bu bileşen artık yok; kaldırabilirsiniz.' })); }
		var tools = el('div', { 'class': 'pm-le-tools' }, [
			c ? el('label', {}, ['Görünüm ', select(c.variants.map(function (v) { return [v.id, v.title]; }), it.v, function (x) { it.v = x; })]) : null,
			el('label', {}, ['Genişlik: masaüstü ', select(SPAN, it.span.lg, function (x) { it.span.lg = Number(x); })]),
			el('label', {}, [' tablet ', select(SPAN, it.span.md, function (x) { it.span.md = Number(x); })]),
			el('label', {}, [' telefon ', select(SPAN, it.span.sm, function (x) { it.span.sm = Number(x); })]),
			hide(it.hide),
			el('span', { 'class': 'pm-le-push' }),
			btn('↑', 'Yukarı taşı', function () { move(sec.items, i, -1); }),
			btn('↓', 'Aşağı taşı', function () { move(sec.items, i, 1); }),
			btn('Kaldır', 'Bu bileşeni kaldır', function () { if (confirm('Bu bileşen kaldırılsın mı?')) { sec.items.splice(i, 1); render(); } }, 'button-link-delete')
		]);
		d.appendChild(tools);
		if (c) {
			var fs = el('div', { 'class': 'pm-le-fields' });
			c.fields.forEach(function (f) { fs.appendChild(field(f, it.p, f.key)); });
			d.appendChild(fs);
		}
		return d;
	}
	function hide(h) {
		var w = el('span', { 'class': 'pm-le-hide' }, ['Gizle: ']);
		[['lg', 'masaüstü'], ['md', 'tablet'], ['sm', 'telefon']].forEach(function (b) {
			var cb = el('input', { type: 'checkbox' }); cb.checked = !!h[b[0]];
			cb.addEventListener('change', function () { if (cb.checked) h[b[0]] = true; else delete h[b[0]]; });
			w.appendChild(el('label', {}, [cb, ' ' + b[1] + ' ']));
		});
		return w;
	}
	function section(sec, i) {
		sec.settings = sec.settings || {};
		sec.settings.pad = sec.settings.pad || { t: 'md', b: 'md' };
		sec.settings.hide = sec.settings.hide || {};
		sec.items = Array.isArray(sec.items) ? sec.items : [];
		var key = 's:' + sec.id;
		var names = sec.items.map(function (it) { var c = D.comps[it.c]; return (c ? c.title : it.c) + (it.p && it.p.title ? ' (' + it.p.title + ')' : ''); }).join(', ');
		var d = el('details', { 'class': 'pm-le-sec', open: open[key] ? true : false });
		d.addEventListener('toggle', function () { open[key] = d.open; });
		d.appendChild(el('summary', {}, [el('strong', { text: 'Bölüm ' + (i + 1) }), el('span', { 'class': 'pm-le-sub', text: names ? ' — ' + names : ' — boş' })]));
		var st = sec.settings;
		d.appendChild(el('div', { 'class': 'pm-le-tools' }, [
			el('label', {}, ['Genişlik ', select(CT, st.container || 'boxed', function (x) { st.container = x; })]),
			el('label', {}, [' Arka plan ', select(BG, st.bg || '', function (x) { if (x) st.bg = x; else delete st.bg; })]),
			el('label', {}, [' Üst boşluk ', select(SP, st.pad.t || 'md', function (x) { st.pad.t = x; })]),
			el('label', {}, [' Alt boşluk ', select(SP, st.pad.b || 'md', function (x) { st.pad.b = x; })]),
			hide(st.hide),
			el('span', { 'class': 'pm-le-push' }),
			btn('↑', 'Bölümü yukarı taşı', function () { move(state.sections, i, -1); }),
			btn('↓', 'Bölümü aşağı taşı', function () { move(state.sections, i, 1); }),
			btn('Bölümü sil', 'Bölümü sil', function () { if (confirm('Bölüm ve içindeki bileşenler silinsin mi?')) { state.sections.splice(i, 1); render(); } }, 'button-link-delete')
		]));
		var list = el('div', { 'class': 'pm-le-items' });
		sec.items.forEach(function (it, j) { list.appendChild(item(sec, it, j)); });
		d.appendChild(list);
		var opts = Object.keys(D.comps).map(function (k) { return [k, D.comps[k].title]; }).sort(function (a, b) { return a[1].localeCompare(b[1], 'tr'); });
		var pick = select([['', '— Bileşen seçin —']].concat(opts), '', function () {});
		d.appendChild(el('div', { 'class': 'pm-le-add' }, [pick, btn('+ Bileşen ekle', 'Bu bölüme bileşen ekle', function () {
			if (!pick.value) return;
			var c = D.comps[pick.value], nit = { id: uid('i'), c: pick.value, v: c.variants[0].id, p: {}, span: { lg: 12, md: 12, sm: 12 } };
			sec.items.push(nit); open['i:' + nit.id] = true; open[key] = true; render();
		})]));
		return d;
	}
	function render() {
		root.innerHTML = '';
		if (!state.sections.length) root.appendChild(el('p', { text: 'Bu düzende henüz bölüm yok.' }));
		state.sections.forEach(function (s, i) { if (!s.id) s.id = uid('s'); root.appendChild(section(s, i)); });
		root.appendChild(btn('+ Yeni bölüm', 'Sayfanın sonuna yeni bölüm ekle', function () {
			var ns = { id: uid('s'), settings: { container: 'boxed', pad: { t: 'md', b: 'md' }, gap: 'md' }, items: [] };
			state.sections.push(ns); open['s:' + ns.id] = true; render();
		}, 'button-secondary pm-le-newsec'));
		if (!rawDirty) raw.value = JSON.stringify(state, null, 2);
	}
	render();
	document.addEventListener('click', function (e) {
		var b = e.target.closest('[data-pm-le-all]');
		if (!b) return;
		var on = b.getAttribute('data-pm-le-all') === '1';
		root.querySelectorAll('details').forEach(function (d) { d.open = on; });
	});
})();
