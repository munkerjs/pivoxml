/* Pivomart → Sayfa düzenleri: sürükle-bırak sayfa kurucu (v2) — bölüm kartları + bileşen döşemeleri + ayar paneli.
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
		Object.keys(RTE).forEach(rteSync);
		if (!rawDirty) raw.value = JSON.stringify(state);
	});

	/* ───── WordPress editörü (zengin metin alanları: Görsel/Metin sekmesi, başlıklar, liste, bağlantı, medya) ─────
	   Kutu açıkken kurulur. Yeniden çizimden ÖNCE içerik state'e yazılıp editör kaldırılır (rteFlush), sonra yeniden kurulur.
	   Tekrarlanan satırlardaki (ör. SSS yanıtları) editörler alana tıklanınca hafif araç çubuğuyla açılır. */
	var RTE = {};
	var WPE = !!(window.wp && wp.editor && wp.editor.initialize);
	function rteSync(id) {
		var r = RTE[id];
		if (!r) return;
		try { r.obj[r.key] = r.on ? wp.editor.getContent(id) : r.el.value; } catch (e) { /* editör kaldırılmış */ }
	}
	function rteFlush(scope) {
		Object.keys(RTE).forEach(function (id) {
			if (scope && !scope.contains(RTE[id].el)) return; // Yalnız bu kapsamdaki (henüz sayfaya eklenmemiş olanlar dahil) editörler.
			rteSync(id);
			if (RTE[id].on) { try { wp.editor.remove(id); } catch (e) { /* zaten kaldırılmış */ } }
			delete RTE[id];
		});
	}
	function rteVisible(ta) {
		for (var p = ta.parentElement; p; p = p.parentElement) { if (p.tagName === 'DETAILS' && !p.open) return false; }
		return document.body.contains(ta);
	}
	function rteStart(ta, light) {
		var r = RTE[ta.id];
		if (!r || r.on || !WPE) return;
		r.on = true;
		wp.editor.initialize(ta.id, {
			tinymce: light ? {
				wpautop: true, toolbar1: 'bold,italic,link,unlink,bullist,numlist,undo,redo', toolbar2: ''
			} : {
				wpautop: true,
				toolbar1: 'formatselect,bold,italic,bullist,numlist,blockquote,alignleft,aligncenter,alignright,link,unlink,wp_adv',
				toolbar2: 'strikethrough,hr,forecolor,pastetext,removeformat,charmap,outdent,indent,undo,redo',
				block_formats: 'Paragraf=p;Başlık 2=h2;Başlık 3=h3;Başlık 4=h4'
			},
			quicktags: true,
			mediaButtons: !light
		});
	}
	function rteInit(scope) {
		(scope || root).querySelectorAll('textarea.pm-le-rte:not(.pm-le-rte--light)').forEach(function (ta) { if (rteVisible(ta)) rteStart(ta, false); });
	}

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
	/* Değişikliği panele bildir (kaydedilmedi uyarısı, döşeme/satır başlığı tazelenir): tıklamayla yapılan seçimler
	   (medya, ürün) input/change olayı üretmez. */
	function changed(node) { try { node.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { /* eski tarayıcı */ } }
	/* Elle ürün seçimi: ada göre ara (WooCommerce Store API — yalnız yayımlanmış ürünler), sıralı çipler.
	   one: tek ürün (ör. "görsel için ürün") — seçim öncekinin yerine geçer, stok durumu önemsizdir (yalnız fotoğrafı kullanılır). */
	function productPicker(v, one) {
		v.ids = Array.isArray(v.ids) ? v.ids.map(Number).filter(Boolean) : [];
		var D2 = D.prods || (D.prods = {});
		var wrap = el('div', { 'class': 'pm-le-pp' + (one ? ' pm-le-pp--one' : '') });
		var chips = el('ol', { 'class': 'pm-le-pp__chips' });
		var q = el('input', { type: 'search', placeholder: one ? 'Görseli kullanılacak ürünü arayın (ad ya da kod)…' : 'Ürün adı ya da kodu yazın…', 'class': 'regular-text', 'aria-label': 'Ürün ara' });
		var res = el('ul', { 'class': 'pm-le-pp__res', hidden: true });
		function chipsPaint(notify) {
			chips.innerHTML = '';
			if (!v.ids.length) chips.appendChild(el('li', { 'class': 'pm-le-pp__empty', text: one ? 'Ürün seçilmedi (otomatik).' : 'Henüz ürün seçilmedi.' }));
			v.ids.forEach(function (id, i) {
				var d = D2[id] || ['#' + id, '', true, true];
				var note = one ? (d[3] === false ? ' — yayında değil (otomatik görsel kullanılır)' : '') : (d[2] ? '' : ' — stokta yok (gösterilmez)');
				chips.appendChild(el('li', { 'class': 'pm-le-pp__chip' + (note ? ' is-out' : '') }, [
					d[1] ? el('img', { src: d[1], alt: '' }) : null,
					el('span', { text: d[0] + note }),
					one ? null : btn('↑', 'Yukarı taşı', function () { if (i) { v.ids.splice(i - 1, 0, v.ids.splice(i, 1)[0]); chipsPaint(true); } }),
					one ? null : btn('↓', 'Aşağı taşı', function () { if (i < v.ids.length - 1) { v.ids.splice(i + 1, 0, v.ids.splice(i, 1)[0]); chipsPaint(true); } }),
					btn(one ? 'Kaldır' : '×', one ? 'Ürünü kaldır (otomatik görsel)' : 'Kaldır', function () { v.ids.splice(i, 1); chipsPaint(true); }, 'button-link-delete')
				]));
			});
			if (notify) { if (v.onchange) v.onchange(); changed(wrap); }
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
							var name = el('span', { text: stripHtml(p.name) }); // Store API adı HTML-kaçışlı döner → metne çevir.
							var label = name.textContent;
							var thumb = p.images && p.images[0] ? (p.images[0].thumbnail || p.images[0].src) : '';
							var ok = !!p.is_in_stock && !(p.stock_availability && /out|tukendi/i.test(p.stock_availability.class || ''));
							var b = el('button', { type: 'button', 'class': 'pm-le-pp__hit', disabled: (!one && !ok) || v.ids.indexOf(p.id) > -1 }, [
								thumb ? el('img', { src: thumb, alt: '' }) : null,
								el('span', { text: label + (p.sku ? ' · ' + p.sku : '') + (ok ? '' : ' — stokta yok') + (one && !thumb ? ' — görseli yok' : '') })
							]);
							b.addEventListener('click', function () {
								D2[p.id] = [label, thumb, ok, true];
								if (one) { v.ids = [p.id]; q.value = ''; res.hidden = true; } else { v.ids.push(p.id); b.disabled = true; }
								chipsPaint(true);
							});
							res.appendChild(el('li', {}, [b]));
						});
					})
					.catch(function () { if (my === seq) { res.innerHTML = ''; res.appendChild(el('li', { text: 'Arama yapılamadı.' })); } });
			}, 300);
		});
		chipsPaint(false);
		wrap.appendChild(chips);
		wrap.appendChild(q);
		wrap.appendChild(res);
		return wrap;
	}
	/* Tek ürün alanı (Schema "product"): değer ürün kimliği (0 = seçilmedi). */
	function productOne(id, set) {
		var v = { ids: Number(id) > 0 ? [Number(id)] : [] };
		v.onchange = function () { set(v.ids[0] || 0); };
		return productPicker(v, true);
	}
	function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; render(); }
	function def(f) {
		if (f.default !== undefined) return clone(f.default);
		return { text: '', textarea: '', richtext: '', number: 0, toggle: false, select: '', color: '', image: 0, link: { url: '', label: '', new_tab: false }, icon: '', menu: 0, term: 0, product: 0, product_source: { type: 'latest', limit: 8 }, repeater: [] }[f.type];
	}

	/* ───── Alan çizimleri ───── */
	function field(f, obj, key) {
		if (obj[key] === undefined) obj[key] = def(f);
		var v = obj[key], set = function (nv) { obj[key] = nv; };
		var box = el('div', { 'class': 'pm-le-f pm-le-f--' + f.type });
		var lab = el('label', { 'class': 'pm-le-f__l', text: f.label || key });
		box.appendChild(lab);
		var w;
		switch (f.type) {
			case 'richtext':
				if (WPE) {
					var light = !!(obj && obj.__rep);
					w = el('textarea', { id: uid('pmle'), rows: light ? 4 : 10, 'class': 'large-text pm-le-rte' + (light ? ' pm-le-rte--light' : '') });
					w.value = v || '';
					RTE[w.id] = { obj: obj, key: key, on: false, el: w };
					w.addEventListener('input', function () { set(w.value); });
					if (light) {
						(function (ta) { var go = function () { rteStart(ta, true); }; ta.addEventListener('focus', go); ta.addEventListener('pointerdown', go); })(w);
						box.appendChild(el('p', { 'class': 'description', text: 'Düzenlemek için alana tıklayın; kalın, bağlantı ve liste eklenebilir.' }));
					}
					break;
				}
				/* falls through — editör yüklenemezse düz metin kutusu */
			case 'textarea':
				w = el('textarea', { rows: f.type === 'richtext' ? 5 : 3, 'class': 'large-text' });
				w.value = v || ''; w.addEventListener('input', function () { set(w.value); });
				if (f.type === 'richtext') box.appendChild(el('p', { 'class': 'description', text: 'Basit HTML kullanılabilir (<p>, <strong>, <a>, <ul>…).' }));
				break;
			case 'number':
				w = el('input', { type: 'number', min: f.min, max: f.max, style: 'width:110px' });
				w.value = v; w.addEventListener('input', function () { set(w.value === '' ? '' : Number(w.value)); });
				break;
			case 'toggle':
				// Onay kutusu etiketin içinde (etikete tıklayınca da değişir).
				var cb = el('input', { type: 'checkbox' }); cb.checked = !!v;
				cb.addEventListener('change', function () { set(cb.checked); });
				box.removeChild(lab);
				w = el('label', { 'class': 'pm-le-tg' }, [cb, el('span', { text: f.label || key })]);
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
			case 'product':
				w = productOne(v, function (x) { set(Number(x) || 0); });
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
		// Etiket ↔ denetim bağı (etikete tıklayınca odak; ekran okuyucu adı).
		if (box.contains(lab) && /^(INPUT|SELECT|TEXTAREA)$/.test(w.tagName)) { if (!w.id) w.id = uid('pmf'); lab.htmlFor = w.id; }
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
					D.imgs[a.id] = thumb; set(a.id); paint(a.id, thumb); changed(wrap);
				});
				fr.open();
			}));
			if (nid) wrap.appendChild(btn('Kaldır', 'Görseli kaldır', function () { set(0); paint(0); changed(wrap); }, 'button-link-delete'));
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

	/* Tekrarlanan satırlar (slaytlar, kategoriler, SSS…): akordeon. Satırlar varsayılan KAPALI, özet başlıkla
	   ("Kategori 2: Kalemler"); tıklanan ya da yeni eklenen açılır, diğerleri kapanır. "Hepsini aç/kapat" toplu.
	   Kapalı satırın alanları DOM'da yoktur (veri state'te durur); her yeniden çizimden önce rteFlush editör içeriğini
	   state'e yazıp editörü kaldırır → kapanan satırda veri kaybı olmaz. Açık satırlar düzen yenilense de korunur. */
	var REP_OPEN = new WeakMap(); // satır dizisi → açık satır nesneleri
	var TERM_NAMES = {};
	function termName(tax, id) {
		if (!TERM_NAMES[tax]) { TERM_NAMES[tax] = {}; (D.terms[tax] || []).forEach(function (t) { TERM_NAMES[tax][t[0]] = String(t[1]).split(' › ').pop(); }); }
		return TERM_NAMES[tax][Number(id)] || '';
	}
	function rowSummary(f, row) {
		var fs = f.fields || [];
		for (var k = 0; k < fs.length; k++) {
			var sf = fs[k], v = row[sf.key], t = '';
			if (v == null || v === '' || v === 0) continue;
			if (sf.type === 'text' || sf.type === 'textarea') t = String(v);
			else if (sf.type === 'richtext') t = stripHtml(v);
			else if (sf.type === 'term') t = termName(sf.taxonomy || 'product_cat', v);
			else if (sf.type === 'link' && typeof v === 'object') t = v.label || v.url || '';
			else if (sf.type === 'product') t = ((D.prods || {})[v] || [])[0] || '';
			t = String(t).replace(/\s+/g, ' ').trim();
			if (t) return t.length > 70 ? t.slice(0, 68) + '…' : t;
		}
		return '';
	}
	function repeater(f, rows) {
		var wrap = el('div', { 'class': 'pm-le-rep' });
		var noun = f.row || 'Satır';
		var open = REP_OPEN.get(rows);
		if (!open) { open = []; REP_OPEN.set(rows, open); }
		function isOpen(row) { return open.indexOf(row) > -1; }
		function only(row) { open.length = 0; if (row) open.push(row); }
		function title(row, i) { var s = rowSummary(f, row); return noun + ' ' + (i + 1) + (s ? ': ' + s : ' (boş)'); }
		function paint(focusRow) {
			rteFlush(wrap);
			wrap.innerHTML = '';
			for (var k = open.length - 1; k >= 0; k--) { if (rows.indexOf(open[k]) < 0) open.splice(k, 1); } // silinenler
			if (rows.length > 1) {
				wrap.appendChild(el('div', { 'class': 'pm-le-rep__tools' }, [
					el('span', { 'class': 'pm-le-rep__count', text: rows.length + ' ' + noun.toLocaleLowerCase('tr') }),
					btn('Hepsini aç', 'Tüm satırları aç', function () { open.length = 0; rows.forEach(function (r) { open.push(r); }); paint(); }, 'button-small'),
					btn('Hepsini kapat', 'Tüm satırları kapat', function () { only(null); paint(); }, 'button-small')
				]));
			}
			if (!rows.length) wrap.appendChild(el('p', { 'class': 'pm-le-rep__empty', text: 'Henüz ' + noun.toLocaleLowerCase('tr') + ' eklenmedi.' }));
			rows.forEach(function (row, i) {
				Object.defineProperty(row, '__rep', { value: true, enumerable: false, configurable: true }); // JSON'a girmez.
				var on = isOpen(row), bid = uid('pmr');
				var label = el('span', { 'class': 'pm-le-rep__tt', text: title(row, i) });
				var tog = el('button', { type: 'button', 'class': 'pm-le-rep__t', 'aria-expanded': on ? 'true' : 'false', 'aria-controls': on ? bid : false, title: on ? 'Kapat' : 'Düzenlemek için aç' }, [
					el('span', { 'class': 'dashicons dashicons-arrow-' + (on ? 'down' : 'right') + '-alt2', 'aria-hidden': 'true' }), label
				]);
				tog.addEventListener('click', function () { if (on) open.splice(open.indexOf(row), 1); else only(row); paint(row); });
				var head = el('div', { 'class': 'pm-le-rep__h' }, [
					tog,
					iconBtn('arrow-up-alt2', 'Yukarı taşı', function () { var j = i - 1; if (j >= 0) { rows.splice(j, 0, rows.splice(i, 1)[0]); markDirty(); paint(row); } }),
					iconBtn('arrow-down-alt2', 'Aşağı taşı', function () { if (i + 1 < rows.length) { rows.splice(i + 1, 0, rows.splice(i, 1)[0]); markDirty(); paint(row); } }),
					(!f.max || rows.length < f.max) ? iconBtn('admin-page', 'Bu satırı çoğalt', function () { rteFlush(wrap); var cp = clone(row); rows.splice(i + 1, 0, cp); only(cp); markDirty(); paint(cp); }) : null,
					iconBtn('trash', 'Bu satırı sil', function () { if (!confirm('“' + title(row, i) + '” silinsin mi?')) return; rteFlush(wrap); rows.splice(i, 1); markDirty(); paint(); }, 'is-danger')
				]);
				var box = el('div', { 'class': 'pm-le-rep__row' + (on ? ' is-open' : ''), 'data-row': String(i) }, [head]);
				if (on) {
					var body = el('div', { 'class': 'pm-le-rep__b', id: bid, role: 'group', 'aria-label': title(row, i) });
					(f.fields || []).forEach(function (sf) { body.appendChild(field(sf, row, sf.key)); });
					// Yazdıkça/seçtikçe başlıktaki özet tazelenir.
					var upd = function () { label.textContent = title(row, i); };
					body.addEventListener('input', upd);
					body.addEventListener('change', upd);
					box.appendChild(body);
				}
				wrap.appendChild(box);
				if (row === focusRow) {
					setTimeout(function () {
						tog.focus({ preventScroll: true });
						if (box.scrollIntoView) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
					}, 0);
				}
			});
			setTimeout(function () { rteInit(wrap); }, 0);
			if (!f.max || rows.length < f.max) {
				wrap.appendChild(btn('+ ' + noun + ' ekle', 'Yeni satır ekle', function () { rteFlush(wrap); var r = {}; (f.fields || []).forEach(function (sf) { r[sf.key] = def(sf); }); rows.push(r); only(r); markDirty(); paint(r); }));
			}
		}
		paint();
		return wrap;
	}

	/* ═════════════ Sayfa kurucu (v2): tuval + ayar paneli + bileşen galerisi ═════════════
	   Tuval: bölüm kartları, içinde bileşen döşemeleri (12 sütunda gerçek genişlik). Panel: seçili bileşen/bölüm ayarları.
	   Tuval yeniden çizilirken panel (ve içindeki WordPress editörü) yerinde kalır. Tasarım:
	   docs/superpowers/specs/2026-10-31-duzen-duzenleyici-v2-design.md */
	var BG = [['', 'Yok', 'transparent'], ['surface2', 'Açık gri', '#f2f4f7'], ['primary', 'Ana renk', 'var(--pmb-primary,#2271b1)'], ['secondary', 'İkincil renk', '#1d2939'], ['dark', 'Koyu', '#1f2937'], ['darker', 'Daha koyu', '#111827']];
	var SP = [['none', 'Yok'], ['sm', 'Az'], ['md', 'Orta'], ['lg', 'Çok']];
	var CT = [['boxed', 'Kutulu'], ['wide', 'Geniş'], ['full', 'Tam genişlik']];
	var SPAN = [[12, 'Tam'], [9, '3/4'], [8, '2/3'], [6, 'Yarım'], [4, '1/3'], [3, '1/4']];
	var DEV = [['lg', 'Masaüstü', 'desktop'], ['md', 'Tablet', 'tablet'], ['sm', 'Telefon', 'smartphone']];
	var CAT = { content: 'İçerik', shop: 'Mağaza', product: 'Ürün sayfası', layout: 'Düzen', header: 'Header', footer: 'Footer' };
	var ICON = {
		'hero-slider': 'images-alt2', 'promo-banner': 'format-image', 'banner': 'cover-image', 'product-showcase': 'products',
		'category-showcase': 'category', 'brand-strip': 'tag', 'marquee': 'megaphone', 'trust-boxes': 'shield', 'rich-text': 'editor-paragraph',
		'image-text': 'align-pull-left', 'faq': 'editor-help', 'contact': 'email', 'newsletter': 'email-alt', 'spacer': 'image-flip-vertical',
		'footer-brand': 'id', 'footer-links': 'editor-ul', 'footer-help': 'sos', 'footer-bottom': 'editor-insertmore', 'bank-accounts': 'bank',
		'order-tracking': 'location', 'campaigns': 'megaphone', 'blog': 'admin-post'
	};
	var ico = function (id) { return el('span', { 'class': 'dashicons dashicons-' + (ICON[id] || 'screenoptions'), 'aria-hidden': 'true' }); };

	/* Panel genişliği: varsayılan geniş ayar paneli (~%46, en az 560 px); "Paneli genişlet" ile ekranın ~%60'ı
	   (tercih bu tarayıcıda hatırlanır; depolama kapalıysa varsayılan). */
	var WIDE_KEY = 'pmle-wide', wide = false;
	try { wide = window.localStorage.getItem(WIDE_KEY) === '1'; } catch (e) { /* özel pencere */ }
	var b = el('div', { 'class': 'pm-b' + (wide ? ' pm-b--wide' : '') });
	var canvas = el('div', { 'class': 'pm-b__canvas' });
	var panel = el('aside', { 'class': 'pm-b__panel', 'aria-label': 'Ayarlar' });
	b.appendChild(canvas); b.appendChild(panel);
	root.innerHTML = ''; root.appendChild(b);
	var sel = null; // { t: 'i'|'s', s: bölüm id, i: bileşen id }

	/* ── Kaydedilmemiş değişiklik ── */
	var dirty = false, status = document.getElementById('pm-le-status');
	function markDirty() {
		dirty = true;
		if (status) { status.textContent = 'Kaydedilmemiş değişiklikler var'; status.classList.add('is-on'); }
	}
	window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
	document.getElementById('pm-le-form').addEventListener('submit', function () { dirty = false; });
	var redraw = null; // Panelde yazarken döşemedeki başlık güncellensin (gecikmeli, panel bozulmaz).
	panel.addEventListener('input', function () { markDirty(); clearTimeout(redraw); redraw = setTimeout(drawCanvas, 250); });
	panel.addEventListener('change', function () { markDirty(); clearTimeout(redraw); redraw = setTimeout(drawCanvas, 250); });

	/* ── Yardımcılar ── */
	function secById(id) { for (var i = 0; i < state.sections.length; i++) { if (state.sections[i].id === id) return state.sections[i]; } return null; }
	function norm2(sec) {
		sec.settings = sec.settings || {};
		sec.settings.pad = sec.settings.pad || { t: 'md', b: 'md' };
		sec.settings.hide = sec.settings.hide || {};
		sec.items = Array.isArray(sec.items) ? sec.items : [];
		sec.items.forEach(function (it) {
			if (!it.id) it.id = uid('i');
			it.p = it.p && typeof it.p === 'object' && !Array.isArray(it.p) ? it.p : {};
			it.span = it.span || { lg: 12, md: 12, sm: 12 };
			it.hide = it.hide || {};
		});
	}
	function itemById(sec, id) { for (var i = 0; i < sec.items.length; i++) { if (sec.items[i].id === id) return sec.items[i]; } return null; }
	// DOMParser: betik/olay öznitelikleri çalışmaz (innerHTML'li ayrık div'de <img onerror> çalışırdı).
	function stripHtml(s) { return (new DOMParser().parseFromString(String(s || ''), 'text/html').body.textContent || '').trim(); }
	function summaryOf(it) {
		var p = it.p || {}, c = D.comps[it.c];
		var t = p.title || p.eyebrow || (p.slides && p.slides[0] && p.slides[0].title) || stripHtml(p.content).slice(0, 60) || '';
		if (!t && c) { for (var k = 0; k < c.variants.length; k++) { if (c.variants[k].id === it.v) { t = c.variants[k].title; break; } } }
		return t;
	}
	function thumbOf(it) {
		var p = it.p || {}, id = p.image || (p.slides && p.slides[0] && p.slides[0].image) || 0;
		return id && D.imgs[id] ? D.imgs[id] : '';
	}
	function chips(opts, cur, onpick, cls) {
		var w = el('div', { 'class': 'pm-b-chips ' + (cls || ''), role: 'group' });
		opts.forEach(function (o) {
			var on = String(o[0]) === String(cur);
			var c = el('button', { type: 'button', 'class': 'pm-b-chip' + (on ? ' is-on' : ''), 'aria-pressed': on ? 'true' : 'false' }, [o[1]]);
			c.addEventListener('click', function () { onpick(o[0]); markDirty(); w.querySelectorAll('.pm-b-chip').forEach(function (x) { x.classList.remove('is-on'); x.setAttribute('aria-pressed', 'false'); }); c.classList.add('is-on'); c.setAttribute('aria-pressed', 'true'); drawCanvas(); });
			w.appendChild(c);
		});
		return w;
	}
	function hideToggles(h) {
		var w = el('div', { 'class': 'pm-b-chips' });
		DEV.forEach(function (d) {
			var c = el('button', { type: 'button', 'class': 'pm-b-chip pm-b-chip--dev' + (h[d[0]] ? ' is-off' : ''), title: d[1] + ': ' + (h[d[0]] ? 'gizli' : 'görünür'), 'aria-pressed': h[d[0]] ? 'true' : 'false' }, [el('span', { 'class': 'dashicons dashicons-' + d[2], 'aria-hidden': 'true' }), d[1]]);
			c.addEventListener('click', function () { if (h[d[0]]) delete h[d[0]]; else h[d[0]] = true; c.classList.toggle('is-off', !!h[d[0]]); c.setAttribute('aria-pressed', h[d[0]] ? 'true' : 'false'); markDirty(); drawCanvas(); });
			w.appendChild(c);
		});
		return el('div', {}, [w, el('p', { 'class': 'pm-b-note', text: 'Üstü çizili cihazda gizlenir.' })]);
	}
	function row(label, control, note) {
		return el('div', { 'class': 'pm-b-row' }, [el('div', { 'class': 'pm-b-row__l', text: label }), control, note ? el('p', { 'class': 'pm-b-note', text: note }) : null]);
	}
	function iconBtn(icon, title, fn, cls) {
		return el('button', { type: 'button', 'class': 'pm-b-ib ' + (cls || ''), title: title, 'aria-label': title, on: { click: function (e) { e.stopPropagation(); fn(); } } }, [el('span', { 'class': 'dashicons dashicons-' + icon, 'aria-hidden': 'true' })]);
	}
	function select2(t) { sel = t; drawCanvas(); drawPanel(); }
	// Dar ekranda panel sağdan kayan çekmece: seçim varken açık (CSS: .pm-b.has-sel).
	var syncOpen = function () { b.classList.toggle('has-sel', !!sel); };

	/* ── Sürükle-bırak (bölüm ↔ bölüm; bileşen → bileşenin önü/arkası ya da bölümün sonu) ── */
	var drag = null;
	function clearMarks() { canvas.querySelectorAll('.is-drop-before,.is-drop-after,.is-drop-in').forEach(function (x) { x.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-in'); }); }
	function grip(kind, data, box) {
		var h = el('span', { 'class': 'pm-b-grip', draggable: 'true', title: 'Sürükleyip bırakarak taşı', 'aria-hidden': 'true' }, [el('span', { 'class': 'dashicons dashicons-move' })]);
		h.addEventListener('click', function (e) { e.stopPropagation(); });
		h.addEventListener('dragstart', function (e) {
			drag = { kind: kind, s: data.s, i: data.i };
			e.dataTransfer.effectAllowed = 'move';
			try { e.dataTransfer.setData('text/plain', kind); } catch (x) { /* eski tarayıcı */ }
			e.dataTransfer.setDragImage(box, 24, 24);
			setTimeout(function () { box.classList.add('is-dragging'); }, 0);
		});
		h.addEventListener('dragend', function () { drag = null; clearMarks(); box.classList.remove('is-dragging'); });
		return h;
	}
	function onDrop(elm, kind, horizontal, inside, fn) {
		var side = function (e) { var r = elm.getBoundingClientRect(); return horizontal ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2; };
		elm.addEventListener('dragover', function (e) {
			if (!drag || drag.kind !== kind) return;
			e.preventDefault(); e.stopPropagation(); clearMarks();
			elm.classList.add(inside ? 'is-drop-in' : (side(e) ? 'is-drop-after' : 'is-drop-before'));
		});
		elm.addEventListener('dragleave', function (e) { if (!elm.contains(e.relatedTarget)) elm.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-in'); });
		elm.addEventListener('drop', function (e) {
			if (!drag || drag.kind !== kind) return;
			e.preventDefault(); e.stopPropagation();
			var d = drag, after = inside ? true : side(e);
			drag = null; clearMarks();
			fn(d, after); markDirty(); drawCanvas();
		});
	}
	function moveSection(fromId, toId, after) {
		var from = state.sections.findIndex(function (s) { return s.id === fromId; });
		if (from < 0 || fromId === toId) return;
		var x = state.sections.splice(from, 1)[0];
		var to = state.sections.findIndex(function (s) { return s.id === toId; });
		state.sections.splice(to + (after ? 1 : 0), 0, x);
	}
	function moveItem(d, toSec, toItemId, after) {
		var from = secById(d.s);
		if (!from) return;
		var fi = from.items.findIndex(function (x) { return x.id === d.i; });
		if (fi < 0) return;
		var x = from.items.splice(fi, 1)[0];
		var ti = toItemId ? toSec.items.findIndex(function (y) { return y.id === toItemId; }) : toSec.items.length - 1;
		toSec.items.splice(toItemId ? ti + (after ? 1 : 0) : toSec.items.length, 0, x);
		if (sel && sel.t === 'i' && sel.i === x.id) sel.s = toSec.id;
	}

	/* ── Tuval ── */
	function tile(sec, it) {
		var c = D.comps[it.c], on = sel && sel.t === 'i' && sel.i === it.id;
		var span = Math.max(1, Math.min(12, Number(it.span.lg) || 12));
		var t = el('div', { 'class': 'pm-b-tile' + (on ? ' is-sel' : '') + (it.hide.lg ? ' is-hidden' : ''), style: 'grid-column: span ' + span, role: 'button', tabindex: '0', 'aria-pressed': on ? 'true' : 'false', 'aria-label': (c ? c.title : it.c) + ' — düzenle' });
		var th = thumbOf(it);
		t.appendChild(grip('i', { s: sec.id, i: it.id }, t));
		t.appendChild(th ? el('img', { 'class': 'pm-b-tile__img', src: th, alt: '' }) : el('span', { 'class': 'pm-b-tile__ic' }, [ico(it.c)]));
		t.appendChild(el('span', { 'class': 'pm-b-tile__txt' }, [el('strong', { text: c ? c.title : it.c + ' (kaldırılmış bileşen)' }), el('small', { text: summaryOf(it) })]));
		var badges = el('span', { 'class': 'pm-b-tile__b' });
		DEV.forEach(function (d) { if (it.hide[d[0]]) badges.appendChild(el('span', { 'class': 'dashicons dashicons-' + d[2] + ' is-off', title: d[1] + 'ta gizli' })); });
		if (span < 12) badges.appendChild(el('span', { 'class': 'pm-b-tile__w', text: (SPAN.find(function (s) { return s[0] === span; }) || [0, span + '/12'])[1] }));
		t.appendChild(badges);
		var pick = function () { select2({ t: 'i', s: sec.id, i: it.id }); };
		t.addEventListener('click', pick);
		t.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
		onDrop(t, 'i', true, false, function (d, after) { moveItem(d, sec, it.id, after); });
		return t;
	}
	function sectionCard(sec, n) {
		norm2(sec);
		var st = sec.settings, on = sel && sel.t === 's' && sel.s === sec.id;
		var card = el('div', { 'class': 'pm-b-sec' + (on ? ' is-sel' : '') + (st.hide.lg ? ' is-hidden' : '') });
		var bg = BG.find(function (x) { return x[0] === (st.bg || ''); }) || BG[0];
		var head = el('div', { 'class': 'pm-b-sec__h' }, [
			grip('s', { s: sec.id }, card),
			el('strong', { text: 'Bölüm ' + n }),
			el('span', { 'class': 'pm-b-sec__meta' }, [(CT.find(function (x) { return x[0] === (st.container || 'boxed'); }) || CT[0])[1] + (st.bg ? ' · ' + bg[1] : '')]),
			st.bg ? el('span', { 'class': 'pm-b-swatch', style: 'background:' + bg[2], title: bg[1] }) : null,
			el('span', { 'class': 'pm-b-sp' }),
			iconBtn('admin-generic', 'Bölüm ayarları', function () { select2({ t: 's', s: sec.id }); }),
			iconBtn('admin-page', 'Bölümü çoğalt', function () {
				var copy = clone(sec); copy.id = uid('s'); copy.items.forEach(function (x) { x.id = uid('i'); });
				state.sections.splice(state.sections.indexOf(sec) + 1, 0, copy); markDirty(); drawCanvas();
			}),
			iconBtn('trash', 'Bölümü sil', function () {
				if (!confirm('Bölüm ve içindeki bileşenler silinsin mi?')) return;
				state.sections.splice(state.sections.indexOf(sec), 1);
				if (sel && sel.s === sec.id) sel = null;
				markDirty(); drawCanvas(); drawPanel();
			}, 'is-danger')
		]);
		head.addEventListener('click', function () { select2({ t: 's', s: sec.id }); });
		card.appendChild(head);
		onDrop(card, 's', false, false, function (d, after) { moveSection(d.s, sec.id, after); });
		var grid = el('div', { 'class': 'pm-b-grid' });
		sec.items.forEach(function (it) { grid.appendChild(tile(sec, it)); });
		var add = el('button', { type: 'button', 'class': 'pm-b-add', style: 'grid-column: span ' + (sec.items.length ? 3 : 12) }, [el('span', { 'class': 'dashicons dashicons-plus-alt2', 'aria-hidden': 'true' }), 'Bileşen ekle']);
		add.addEventListener('click', function () { gallery(sec); });
		grid.appendChild(add);
		onDrop(add, 'i', false, true, function (d) { moveItem(d, sec, null, true); });
		onDrop(grid, 'i', false, true, function (d) { moveItem(d, sec, null, true); });
		card.appendChild(grid);
		return card;
	}
	function newSectionAt(i) {
		var ns = { id: uid('s'), settings: { container: 'boxed', pad: { t: 'md', b: 'md' }, gap: 'md' }, items: [] };
		state.sections.splice(i, 0, ns); markDirty(); sel = { t: 's', s: ns.id }; drawCanvas(); drawPanel(); gallery(ns);
	}
	function insertLine(i) {
		var x = el('button', { type: 'button', 'class': 'pm-b-ins', title: 'Buraya yeni bölüm ekle' }, [el('span', {}, ['+ Bölüm ekle'])]);
		x.addEventListener('click', function () { newSectionAt(i); });
		return x;
	}
	function drawCanvas() {
		var y = window.scrollY;
		canvas.innerHTML = '';
		if (!state.sections.length) canvas.appendChild(el('div', { 'class': 'pm-b-empty' }, [el('p', { text: 'Bu düzen henüz boş. İlk bölümü ekleyerek başlayın.' })]));
		state.sections.forEach(function (s, i) {
			if (!s.id) s.id = uid('s');
			canvas.appendChild(insertLine(i));
			canvas.appendChild(sectionCard(s, i + 1));
		});
		canvas.appendChild(insertLine(state.sections.length));
		if (!rawDirty) raw.value = JSON.stringify(state, null, 2);
		window.scrollTo(0, y);
	}

	/* ── Ayar paneli ── */
	function drawPanel() {
		rteFlush(panel);
		panel.innerHTML = '';
		setTimeout(syncOpen, 0);
		var sec = sel ? secById(sel.s) : null;
		if (sel && sel.t === 'i' && sec) {
			var it = itemById(sec, sel.i);
			if (it) { itemPanel(sec, it); setTimeout(function () { rteInit(panel); }, 0); return; }
		}
		if (sel && sel.t === 's' && sec) { sectionPanel(sec); return; }
		sel = null;
		panel.appendChild(el('div', { 'class': 'pm-b-hint' }, [
			el('span', { 'class': 'dashicons dashicons-welcome-widgets-menus', 'aria-hidden': 'true' }),
			el('strong', { text: 'Düzenlemek için bir bileşene tıklayın' }),
			el('p', { text: 'Bileşenleri ve bölümleri tutamaçlarından (✥) tutup sürükleyerek sıralayabilirsiniz. Bileşen eklemek için “Bileşen ekle”, yeni bölüm için bölümlerin arasındaki “+ Bölüm ekle”.' })
		]));
	}
	function panelHead(icon, title, sub) {
		return el('div', { 'class': 'pm-b-ph' }, [
			el('span', { 'class': 'pm-b-ph__ic' }, [typeof icon === 'string' ? el('span', { 'class': 'dashicons dashicons-' + icon }) : icon]),
			el('span', { 'class': 'pm-b-ph__t' }, [el('strong', { text: title }), sub ? el('small', { text: sub }) : null]),
			iconBtn(wide ? 'editor-contract' : 'editor-expand', wide ? 'Paneli daralt' : 'Paneli genişlet', function () {
				wide = !wide;
				b.classList.toggle('pm-b--wide', wide);
				try { window.localStorage.setItem(WIDE_KEY, wide ? '1' : '0'); } catch (e) { /* özel pencere */ }
				var ib = panel.querySelector('.pm-b-ph__wide');
				if (ib) { ib.title = wide ? 'Paneli daralt' : 'Paneli genişlet'; ib.setAttribute('aria-label', ib.title); ib.firstChild.className = 'dashicons dashicons-' + (wide ? 'editor-contract' : 'editor-expand'); }
			}, 'pm-b-ph__wide'),
			iconBtn('no-alt', 'Kapat', function () { select2(null); })
		]);
	}
	function tabs(defs) {
		var bar = el('div', { 'class': 'pm-b-tabs', role: 'tablist' }), bodies = [];
		defs.forEach(function (d, i) {
			var t = el('button', { type: 'button', role: 'tab', 'class': 'pm-b-tab' + (i ? '' : ' is-on'), 'aria-selected': i ? 'false' : 'true' }, [d[0]]);
			var body = el('div', { 'class': 'pm-b-tabbody', role: 'tabpanel' }); if (i) body.hidden = true;
			d[1](body); bodies.push(body);
			t.addEventListener('click', function () {
				bar.querySelectorAll('.pm-b-tab').forEach(function (x, k) { x.classList.toggle('is-on', k === i); x.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
				bodies.forEach(function (bb, k) { bb.hidden = k !== i; });
				if (!bodies[i].hidden) rteInit(bodies[i]);
			});
			bar.appendChild(t);
		});
		return [bar].concat(bodies);
	}
	function itemPanel(sec, it) {
		var c = D.comps[it.c];
		panel.appendChild(panelHead(ico(it.c), c ? c.title : it.c, 'Bölüm ' + (state.sections.indexOf(sec) + 1)));
		if (!c) { panel.appendChild(el('p', { 'class': 'pm-b-note', text: 'Bu bileşen artık temada yok; kaldırabilirsiniz.' })); }
		// Yalnız bazı varyantlarda geçerli alanlar ("variants": ["slider"]) Görünüm sekmesinde, varyant seçicinin altında.
		var common = c ? c.fields.filter(function (f) { return !(f.variants && f.variants.length); }) : [];
		var forVariant = function (vid) { return c ? c.fields.filter(function (f) { return f.variants && f.variants.indexOf(vid) > -1; }) : []; };
		var vTitle = function (vid) { for (var k = 0; c && k < c.variants.length; k++) { if (c.variants[k].id === vid) return c.variants[k].title; } return vid; };
		var vnote = el('p', { 'class': 'pm-b-note' });
		var noteVF = function () { var has = forVariant(it.v).length > 0; vnote.hidden = !has; vnote.textContent = has ? '“' + vTitle(it.v) + '” görünümünün ayarları Görünüm sekmesinde.' : ''; };
		var content = function (body) {
			if (!c || !c.fields.length) { body.appendChild(el('p', { 'class': 'pm-b-note', text: 'Bu bileşenin ayarı yok; içerik mağaza bilgilerinden gelir.' })); return; }
			var fs = el('div', { 'class': 'pm-le-fields' });
			common.forEach(function (f) { fs.appendChild(field(f, it.p, f.key)); });
			body.appendChild(fs);
			body.appendChild(vnote);
		};
		var look = function (body) {
			var vf = el('div', { 'class': 'pm-le-fields pm-b-vfields' });
			var paintVF = function () {
				rteFlush(vf);
				vf.innerHTML = '';
				var fs = forVariant(it.v);
				vf.hidden = !fs.length;
				if (fs.length) vf.appendChild(el('div', { 'class': 'pm-b-row__l pm-b-vfields__t', text: vTitle(it.v) + ' ayarları' }));
				fs.forEach(function (f) { vf.appendChild(field(f, it.p, f.key)); });
				noteVF();
			};
			if (c && c.variants.length > 1) {
				var vw = el('div', { 'class': 'pm-b-variants' });
				c.variants.forEach(function (v) {
					var vb = el('button', { type: 'button', 'class': 'pm-b-variant' + (it.v === v.id ? ' is-on' : ''), 'aria-pressed': it.v === v.id ? 'true' : 'false' }, [v.title]);
					vb.addEventListener('click', function () { it.v = v.id; markDirty(); vw.querySelectorAll('.pm-b-variant').forEach(function (x) { x.classList.remove('is-on'); x.setAttribute('aria-pressed', 'false'); }); vb.classList.add('is-on'); vb.setAttribute('aria-pressed', 'true'); paintVF(); drawCanvas(); });
					vw.appendChild(vb);
				});
				body.appendChild(row('Görünüm', vw));
			}
			paintVF();
			body.appendChild(vf);
			DEV.forEach(function (d) {
				body.appendChild(row('Genişlik — ' + d[1], chips(SPAN, it.span[d[0]] || 12, function (v) { it.span[d[0]] = Number(v); })));
			});
			body.appendChild(row('Cihazda göster', hideToggles(it.hide)));
		};
		tabs([['İçerik', content], ['Görünüm', look]]).forEach(function (x) { panel.appendChild(x); });
		var idx = sec.items.indexOf(it);
		panel.appendChild(el('div', { 'class': 'pm-b-pfoot' }, [
			btn('↑ Öne al', 'Bölümde bir önceki sıraya al', function () { if (idx > 0) { sec.items.splice(idx - 1, 0, sec.items.splice(idx, 1)[0]); markDirty(); drawCanvas(); drawPanel(); } }),
			btn('↓ Arkaya al', 'Bölümde bir sonraki sıraya al', function () { if (idx < sec.items.length - 1) { sec.items.splice(idx + 1, 0, sec.items.splice(idx, 1)[0]); markDirty(); drawCanvas(); drawPanel(); } }),
			btn('Çoğalt', 'Bu bileşeni çoğalt', function () { rteFlush(panel); var cp = clone(it); cp.id = uid('i'); sec.items.splice(idx + 1, 0, cp); markDirty(); select2({ t: 'i', s: sec.id, i: cp.id }); }),
			el('span', { 'class': 'pm-b-sp' }),
			btn('Kaldır', 'Bu bileşeni kaldır', function () { if (!confirm('Bu bileşen kaldırılsın mı?')) return; rteFlush(panel); sec.items.splice(idx, 1); markDirty(); select2(null); }, 'button-link-delete')
		]));
	}
	function sectionPanel(sec) {
		var st = sec.settings, n = state.sections.indexOf(sec) + 1;
		panel.appendChild(panelHead('align-wide', 'Bölüm ' + n + ' ayarları', sec.items.length + ' bileşen'));
		var body = el('div', { 'class': 'pm-b-tabbody' });
		body.appendChild(row('Genişlik', chips(CT, st.container || 'boxed', function (v) { st.container = v; }), 'Kutulu: sayfa genişliğinde; Tam: ekran kenarına kadar.'));
		var sw = el('div', { 'class': 'pm-b-swatches', role: 'group' });
		BG.forEach(function (x) {
			var on = (st.bg || '') === x[0];
			var s = el('button', { type: 'button', 'class': 'pm-b-swatchbtn' + (on ? ' is-on' : ''), title: x[1], 'aria-label': x[1], 'aria-pressed': on ? 'true' : 'false' }, [el('span', { style: 'background:' + x[2] })]);
			s.addEventListener('click', function () { if (x[0]) st.bg = x[0]; else delete st.bg; markDirty(); sw.querySelectorAll('.pm-b-swatchbtn').forEach(function (y) { y.classList.remove('is-on'); }); s.classList.add('is-on'); drawCanvas(); });
			sw.appendChild(s);
		});
		body.appendChild(row('Arka plan', sw));
		body.appendChild(row('Üst boşluk', chips(SP, st.pad.t || 'md', function (v) { st.pad.t = v; })));
		body.appendChild(row('Alt boşluk', chips(SP, st.pad.b || 'md', function (v) { st.pad.b = v; })));
		body.appendChild(row('Cihazda göster', hideToggles(st.hide)));
		panel.appendChild(body);
		var i = n - 1;
		panel.appendChild(el('div', { 'class': 'pm-b-pfoot' }, [
			btn('↑ Yukarı', 'Bölümü yukarı taşı', function () { if (i > 0) { state.sections.splice(i - 1, 0, state.sections.splice(i, 1)[0]); markDirty(); drawCanvas(); drawPanel(); } }),
			btn('↓ Aşağı', 'Bölümü aşağı taşı', function () { if (i < state.sections.length - 1) { state.sections.splice(i + 1, 0, state.sections.splice(i, 1)[0]); markDirty(); drawCanvas(); drawPanel(); } }),
			btn('+ Bileşen', 'Bu bölüme bileşen ekle', function () { gallery(sec); }),
			el('span', { 'class': 'pm-b-sp' }),
			btn('Bölümü sil', 'Bölümü sil', function () { if (!confirm('Bölüm ve içindeki bileşenler silinsin mi?')) return; state.sections.splice(i, 1); markDirty(); select2(null); }, 'button-link-delete')
		]));
	}

	/* ── Bileşen galerisi ── */
	var dlg = null;
	function gallery(sec) {
		if (!dlg) {
			dlg = el('dialog', { 'class': 'pm-b-gal', 'aria-label': 'Bileşen ekle' });
			document.body.appendChild(dlg);
			dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
		}
		dlg.innerHTML = '';
		var q = el('input', { type: 'search', 'class': 'pm-b-gal__q', placeholder: 'Bileşen ara (ör. banner, ürün, SSS)…', 'aria-label': 'Bileşen ara' });
		var list = el('div', { 'class': 'pm-b-gal__list' });
		dlg.appendChild(el('div', { 'class': 'pm-b-gal__h' }, [el('strong', { text: 'Bileşen ekle' }), q, iconBtn('no-alt', 'Kapat', function () { dlg.close(); })]));
		dlg.appendChild(list);
		function paint() {
			list.innerHTML = '';
			var n = norm(q.value.trim()), groups = {};
			Object.keys(D.comps).forEach(function (id) {
				var c = D.comps[id];
				if (n && norm(c.title + ' ' + (c.description || '') + ' ' + id).indexOf(n) === -1) return;
				(groups[c.category] = groups[c.category] || []).push(id);
			});
			Object.keys(CAT).concat(Object.keys(groups).filter(function (g) { return !CAT[g]; })).forEach(function (g) {
				if (!groups[g]) return;
				list.appendChild(el('p', { 'class': 'pm-b-gal__g', text: CAT[g] || g }));
				var grid = el('div', { 'class': 'pm-b-gal__grid' });
				groups[g].sort(function (a, z) { return D.comps[a].title.localeCompare(D.comps[z].title, 'tr'); }).forEach(function (id) {
					var c = D.comps[id];
					var card = el('button', { type: 'button', 'class': 'pm-b-gal__card' }, [el('span', { 'class': 'pm-b-gal__ic' }, [ico(id)]), el('strong', { text: c.title }), c.description ? el('small', { text: c.description }) : null]);
					card.addEventListener('click', function () {
						var nit = { id: uid('i'), c: id, v: c.variants[0].id, p: {}, span: { lg: 12, md: 12, sm: 12 } };
						sec.items.push(nit); markDirty(); dlg.close(); select2({ t: 'i', s: sec.id, i: nit.id });
					});
					grid.appendChild(card);
				});
				list.appendChild(grid);
			});
			if (!list.children.length) list.appendChild(el('p', { 'class': 'pm-b-note', text: 'Eşleşen bileşen yok.' }));
		}
		q.addEventListener('input', paint);
		paint();
		dlg.showModal();
		q.focus();
	}

	drawCanvas();
	drawPanel();
})();
