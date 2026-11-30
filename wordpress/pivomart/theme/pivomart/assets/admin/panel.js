/* Pivomart → yönetim paneli.
 * Tüm Pivomart ekranlarında: sol menü (telefonda açılır liste) ve ayar arama ("Sekme › Alan").
 * Ayar ekranında: bölümler şemadan çizilir (anahtar, kaydırıcı, renk seçici, varyant kartları, görsel, satır düzenleyici),
 * kaydedilmemiş değişiklik sayacı, sayfa yenilemeden kayıt (admin-ajax: pm_panel_save), bölümü varsayılana döndürme.
 * Veri: window.PMP (inc/admin/panel.php). Sunucu her değeri şemadaki türüne göre yeniden temizler. */
(function () {
	'use strict';
	var D = window.PMP;
	if (!D) return;
	var NS = 'http://www.w3.org/2000/svg';

	/* ───── Yardımcılar ───── */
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
	function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
	function btn(label, title, fn, cls) {
		return el('button', { type: 'button', 'class': 'button ' + (cls || ''), title: title, on: { click: fn } }, [label]);
	}
	function icon(name) { return el('span', { 'class': 'dashicons ' + name, 'aria-hidden': 'true' }); }
	// Türkçe küçük harf + aksan katlama (harf harf, uzunluk korunur → vurgulama konumları doğru kalır).
	var FOLD = { 'ı': 'i', 'ş': 's', 'ğ': 'g', 'ü': 'u', 'ö': 'o', 'ç': 'c', 'â': 'a', 'î': 'i', 'û': 'u' };
	function fold(s) {
		return String(s == null ? '' : s).split('').map(function (c) {
			var l = c.toLocaleLowerCase('tr');
			l = FOLD[l] || l;
			return l.length === 1 ? l : c.toLowerCase().charAt(0);
		}).join('');
	}
	function ucfirst(s) { return s ? s.charAt(0).toLocaleUpperCase('tr') + s.slice(1) : s; }
	// "Logo genişliği (px)" → { main: 'Logo genişliği', help: '', unit: 'px' }. Açıklama ayrı satıra iner.
	function splitLabel(label, type) {
		var main = String(label || ''), help = '', unit = '';
		var dash = topLevel(main, ' — '); // Parantez dışındaki ilk " — " açıklamayı ayırır.
		if (dash > 0 && main.length - dash > 22) { help = main.slice(dash + 3); main = main.slice(0, dash); } // Kısa ek ("— tablet") başlıkta kalır.
		var dot = topLevel(main, '. '); // Uzun etikette ilk cümle başlık, gerisi açıklama.
		if (main.length > 60 && dot > 10) { help = main.slice(dot + 2) + (help ? ' — ' + help : ''); main = main.slice(0, dot); }
		var m = main.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
		if (m && m[1].length > 2) {
			var inner = m[2];
			if (/^px\b/.test(inner)) { unit = 'px'; inner = inner.replace(/^px[,;]?\s*/, ''); }
			else if (inner === '%') { unit = '%'; inner = ''; }
			else if (inner === 'gün') { unit = 'gün'; inner = ''; }
			main = m[1];
			help = inner ? (help ? inner + ' — ' + help : inner) : help;
		}
		if (!unit && type === 'number') {
			if (/\bgün\b/.test(main)) unit = 'gün';
			else if (/\bsaniye\b/.test(main)) unit = 'sn';
		}
		return { main: main, help: ucfirst(help), unit: unit };
	}
	function topLevel(s, sep) {
		for (var i = 0, depth = 0; i < s.length; i++) {
			var c = s.charAt(i);
			if (c === '(') depth++;
			else if (c === ')') depth--;
			else if (depth === 0 && s.substr(i, sep.length) === sep) return i;
		}
		return -1;
	}
	function opts(fd) {
		return (fd.options || []).map(function (o) {
			return o && typeof o === 'object' ? { v: String(o.value), l: String(o.label) } : { v: String(o), l: OPTL[o] || String(o) };
		});
	}
	function tabUrl(t) { return D.base + '&tab=' + encodeURIComponent(t); }

	var nav = document.getElementById('pm-p-nav');
	var secs = document.getElementById('pm-p-sections');
	var F = {}; // path → { fd, tab }
	Object.keys(D.tabs || {}).forEach(function (t) {
		D.tabs[t].fields.forEach(function (fd) { F[fd.path] = { fd: fd, tab: t }; });
	});

	/* ───── Toast ───── */
	var toastEl, toastT;
	function toast(msg, err) {
		if (!toastEl) { toastEl = el('div', { 'class': 'pm-p-toast', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastEl); }
		toastEl.textContent = '';
		toastEl.appendChild(icon(err ? 'dashicons-warning' : 'dashicons-yes-alt'));
		toastEl.appendChild(el('span', { text: msg }));
		toastEl.className = 'pm-p-toast is-on' + (err ? ' is-err' : '');
		clearTimeout(toastT);
		toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, err ? 7000 : 4200);
	}

	/* ───── Sol menü ───── */
	function setActive(id) {
		if (!nav) return;
		nav.querySelectorAll('.pm-p-nav__a').forEach(function (a) {
			var on = a.getAttribute('data-pm-id') === id;
			a.classList.toggle('is-active', on);
			if (on) { a.setAttribute('aria-current', 'page'); var c = document.getElementById('pm-p-nav-cur'); if (c) c.textContent = a.querySelector('.pm-p-nav__l').textContent; }
			else a.removeAttribute('aria-current');
		});
		// WordPress'in sol alt menüsünde de seçili görünsün.
		document.querySelectorAll('#toplevel_page_pivomart .wp-submenu li').forEach(function (li) {
			var a = li.querySelector('a'), href = a ? a.getAttribute('href') || '' : '', on = /[?&]page=pivomart&tab=/.test(href) && href.slice(-(id.length + 5)) === '&tab=' + id;
			li.classList.toggle('current', on);
			if (a) a.classList.toggle('current', on);
		});
	}
	function closeNav() { // Telefonda açılır menüyü kapat.
		if (!nav) return;
		nav.classList.remove('is-open');
		var t = document.getElementById('pm-p-nav-toggle');
		if (t) t.setAttribute('aria-expanded', 'false');
	}
	if (nav) {
		var tgl = document.getElementById('pm-p-nav-toggle');
		if (tgl) tgl.addEventListener('click', function () {
			var open = !nav.classList.contains('is-open');
			nav.classList.toggle('is-open', open);
			tgl.setAttribute('aria-expanded', String(open));
		});
		nav.addEventListener('click', function (e) {
			var a = e.target.closest('a[data-pm-tab]');
			if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !secEls[a.getAttribute('data-pm-tab')]) return;
			e.preventDefault();
			show(a.getAttribute('data-pm-tab'), true);
			closeNav();
			window.scrollTo(0, 0);
		});
	}

	/* ───── Arama ───── */
	var OPTL = { best: 'Çok satanlar', 'new': 'Yeni gelenler', sale: 'İndirimdekiler', bundle: 'Çok al az öde', freeship: 'Ücretsiz kargolu', campaign: 'Kampanyalı ürünler', 'brand-instagram': 'Instagram', 'brand-facebook': 'Facebook', 'brand-youtube': 'YouTube', 'brand-x': 'X (Twitter)', 'brand-linkedin': 'LinkedIn', 'brand-whatsapp': 'WhatsApp' };
	var idx = [];
	(D.nav || []).forEach(function (n) {
		idx.push({ kind: 'nav', l: n.l, p: n.g, u: n.u, t: n.t, id: n.id, hay: fold(n.l), hay2: fold(n.g + ' ' + n.k) });
	});
	Object.keys(D.tabs || {}).forEach(function (t) {
		var T = D.tabs[t];
		T.fields.forEach(function (fd) {
			var L = splitLabel(fd.label, fd.type), ol = (fd.options || []).length <= 12 ? opts(fd).map(function (o) { return o.l; }).join(' ') : '';
			var pp = fd.in && F[fd.in] ? fd.in : fd.path; // Gömülü alan sahibinin satırına götürür.
			idx.push({ kind: 'field', l: L.main, p: T.title, t: t, path: pp, u: tabUrl(t) + '#pm-f=' + encodeURIComponent(pp), hay: fold(L.main), hay2: fold(L.help + ' ' + ol) });
		});
	});
	// Ünsüz yumuşaması: "renk" → "rengi", "kitap" → "kitabı" da bulunsun.
	var SOFT = { k: 'g', p: 'b', t: 'd', c: 'c' };
	function alts(w) { var e = w.charAt(w.length - 1); return w.length > 2 && SOFT[e] && SOFT[e] !== e ? [w, w.slice(0, -1) + SOFT[e]] : [w]; }
	function at(hay, w) { var a = alts(w), j = -1; for (var i = 0; i < a.length && j < 0; i++) j = hay.indexOf(a[i]); return j; }
	function find(q) {
		var words = fold(q).split(/\s+/).filter(Boolean);
		if (!words.length) return [];
		return idx.map(function (it) {
			var all = it.hay + ' ' + it.hay2, s = 0;
			for (var i = 0; i < words.length; i++) { if (at(all, words[i]) < 0) return null; }
			words.forEach(function (w) {
				var j = at(it.hay, w);
				s += j === 0 ? 6 : (j > 0 ? (it.hay.charAt(j - 1) === ' ' ? 4 : 2) : 0);
			});
			return { it: it, s: s + (it.kind === 'nav' ? 1 : 0) };
		}).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, 14).map(function (x) { return x.it; });
	}
	function marked(text, q) { // Eşleşen parçaları <mark> ile (DOM düğümleri; HTML yorumlanmaz).
		var f = fold(text), hits = [], out = el('span', { 'class': 'pm-p-res__l' });
		fold(q).split(/\s+/).filter(Boolean).forEach(function (w) {
			var j = at(f, w);
			if (j > -1) hits.push([j, j + w.length]);
		});
		hits.sort(function (a, b) { return a[0] - b[0]; });
		var pos = 0;
		hits.forEach(function (h) {
			if (h[0] < pos) return;
			if (h[0] > pos) out.appendChild(document.createTextNode(text.slice(pos, h[0])));
			out.appendChild(el('mark', { text: text.slice(h[0], h[1]) }));
			pos = h[1];
		});
		if (pos < text.length) out.appendChild(document.createTextNode(text.slice(pos)));
		return out;
	}
	var qIn = document.getElementById('pm-p-q'), res = document.getElementById('pm-p-res'), hits = [], sel = -1;
	function closeRes() { if (!res) return; res.hidden = true; qIn.setAttribute('aria-expanded', 'false'); sel = -1; }
	function paintRes() {
		var q = qIn.value.trim();
		res.textContent = '';
		hits = find(q);
		sel = hits.length ? 0 : -1;
		if (!q) { closeRes(); return; }
		if (!hits.length) res.appendChild(el('div', { 'class': 'pm-p-res__e', text: '"' + q + '" için ayar bulunamadı.' }));
		hits.forEach(function (it, i) {
			var a = el('a', { 'class': 'pm-p-res__i', href: it.u, role: 'option', id: 'pm-p-res-' + i, 'aria-selected': String(i === sel) }, [
				it.kind === 'nav' ? el('span', { 'class': 'pm-p-res__k', text: 'Bölüm' }) : null,
				el('span', { 'class': 'pm-p-res__p', text: it.p + ' › ' }),
				marked(it.l, q)
			]);
			a.addEventListener('click', function (e) { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); go(it); });
			a.addEventListener('mousemove', function () { mark(i); });
			res.appendChild(a);
		});
		res.hidden = false;
		qIn.setAttribute('aria-expanded', 'true');
	}
	function mark(i) {
		sel = i;
		res.querySelectorAll('.pm-p-res__i').forEach(function (a, j) { a.setAttribute('aria-selected', String(j === i)); if (j === i) { a.scrollIntoView({ block: 'nearest' }); qIn.setAttribute('aria-activedescendant', a.id); } });
	}
	function go(it) {
		closeRes();
		qIn.value = '';
		if (it.t && secEls[it.t]) {
			show(it.t, true);
			if (it.kind === 'field') highlight(it.path); else window.scrollTo(0, 0);
			closeNav();
			return;
		}
		window.location.href = it.u;
	}
	if (qIn && res) {
		qIn.addEventListener('input', paintRes);
		qIn.addEventListener('focus', function () { if (qIn.value.trim()) paintRes(); });
		qIn.addEventListener('keydown', function (e) {
			if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); mark(Math.min(sel + 1, hits.length - 1)); }
			else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); mark(Math.max(sel - 1, 0)); }
			else if (e.key === 'Enter' && sel > -1 && hits[sel]) { e.preventDefault(); go(hits[sel]); }
			else if (e.key === 'Escape') { qIn.value = ''; closeRes(); }
		});
		document.addEventListener('click', function (e) { if (!e.target.closest('.pm-p-search')) closeRes(); });
		// "/" ile aramaya odaklan (yazı alanında değilken).
		document.addEventListener('keydown', function (e) {
			if (e.key === '/' && !e.target.closest('input, textarea, select, [contenteditable]')) { e.preventDefault(); qIn.focus(); }
		});
	}

	/* Sayfa düzeni gibi kendi formu olan ekranlarda üst çubuktaki düğme o formu gönderir. */
	document.addEventListener('click', function (e) {
		var b = e.target.closest('[data-pm-submit]');
		if (b) {
			var f = document.getElementById(b.getAttribute('data-pm-submit'));
			if (f) { if (f.requestSubmit) f.requestSubmit(); else f.submit(); }
			return;
		}
		var c = e.target.closest('[data-pm-confirm]');
		if (c && !window.confirm(c.getAttribute('data-pm-confirm'))) e.preventDefault();
	});

	/* ═════════ Ayar bölümleri (yalnız ayar ekranında) ═════════ */
	var secEls = {}, rowEls = {}, subEls = {}, subView = {}, mounts = [];
	if (!secs || !D.values) return;

	var base = clone(D.values), cur = clone(D.values), view = D.view, saving = false, justSaved = false;
	var titleEl = document.getElementById('pm-p-title'), saveBtn = document.getElementById('pm-p-save'), discBtn = document.getElementById('pm-p-discard'), stEl = document.getElementById('pm-p-status');

	function norm(fd, v) {
		switch (fd.type) {
			case 'toggle': return v === true || v === 1 || v === '1' || v === 'true';
			case 'number': return v === '' || v == null ? '' : Number(v);
			case 'image': return Number(v) || 0;
			case 'text': case 'textarea': case 'code': case 'select': case 'color': case 'products':
				return Array.isArray(v) ? v.join(', ') : (v == null ? '' : String(v));
			case 'richtext': return v == null ? '' : String(v).trim();
			default: return JSON.stringify(v == null ? null : v);
		}
	}
	function same(p, a, b) { return norm(F[p].fd, a) === norm(F[p].fd, b); }
	function dirty() { return Object.keys(cur).filter(function (p) { return F[p] && !same(p, cur[p], base[p]); }); }
	function hex(v) { return /^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : ''; }

	function refresh() {
		var d = dirty(), n = d.length, tabs = {};
		d.forEach(function (p) { tabs[F[p].tab] = true; });
		Object.keys(rowEls).forEach(function (p) { rowEls[p].classList.toggle('is-dirty', d.some(function (q) { return q === p || F[q].fd.in === p; })); });
		if (nav) nav.querySelectorAll('a[data-pm-tab]').forEach(function (a) { a.querySelector('.pm-p-nav__dot').hidden = !tabs[a.getAttribute('data-pm-tab')]; });
		Object.keys(subEls).forEach(function (t) {
			var on = {};
			d.forEach(function (p) { if (F[p].tab === t) on[F[p].fd.group || 'Diğer'] = true; });
			Object.keys(subEls[t].btns).forEach(function (g) { subEls[t].btns[g].querySelector('.pm-p-sub__dot').hidden = !on[g]; });
		});
		if (n) justSaved = false;
		stEl.className = 'pm-p-bar__st' + (n ? ' is-dirty' : (justSaved ? ' is-ok' : ''));
		stEl.textContent = n ? n + ' kaydedilmemiş değişiklik' : (justSaved ? 'Tüm değişiklikler kaydedildi' : '');
		saveBtn.disabled = !n || saving;
		saveBtn.textContent = saving ? 'Kaydediliyor…' : 'Kaydet';
		discBtn.hidden = !n || saving;
		secs.style.setProperty('--pm-sk-acc', hex(cur['tokens.primary']) || '#df352e');
	}

	/* ───── Alan çizimleri ───── */
	function control(fd, id, L) {
		var p = fd.path, v = cur[p];
		function set(nv) { cur[p] = nv; refresh(); }
		var w;
		switch (fd.type) {
			case 'richtext':
				// Biçimli metin: WordPress editörü (TinyMCE + Metin sekmesi); editör yoksa düz HTML alanı.
				w = el('textarea', { id: id, rows: 8, 'class': 'large-text pm-p-rte' });
				w.value = v == null ? '' : v;
				w.addEventListener('input', function () { set(w.value); });
				if (window.wp && wp.editor && wp.editor.initialize) {
					setTimeout(function () {
						if (!document.body.contains(w)) return;
						wp.editor.initialize(id, {
							tinymce: {
								wpautop: true,
								toolbar1: 'formatselect,bold,italic,bullist,numlist,link,unlink,undo,redo',
								toolbar2: '',
								block_formats: 'Paragraf=p;Başlık 3=h3;Başlık 4=h4',
								setup: function (ed) { ed.on('change keyup input undo redo', function () { set(wp.editor.getContent(id)); }); }
							},
							quicktags: true,
							mediaButtons: false
						});
					}, 0);
				}
				return w;
			case 'textarea':
				w = el('textarea', { id: id, rows: 4, 'class': 'large-text' });
				w.value = v == null ? '' : v;
				w.addEventListener('input', function () { set(w.value); });
				return w;
			case 'code':
				w = el('textarea', { id: id, rows: 10, 'class': 'large-text code pm-p-code', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', placeholder: fd.ph || '' });
				w.value = v == null ? '' : v;
				w.addEventListener('input', function () { set(w.value); });
				w.addEventListener('keydown', function (e) { // Sekme tuşu girinti ekler (odaktan çıkmak için Esc sonra Tab).
					if (e.key !== 'Tab' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || w.dataset.esc) { delete w.dataset.esc; return; }
					e.preventDefault(); var a = w.selectionStart, b = w.selectionEnd; w.setRangeText('\t', a, b, 'end'); set(w.value);
				});
				w.addEventListener('keyup', function (e) { if (e.key === 'Escape') w.dataset.esc = '1'; });
				return w;
			case 'number': return number(fd, id, v, set, L.unit);
			case 'toggle': return toggle(id, v, set);
			case 'select': return fd.cards ? cards(fd, id, v, set) : choice(fd, id, v, set);
			case 'color': return color(fd, id, v, set);
			case 'image': return image(id, v, set);
			case 'link': return link(id, v, set);
			case 'repeater': return repeater(fd, id, v, set);
			case 'order': return order(fd, id, v, set);
			case 'checks': return checks(fd, id, v, set);
			default:
				w = el('input', fd.secret ? { type: 'password', id: id, 'class': 'regular-text', autocomplete: 'new-password', spellcheck: 'false' } : { type: 'text', id: id, 'class': 'regular-text' });
				w.value = Array.isArray(v) ? v.join(', ') : (v == null ? '' : v);
				if (fd.placeholder && !fd.secret) w.placeholder = fd.placeholder;
				w.addEventListener('input', function () { set(w.value); });
				return w;
		}
	}

	function number(fd, id, v, set, unit) {
		var has = fd.min != null && fd.max != null, r = null;
		var n = el('input', { type: 'number', id: id, min: fd.min, max: fd.max, step: 1, inputmode: 'numeric' });
		n.value = v === '' || v == null ? '' : v;
		var wrap = el('div', { 'class': 'pm-rg' });
		if (has) {
			r = el('input', { type: 'range', min: fd.min, max: fd.max, step: 1, 'aria-hidden': 'true', tabindex: '-1' });
			r.value = n.value === '' ? fd.min : n.value;
			r.addEventListener('input', function () { n.value = r.value; set(Number(r.value)); });
			wrap.appendChild(r);
		}
		n.addEventListener('input', function () {
			if (n.value === '') { set(''); return; }
			if (r) r.value = n.value;
			set(Number(n.value));
		});
		n.addEventListener('change', function () { // Sınır dışını sınıra çek (sunucu da aynısını yapar).
			if (n.value === '' || !has) return;
			var x = Math.min(fd.max, Math.max(fd.min, Number(n.value)));
			if (x !== Number(n.value)) { n.value = x; if (r) r.value = x; set(x); }
		});
		wrap.appendChild(el('span', { 'class': 'pm-rg__n' }, [n, unit ? el('span', { 'class': 'pm-rg__u', text: unit }) : null]));
		return wrap;
	}

	function toggle(id, v, set) {
		var cb = el('input', { type: 'checkbox', id: id, role: 'switch' });
		cb.checked = norm({ type: 'toggle' }, v);
		var st = el('span', { 'class': 'pm-sw__s', text: cb.checked ? 'Açık' : 'Kapalı' });
		cb.addEventListener('change', function () { st.textContent = cb.checked ? 'Açık' : 'Kapalı'; set(cb.checked); });
		return el('label', { 'class': 'pm-sw' }, [cb, el('span', { 'class': 'pm-sw__t', 'aria-hidden': 'true' }), st]);
	}

	function isSeg(fd) { // Az ve kısa seçenek: açılır liste yerine yan yana düğmeler.
		var o = opts(fd), len = o.reduce(function (s, x) { return s + x.l.length; }, 0);
		return fd.type === 'select' && !fd.cards && o.length >= 2 && o.length <= 4 && len <= 72;
	}
	function choice(fd, id, v, set) {
		var o = opts(fd);
		if (isSeg(fd)) {
			var g = el('div', { 'class': 'pm-seg', role: 'radiogroup', id: id, 'aria-labelledby': id + '-l' });
			o.forEach(function (x) {
				var b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(x.v === String(v == null ? '' : v)), text: x.l });
				b.addEventListener('click', function () {
					g.querySelectorAll('button').forEach(function (y) { y.setAttribute('aria-checked', String(y === b)); });
					set(x.v);
				});
				g.appendChild(b);
			});
			return g;
		}
		var s = el('select', { id: id });
		o.forEach(function (x) {
			var op = el('option', { value: x.v, text: x.l });
			if (x.v === String(v == null ? '' : v)) op.selected = true;
			s.appendChild(op);
		});
		s.addEventListener('change', function () { set(s.value); });
		return s;
	}

	/* Varyant kartları: her bilinen varyant için küçük şematik çizim (100×60 birimlik tuval; [sınıf, x, y, g, y]). */
	var SK = {
		header: {
			'search-center': [['w', 0, 0, 100, 36], ['l', 0, 0, 100, 6], ['m', 70, 2, 25, 2], ['d', 5, 13, 16, 7], ['ab', 26, 11, 46, 11], ['a', 65, 13, 6, 7], ['m', 79, 14, 5, 5], ['m', 86, 14, 5, 5], ['m', 93, 14, 4, 5], ['l', 0, 28, 100, 8], ['m', 5, 30.5, 10, 3], ['m', 18, 30.5, 10, 3], ['m', 31, 30.5, 10, 3], ['m', 44, 30.5, 10, 3], ['i', 5, 42, 90, 14]],
			'two-row': [['w', 0, 0, 100, 34], ['l', 0, 0, 100, 9], ['m', 5, 3, 9, 3], ['m', 17, 3, 9, 3], ['m', 29, 3, 9, 3], ['m', 41, 3, 9, 3], ['d', 5, 17, 16, 7], ['ab', 26, 15, 46, 11], ['a', 77, 15, 18, 11], ['i', 5, 42, 90, 14]],
			compact: [['w', 0, 0, 100, 20], ['d', 5, 7, 13, 6], ['m', 23, 8.5, 8, 3], ['m', 34, 8.5, 8, 3], ['m', 45, 8.5, 8, 3], ['b', 60, 6, 22, 8], ['m', 86, 7.5, 4, 5], ['m', 92, 7.5, 4, 5], ['i', 5, 26, 90, 30]]
		},
		'product-card': {
			shadow: cardPair('c', 8, 6, 39, 48, 0),
			bordered: cardPair('cb', 8, 6, 42, 48, 0, 42),
			classic: cardPair('cb', 8, 4, 39, 52, 1),
			minimal: [['i', 8, 6, 39, 30], ['m', 8, 40, 30, 3], ['a', 8, 46, 14, 4], ['i', 53, 6, 39, 30], ['m', 53, 40, 30, 3], ['a', 53, 46, 14, 4]],
			list: [0, 19, 38].reduce(function (a, y) { return a.concat([['cb', 6, y + 4, 88, 15], ['i', 8, y + 6, 14, 11], ['m', 26, y + 7.5, 40, 3], ['l', 26, y + 12.5, 30, 3], ['a', 76, y + 9, 14, 5]]); }, []),
			centered: [8, 53].reduce(function (a, x) { return a.concat([['c', x, 6, 39, 48], ['i', x + 3, 9, 33, 24], ['m', x + 8, 36, 23, 3], ['d', x + 13, 42, 13, 4], ['a', x + 3, 48, 33, 4]]); }, []),
			icons: [8, 53].reduce(function (a, x, n) { return a.concat([['c', x, 6, 39, 48], ['i', x + 3, 9, 33, 30]], n ? [] : [['a', x + 9, 30, 6, 5], ['b', x + 16.5, 30, 6, 5], ['b', x + 24, 30, 6, 5]], [['m', x + 3, 42, 25, 3], ['d', x + 3, 47, 13, 4]]); }, []),
			slide: [8, 53].reduce(function (a, x, n) { return a.concat([['c', x, 6, 39, 48], ['i', x + 3, 9, 33, 30]], n ? [] : [['a', x + 3, 33, 33, 6]], [['m', x + 3, 42, 25, 3], ['d', x + 3, 47, 13, 4]]); }, []),
			expand: [['sh', 8, 4, 39, 56], ['c', 8, 4, 39, 56], ['i', 11, 7, 33, 24], ['m', 11, 34, 25, 3], ['d', 11, 39, 13, 4], ['l', 11, 45, 30, 2.5], ['a', 11, 51, 33, 5], ['c', 53, 6, 39, 40], ['i', 56, 9, 33, 24], ['m', 56, 36, 25, 3], ['d', 56, 41, 13, 4]]
		},
		'archive-body': {
			'sidebar-left': [['cb', 5, 5, 22, 50], ['m', 8, 9, 14, 3], ['l', 8, 15, 16, 2.5], ['l', 8, 20, 16, 2.5], ['l', 8, 25, 12, 2.5], ['m', 8, 33, 14, 3], ['l', 8, 39, 16, 2.5], ['l', 8, 44, 12, 2.5]].concat(tiles([31, 53, 75], [5, 31], 20, 24)),
			offcanvas: [['a', 5, 5, 18, 7], ['b', 70, 5, 25, 7]].concat(tiles([5, 28, 51, 74], [16, 38], 21, 19), [['dim', 30, 0, 70, 60], ['sh', 0, 0, 30, 60], ['m', 4, 6, 16, 3], ['l', 4, 13, 22, 2.5], ['l', 4, 18, 18, 2.5], ['l', 4, 23, 20, 2.5], ['m', 4, 31, 16, 3], ['l', 4, 38, 22, 2.5], ['l', 4, 43, 16, 2.5]]),
			top: [['b', 5, 5, 16, 7], ['b', 23, 5, 16, 7], ['b', 41, 5, 16, 7], ['b', 59, 5, 16, 7]].concat(tiles([5, 28, 51, 74], [16, 38], 21, 19))
		},
		'product-body': {
			'thumbs-bottom': [['i', 5, 5, 42, 36], ['i2', 5, 44, 9.5, 11], ['i2', 16, 44, 9.5, 11], ['i2', 27, 44, 9.5, 11], ['i2', 38, 44, 9, 11]].concat(info()),
			'thumbs-left': [['i2', 5, 5, 8, 10], ['i2', 5, 17, 8, 10], ['i2', 5, 29, 8, 10], ['i2', 5, 41, 8, 10], ['i', 15, 5, 33, 46]].concat(info()),
			grid: [['i', 5, 5, 21, 23], ['i', 27, 5, 21, 23], ['i', 5, 30, 21, 23], ['i', 27, 30, 21, 23]].concat(info())
		},
		footer: {
			columns: [['i', 5, 5, 90, 16], ['d', 0, 26, 100, 34]].concat([6, 30, 54, 78].reduce(function (a, x) { return a.concat([['fl', x, 31, 12, 3], ['fm', x, 37, 16, 2.5], ['fm', x, 42, 14, 2.5], ['fm', x, 47, 15, 2.5]]); }, []), [['fm', 6, 54, 88, 0.8]]),
			centered: [['i', 5, 5, 90, 16], ['d', 0, 26, 100, 34], ['fl', 42, 31, 16, 4], ['fm', 24, 39, 10, 2.5], ['fm', 37, 39, 10, 2.5], ['fm', 50, 39, 10, 2.5], ['fm', 63, 39, 10, 2.5], ['fm', 40, 46, 4, 4], ['fm', 46, 46, 4, 4], ['fm', 52, 46, 4, 4], ['fm', 35, 54, 30, 2]],
			minimal: [['i', 5, 5, 90, 30], ['l', 0, 42, 100, 18], ['m', 6, 49.5, 30, 3], ['m', 72, 49, 5, 4], ['m', 79, 49, 5, 4], ['m', 86, 49, 5, 4]]
		}
	};
	var GEN = [['i', 8, 8, 84, 26], ['m', 8, 40, 50, 4], ['l', 8, 48, 34, 3]];
	function cardPair(cls, x, y, w, h, button, step) {
		var out = [];
		[x, x + (step || 45)].forEach(function (cx) {
			out.push([cls, cx, y, w, h], ['i', cx + 3, y + 3, w - 6, h * 0.5], ['m', cx + 3, y + h * 0.5 + 6, w * 0.65, 3], [button ? 'd' : 'a', cx + 3, y + h * 0.5 + 12, w * 0.35, 4]);
			if (button) out.push(['a', cx + 3, y + h - 9, w - 6, 6]);
		});
		return out;
	}
	function tiles(xs, ys, w, h) {
		var out = [];
		ys.forEach(function (y) { xs.forEach(function (x) { out.push(['c', x, y, w, h], ['i', x + 2, y + 2, w - 4, h * 0.55], ['m', x + 2, y + h * 0.55 + 4, w * 0.6, 2.5], ['a', x + 2, y + h * 0.55 + 8, w * 0.35, 2.5]); }); });
		return out;
	}
	function info() { return [['d', 54, 6, 36, 4], ['l', 54, 13, 28, 3], ['a', 54, 20, 16, 5], ['l', 54, 29, 40, 2.5], ['l', 54, 33.5, 34, 2.5], ['a', 54, 42, 40, 8]]; }
	function sketch(comp, v) {
		var spec = (SK[comp] || {})[v] || GEN, box = el('span', { 'class': 'pm-sk', 'aria-hidden': 'true' });
		spec.forEach(function (r) {
			var i = el('i', { 'class': r[0] });
			i.style.cssText = 'left:' + r[1] + '%;top:' + (r[2] / 0.6) + '%;width:' + r[3] + '%;height:' + (r[4] / 0.6) + '%';
			box.appendChild(i);
		});
		return box;
	}
	function cards(fd, id, v, set) {
		var g = el('div', { 'class': 'pm-vc', role: 'radiogroup', id: id, 'aria-labelledby': id + '-l' });
		opts(fd).forEach(function (o) {
			var b = el('button', { type: 'button', 'class': 'pm-vc__o', role: 'radio', 'aria-checked': String(o.v === String(v)) }, [sketch(fd.cards, o.v), el('span', { 'class': 'pm-vc__t', text: o.l })]);
			b.addEventListener('click', function () {
				g.querySelectorAll('.pm-vc__o').forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
				set(o.v);
			});
			g.appendChild(b);
		});
		return g;
	}

	/* Renk: WordPress renk seçici + hazır renkler. */
	var PRESETS = ['#df352e', '#e8590c', '#f59f00', '#2f9e44', '#0c8599', '#1971c2', '#2c428b', '#7048e8', '#c2255c', '#242424'];
	function color(fd, id, v, set) {
		var d = String(D.defaults[fd.path] || ''), list = PRESETS.slice();
		if (hex(d) && list.indexOf(d.toLowerCase()) < 0) list.unshift(d.toLowerCase());
		var inp = el('input', { type: 'text', id: id, 'class': 'pm-col__in', maxlength: 7, spellcheck: 'false' });
		inp.value = v == null ? '' : v;
		var sw = el('div', { 'class': 'pm-col__sw', role: 'group', 'aria-label': 'Hazır renkler' });
		function markSw(val) { sw.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-c') === String(val || '').toLowerCase())); }); }
		var jq = window.jQuery, picker = false;
		list.forEach(function (c) {
			var t = c === d.toLowerCase() ? 'Varsayılan renk (' + c + ')' : c;
			var b = el('button', { type: 'button', 'data-c': c, title: t, 'aria-label': t });
			b.style.background = c;
			b.addEventListener('click', function () {
				if (picker) jq(inp).wpColorPicker('color', c); else inp.value = c;
				set(c); markSw(c);
			});
			sw.appendChild(b);
		});
		markSw(v);
		mounts.push(function () {
			if (!jq || !jq.fn.wpColorPicker) { inp.addEventListener('input', function () { set(inp.value); markSw(inp.value); }); return; }
			picker = true;
			jq(inp).wpColorPicker({
				defaultColor: hex(d) ? d : false,
				change: function (e, ui) { var c = ui.color.toString(); set(c); markSw(c); },
				clear: function () { setTimeout(function () { set(inp.value); markSw(inp.value); }, 0); }
			});
		});
		return el('div', { 'class': 'pm-col' }, [inp, sw]);
	}

	/* Görsel: medya kütüphanesinden seçim + önizleme. */
	function image(id, v, set) {
		var wrap = el('div', { 'class': 'pm-img' });
		function paint(nid) {
			wrap.textContent = '';
			var prev = el('div', { 'class': 'pm-img__p' });
			if (nid && D.imgs[nid]) prev.appendChild(el('img', { src: D.imgs[nid], alt: '' }));
			else if (nid) prev.appendChild(el('span', { text: '#' + nid }));
			else prev.appendChild(icon('dashicons-format-image'));
			wrap.appendChild(prev);
			var pick = btn(nid ? 'Değiştir' : 'Görsel seç', 'Medya kütüphanesinden görsel seç', function () {
				if (!window.wp || !wp.media) return;
				var fr = wp.media({ title: 'Görsel seç', library: { type: 'image' }, multiple: false, button: { text: 'Bu görseli kullan' } });
				fr.on('select', function () {
					var a = fr.state().get('selection').first().toJSON();
					var s = a.sizes || {};
					D.imgs[a.id] = (s.medium || s.thumbnail || s.full || a).url;
					set(a.id); paint(a.id);
				});
				fr.open();
			});
			pick.id = id;
			wrap.appendChild(el('div', { 'class': 'pm-img__b' }, [pick, nid ? btn('Kaldır', 'Görseli kaldır', function () { set(0); paint(0); }, 'button-link-delete') : null]));
		}
		paint(Number(v) || 0);
		return wrap;
	}

	/* Bağlantı: metin + adres + yeni sekme. */
	function link(id, v, set) {
		var o = v && typeof v === 'object' && !Array.isArray(v) ? v : { url: typeof v === 'string' ? v : '', label: '', new_tab: false };
		var lab = el('input', { type: 'text', id: id, placeholder: 'Düğme metni (ör. Kampanyalar)' });
		var url = el('input', { type: 'text', placeholder: '/kampanyalar/ ya da https://…', 'aria-label': 'Bağlantı adresi' });
		var nt = el('input', { type: 'checkbox' });
		lab.value = o.label || ''; url.value = o.url || ''; nt.checked = !!o.new_tab;
		function upd() { set({ url: url.value, label: lab.value, new_tab: nt.checked }); }
		[lab, url].forEach(function (x) { x.addEventListener('input', upd); });
		nt.addEventListener('change', upd);
		return el('div', { 'class': 'pm-link' }, [el('div', { 'class': 'pm-link__r' }, [lab, url]), el('label', {}, [nt, ' Yeni sekmede aç'])]);
	}

	/* Tekrarlayan satırlar (güven kutuları, üyelik avantajları, sosyal bağlantılar, liste sayfaları). */
	var SUBL = { icon: 'Simge', title: 'Başlık', text: 'Metin', url: 'Bağlantı', slug: 'Adres', type: 'Liste türü' };
	function subDef(sf) {
		if (sf.default !== undefined) return clone(sf.default);
		if (sf.type === 'link') return { url: '', label: '', new_tab: false };
		if (sf.type === 'select' && sf.options && sf.options.length) return opts(sf)[0].v;
		return '';
	}
	function iconSel(val, onchange) {
		var svg = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use');
		svg.setAttribute('aria-hidden', 'true'); svg.appendChild(use);
		function paint(n) { use.setAttribute('href', D.sprite + '#' + n); svg.style.visibility = n ? 'visible' : 'hidden'; }
		var s = el('select', {});
		[''].concat(D.icons || []).forEach(function (n) {
			var op = el('option', { value: n, text: n || '— Yok —' });
			if (n === val) op.selected = true;
			s.appendChild(op);
		});
		s.addEventListener('change', function () { paint(s.value); onchange(s.value); });
		paint(val);
		return el('div', { 'class': 'pm-ic' }, [svg, s]);
	}
	function subfield(sf, row, commit, onTitle) {
		if (row[sf.key] === undefined) row[sf.key] = subDef(sf);
		var v = row[sf.key], w, uid = 'pm-s-' + Math.random().toString(36).slice(2, 8);
		function set(nv) { row[sf.key] = nv; commit(); }
		switch (sf.type) {
			case 'icon':
				w = iconSel(String(v || ''), set);
				w.querySelector('select').id = uid;
				break;
			case 'select':
				w = el('select', { id: uid });
				opts(sf).forEach(function (x) { var op = el('option', { value: x.v, text: x.l }); if (x.v === String(v)) op.selected = true; w.appendChild(op); });
				w.addEventListener('change', function () { set(w.value); });
				break;
			case 'link':
				var o = v && typeof v === 'object' && !Array.isArray(v) ? v : { url: typeof v === 'string' ? v : '', label: '', new_tab: false };
				row[sf.key] = o;
				var u = el('input', { type: 'text', id: uid, placeholder: 'https://…' }), nt = el('input', { type: 'checkbox' });
				u.value = o.url || ''; nt.checked = !!o.new_tab;
				u.addEventListener('input', function () { o.url = u.value; commit(); });
				nt.addEventListener('change', function () { o.new_tab = nt.checked; commit(); });
				w = el('div', {}, [u, el('label', { 'class': 'pm-rep__nt' }, [nt, ' Yeni sekmede aç'])]);
				break;
			default:
				w = el('input', { type: 'text', id: uid });
				w.value = v == null ? '' : v;
				w.addEventListener('input', function () { set(w.value); if (onTitle && sf.key === 'title') onTitle(w.value); });
		}
		return el('div', { 'class': 'pm-rep__f' }, [el('label', { 'for': uid, text: sf.label || SUBL[sf.key] || sf.key }), w]);
	}
	function repeater(fd, id, v, set) {
		var rows = Array.isArray(v) ? clone(v) : [], wrap = el('div', { 'class': 'pm-rep', id: id, role: 'group', 'aria-labelledby': id + '-l' });
		function commit() { set(clone(rows)); }
		function rowTitle(r) { return String(r.title || (r.url && r.url.url) || r.slug || (OPTL[r.icon] || '') || ''); }
		function paint() {
			wrap.textContent = '';
			if (!rows.length) wrap.appendChild(el('p', { 'class': 'pm-rep__empty', text: 'Henüz satır yok.' }));
			rows.forEach(function (row, i) {
				var nm = el('span', { 'class': 'pm-rep__n' }, [el('b', { text: (i + 1) + '. ' }), document.createTextNode(rowTitle(row))]);
				var head = el('div', { 'class': 'pm-rep__h' }, [
					nm,
					btn('↑', 'Yukarı taşı', function () { if (i > 0) { rows.splice(i - 1, 0, rows.splice(i, 1)[0]); commit(); paint(); } }),
					btn('↓', 'Aşağı taşı', function () { if (i + 1 < rows.length) { rows.splice(i + 1, 0, rows.splice(i, 1)[0]); commit(); paint(); } }),
					btn('Sil', 'Bu satırı sil', function () { rows.splice(i, 1); commit(); paint(); }, 'button-link-delete')
				]);
				head.children[1].disabled = i === 0;
				head.children[2].disabled = i + 1 === rows.length;
				var body = el('div', { 'class': 'pm-rep__b' });
				(fd.fields || []).forEach(function (sf) {
					body.appendChild(subfield(sf, row, commit, function (t) { nm.lastChild.textContent = t; }));
				});
				wrap.appendChild(el('div', { 'class': 'pm-rep__row' }, [head, body]));
			});
			var full = fd.max && rows.length >= fd.max;
			var add = btn('+ Satır ekle', 'Yeni satır ekle', function () {
				var r = {};
				(fd.fields || []).forEach(function (sf) { r[sf.key] = subDef(sf); });
				rows.push(r); commit(); paint();
				var last = wrap.querySelectorAll('.pm-rep__row');
				last = last[last.length - 1];
				if (last) { var f = last.querySelector('input, select'); if (f) f.focus(); }
			});
			add.disabled = !!full;
			wrap.appendChild(el('div', { 'class': 'pm-rep__add' }, [add, fd.max ? el('span', { 'class': 'pm-rep__max', text: full ? 'En fazla ' + fd.max + ' satır eklenebilir.' : rows.length + ' / ' + fd.max }) : null]));
		}
		paint();
		return wrap;
	}

	/* Sıralama (ör. Ürün özeti sırası): seçeneklerin tamamı listelenir; boş değer = varsayılan sıra. Kayıtlı listede
	   olmayan (sonradan eklenmiş) seçenek, varsayılan sıradaki komşusunun hemen arkasında gösterilir (sitede de orada).
	   fd.hide = eşlik eden "checks" alanının yolu (gizlenen anahtarlar): her satırda Göster anahtarı o listeyi düzenler;
	   o alanın seçeneklerinde olmayan satır gizlenemez ("Her zaman görünür"). Sıra ve gizli liste ayrı kaydedilir. */
	function order(fd, id, v, set) {
		var all = opts(fd), keys = all.map(function (o) { return o.v; }), lab = {};
		all.forEach(function (o) { lab[o.v] = o.l; });
		var hp = fd.hide && F[fd.hide] ? fd.hide : '', hideLab = {};
		if (hp) opts(F[hp].fd).forEach(function (o) { hideLab[o.v] = o.l; });
		var wrap = el('div', { 'class': 'pm-ord', id: id, role: 'group', 'aria-labelledby': id + '-l' });
		function full(list) {
			var out = (Array.isArray(list) ? list : []).filter(function (k, i, a) { return keys.indexOf(k) > -1 && a.indexOf(k) === i; });
			keys.forEach(function (k, i) {
				if (out.indexOf(k) > -1) return;
				var at = 0;
				for (var j = i - 1; j >= 0; j--) { var p = out.indexOf(keys[j]); if (p > -1) { at = p + 1; break; } }
				out.splice(at, 0, k);
			});
			return out;
		}
		function hidden() { return hp && Array.isArray(cur[hp]) ? cur[hp].filter(function (k) { return k in hideLab; }) : []; }
		function setHidden(k, hide) {
			var h = hidden().filter(function (x) { return x !== k; });
			if (hide) h.push(k);
			// Seçenek sırasıyla saklanır (aynı küme = aynı değer; gereksiz "değişti" görünmesin).
			cur[hp] = Object.keys(hideLab).filter(function (x) { return h.indexOf(x) > -1; });
			refresh(); paint();
		}
		function note(k) { // Gizle seçeneğinin etiketi "Ad — ayrıca «…» ayarı açık olmalı" ise yalnız not kısmı.
			var h = hideLab[k] || '';
			return h.indexOf(lab[k]) === 0 ? h.slice(lab[k].length).replace(/^\s*—\s*/, '') : '';
		}
		var isDef = !(Array.isArray(v) && v.length), rows = full(v);
		function commit() { isDef = false; set(rows.slice()); paint(); }
		function paint() {
			wrap.textContent = '';
			var ol = el('ol', { 'class': 'pm-ord__l' }), hid = hidden();
			rows.forEach(function (k, i) {
				var up = btn('↑', 'Yukarı taşı', function () { rows.splice(i - 1, 0, rows.splice(i, 1)[0]); commit(); focusRow(i - 1, 0); });
				var dn = btn('↓', 'Aşağı taşı', function () { rows.splice(i + 1, 0, rows.splice(i, 1)[0]); commit(); focusRow(i + 1, 1); });
				up.disabled = i === 0; dn.disabled = i + 1 === rows.length;
				up.setAttribute('aria-label', lab[k] + ': yukarı taşı'); dn.setAttribute('aria-label', lab[k] + ': aşağı taşı');
				var off = hid.indexOf(k) > -1, n = note(k), sw = null;
				if (hp && (k in hideLab)) {
					var cb = el('input', { type: 'checkbox', role: 'switch', 'aria-label': lab[k] + ': ürün sayfasında göster' });
					cb.checked = !off;
					cb.addEventListener('change', function () {
						setHidden(k, !cb.checked);
						var r = wrap.querySelectorAll('.pm-ord__r')[i], c = r && r.querySelector('input');
						if (c) c.focus();
					});
					sw = el('label', { 'class': 'pm-sw pm-ord__sw', title: 'Kapalıyken bu bileşen ürün sayfasında basılmaz' }, [cb, el('span', { 'class': 'pm-sw__t', 'aria-hidden': 'true' }), el('span', { 'class': 'pm-sw__s', text: off ? 'Gizli' : 'Göster' })]);
				} else if (hp) {
					sw = el('span', { 'class': 'pm-ord__lock', title: 'Google Merchant: ürün adı, fiyat ve satın alma yolu sayfada olmalı', text: 'Her zaman görünür' });
				}
				ol.appendChild(el('li', { 'class': 'pm-ord__r' + (off ? ' is-off' : '') }, [
					el('span', { 'class': 'pm-ord__n' }, [document.createTextNode(lab[k]), n ? el('small', { 'class': 'pm-ord__note', text: n }) : null]),
					sw, up, dn
				]));
			});
			wrap.appendChild(ol);
			var reset = btn('Varsayılan sıra', 'Bugünkü sırayı geri getirir (Kaydet\'e basana kadar kaydedilmez; göster/gizle seçimine dokunmaz)', function () { isDef = true; rows = full([]); set([]); paint(); });
			reset.disabled = isDef;
			var st = (isDef ? 'Varsayılan sıra kullanılıyor.' : 'Özel sıra.') + (hid.length ? ' ' + hid.length + ' bileşen gizli.' : '');
			wrap.appendChild(el('div', { 'class': 'pm-ord__f' }, [reset, el('span', { 'class': 'pm-ord__st', text: st })]));
		}
		function focusRow(i, which) {
			var r = wrap.querySelectorAll('.pm-ord__r')[i], b = r && r.querySelectorAll('button')[which];
			if (b && !b.disabled) b.focus(); else if (r) r.querySelector('button:not([disabled])').focus();
		}
		paint();
		return wrap;
	}

	/* Çoklu seçim (checks): seçeneklerden işaretlenenlerin listesi. Bir sıralama alanının içinde düzenleniyorsa (fd.in)
	   kendi satırı çizilmez; tek başına kullanılırsa onay kutuları. */
	function checks(fd, id, v, set) {
		var list = Array.isArray(v) ? v.slice() : [], all = opts(fd);
		var wrap = el('div', { 'class': 'pm-chk', id: id, role: 'group', 'aria-labelledby': id + '-l' });
		all.forEach(function (o) {
			var cb = el('input', { type: 'checkbox' });
			cb.checked = list.indexOf(o.v) > -1;
			cb.addEventListener('change', function () {
				list = all.map(function (x) { return x.v; }).filter(function (x) { return x === o.v ? cb.checked : list.indexOf(x) > -1; });
				set(list.slice());
			});
			wrap.appendChild(el('label', { 'class': 'pm-chk__i' }, [cb, document.createTextNode(' ' + o.l)]));
		});
		return wrap;
	}

	/* ───── Satır ve bölüm ───── */
	function rowId(p) { return 'pm-f-' + p.replace(/[^a-z0-9_]+/gi, '-'); }
	function buildRow(fd) {
		var L = splitLabel(fd.label, fd.type), id = rowId(fd.path), wide = !!fd.cards || fd.type === 'repeater' || fd.type === 'order';
		var groupy = wide || isSeg(fd);
		var row = el('div', { 'class': 'pm-p-row' + (wide ? ' pm-p-row--wide' : ''), id: id, 'data-path': fd.path });
		row.appendChild(el('div', { 'class': 'pm-p-row__l' }, [
			groupy ? el('span', { 'class': 'pm-p-row__lt', id: id + '-c-l', text: L.main }) : el('label', { 'for': id + '-c', id: id + '-c-l', text: L.main }),
			L.help ? el('p', { 'class': 'pm-p-row__h', text: L.help }) : null
		]));
		row.appendChild(el('div', { 'class': 'pm-p-row__c' }, [control(fd, id + '-c', L)]));
		return row;
	}
	function flush() { var m = mounts; mounts = []; m.forEach(function (fn) { fn(); }); }
	function rerender(p) {
		if (F[p] && F[p].fd.in && F[F[p].fd.in]) p = F[p].fd.in; // Gömülü alan (ör. gizlenenler) sahibinin satırında çizilir.
		var old = rowEls[p];
		if (!old) return;
		var n = buildRow(F[p].fd);
		old.parentNode.replaceChild(n, old);
		rowEls[p] = n;
	}
		function groupOf(fd) { return fd.group || 'Diğer'; }
		function showSub(t, g) {
			var s = subEls[t];
			if (!s || !s.cards[g]) return;
			subView[t] = g;
			Object.keys(s.cards).forEach(function (k) {
				s.cards[k].hidden = k !== g;
				s.btns[k].classList.toggle('is-active', k === g);
				s.btns[k].setAttribute('aria-pressed', String(k === g));
			});
		}
		function buildSection(t) {
		var T = D.tabs[t], card = el('div', { 'class': 'pm-p-card pm-p-fields' }), body = [card];
		// Alt bölümlü sekme (alanlarda "group"): bölüm başına bir kart, üstte bölüm düğmeleri; kalabalık sekme parçalanır.
		var grouped = T.fields.some(function (fd) { return fd.group; }), cards = {}, btns = {}, bar = null;
		if (grouped) {
			bar = el('div', { 'class': 'pm-p-sub', role: 'group', 'aria-label': T.title + ' bölümleri' });
			body = [bar];
		}
		T.fields.forEach(function (fd) {
			if (fd.in && F[fd.in]) return; // Başka alanın içinde düzenlenir (ör. Ürün özeti sırasındaki Göster anahtarları).
			var box = card;
			if (grouped) {
				var g = groupOf(fd);
				if (!cards[g]) {
					cards[g] = el('div', { 'class': 'pm-p-card pm-p-fields' });
					body.push(cards[g]);
					btns[g] = el('button', { type: 'button', 'class': 'pm-p-sub__b' }, [el('span', { text: g }), el('span', { 'class': 'pm-p-sub__dot', hidden: true })]);
					btns[g].addEventListener('click', showSub.bind(null, t, g));
					bar.appendChild(btns[g]);
				}
				box = cards[g];
			}
			rowEls[fd.path] = buildRow(fd); box.appendChild(rowEls[fd.path]);
		});
		if (grouped) {
			subEls[t] = { cards: cards, btns: btns };
			showSub(t, cards[subView[t]] ? subView[t] : Object.keys(cards)[0]);
		}
		var reset = btn('', 'Bu bölümdeki ayarları varsayılan değerlerine döndürür (Kaydet\'e basana kadar kaydedilmez)', function () { resetTab(t); });
		reset.appendChild(icon('dashicons-image-rotate'));
		reset.appendChild(document.createTextNode(' Varsayılana dön'));
		return el('section', { 'class': 'pm-p-sec', 'data-tab': t, hidden: t !== view, 'aria-label': T.title }, [
			el('div', { 'class': 'pm-p-sec__head' }, [T.intro ? el('p', { 'class': 'pm-p-sec__intro', text: T.intro }) : el('span'), reset])
		].concat(body));
	}
	function buildAll() {
		secs.textContent = '';
		secEls = {}; rowEls = {}; subEls = {};
		Object.keys(D.tabs).forEach(function (t) { secEls[t] = buildSection(t); secs.appendChild(secEls[t]); });
		flush();
		refresh();
	}
	function resetTab(t) {
		var n = 0, g = subEls[t] ? subView[t] : ''; // Alt bölümlü sekmede yalnız açık bölüm döner.
		D.tabs[t].fields.forEach(function (fd) {
			if (g && groupOf(fd) !== g) return;
			if (!same(fd.path, cur[fd.path], D.defaults[fd.path])) { cur[fd.path] = clone(D.defaults[fd.path]); rerender(fd.path); n++; }
		});
		flush(); refresh();
		toast(n ? '"' + (g || D.tabs[t].title) + '" varsayılan değerlere döndü. Kalıcı olması için Kaydet\'e basın.' : 'Bu bölüm zaten varsayılan değerlerinde.');
	}
	function show(t, push) {
		if (!secEls[t]) return;
		view = t;
		Object.keys(secEls).forEach(function (k) { secEls[k].hidden = k !== t; });
		titleEl.textContent = D.tabs[t].title;
		setActive(t);
		if (push && new URLSearchParams(location.search).get('tab') !== t) history.pushState({ pmTab: t }, '', tabUrl(t));
	}
	function highlight(p) {
		if (F[p] && subEls[F[p].tab]) showSub(F[p].tab, groupOf(F[p].fd)); // Aranan alan kapalı alt bölümde olabilir.
		var r = rowEls[p];
		if (!r) return;
		r.scrollIntoView({ block: 'center', behavior: 'smooth' });
		r.classList.remove('is-hl'); void r.offsetWidth; r.classList.add('is-hl');
		var f = r.querySelector('input:not([type="hidden"]):not([type="range"]), select, textarea, button');
		setTimeout(function () { if (f) f.focus({ preventScroll: true }); }, 450);
	}
	window.addEventListener('popstate', function () {
		var t = new URLSearchParams(location.search).get('tab') || 'facts';
		if (secEls[t]) show(t, false);
	});

	/* ───── Kayıt ───── */
	function save() {
		var d = dirty();
		if (!d.length || saving) return;
		var payload = {};
		d.forEach(function (p) { payload[p] = cur[p]; });
		var sent = clone(payload);
		saving = true; refresh();
		var body = new FormData();
		body.append('action', 'pm_panel_save');
		body.append('nonce', D.nonce);
		body.append('values', JSON.stringify(payload));
		fetch(D.ajax, { method: 'POST', credentials: 'same-origin', body: body })
			.then(function (r) { return r.json().catch(function () { return { success: false, data: { message: 'Sunucudan beklenmeyen bir yanıt geldi (' + r.status + ').' } }; }); })
			.then(function (res) {
				if (!res || !res.success) throw new Error((res && res.data && res.data.message) || 'Kaydedilemedi.');
				Object.keys(res.data.imgs || {}).forEach(function (k) { D.imgs[k] = res.data.imgs[k]; });
				var nv = res.data.values || {};
				Object.keys(nv).forEach(function (p) {
					if (!F[p]) return;
					// Kayıt sırasında yeniden değiştirilen alana dokunma; diğerlerini sunucunun temizlediği değerle eşitle.
					var mine = Object.prototype.hasOwnProperty.call(sent, p) ? same(p, cur[p], sent[p]) : same(p, cur[p], base[p]);
					base[p] = nv[p];
					if (!mine) return;
					var diff = !same(p, cur[p], nv[p]);
					cur[p] = clone(nv[p]);
					if (diff) rerender(p);
				});
				flush();
				var m = document.getElementById('pm-p-merchant');
				if (m) m.style.display = res.data.merchant ? 'none' : '';
				justSaved = true;
				toast('Kaydedildi. Sitedeki tüm sayfalar güncellendi.');
			})
			.catch(function (err) { toast(err.message || 'Kaydedilemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.', true); })
			.then(function () { saving = false; refresh(); });
	}
	saveBtn.addEventListener('click', save);
	discBtn.addEventListener('click', function () {
		if (!window.confirm('Kaydedilmemiş tüm değişiklikler geri alınsın mı?')) return;
		cur = clone(base);
		buildAll();
		toast('Değişiklikler geri alındı.');
	});
	document.addEventListener('keydown', function (e) {
		if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); save(); }
	});
	window.addEventListener('beforeunload', function (e) {
		if (dirty().length) { e.preventDefault(); e.returnValue = ''; }
	});

	buildAll();
	setActive(view);
	var h = location.hash.match(/^#pm-f=(.+)$/);
	if (h) {
		var p = decodeURIComponent(h[1]);
		history.replaceState(null, '', location.pathname + location.search);
		if (F[p]) { show(F[p].tab, false); setTimeout(function () { highlight(p); }, 60); }
	}
})();
