/* Velocity Storefront — native Elementor widget'larının çalışma-zamanı JS'i.
   Vanilla (jQuery bağımsız). İşler: Geri Sayım tik'i · Sekmeli Ürünler geçişi · Hero Slider · Modal (Beden Rehberi).
   Elementor editöründe widget yeniden render olunca da yeniden başlatılır. */
(function () {
	"use strict";

	function each(list, fn) {
		for (var i = 0; i < list.length; i++) { fn(list[i], i); }
	}
	function pad(n) { return (n < 10 ? "0" : "") + n; }

	/* ------------------------------------------------------------ Geri Sayım */
	function cdTick(el) {
		var target = parseInt(el.getAttribute("data-deadline"), 10);
		if (!target) { return true; } // hedef yok → tik'e gerek yok
		var diff = target - Date.now();
		if (diff <= 0) {
			el.classList.add("is-expired");
			var msg = el.getAttribute("data-expired");
			if (msg) {
				var span = document.createElement("span");
				span.className = "vst-cd-expired";
				span.textContent = msg;
				el.innerHTML = "";
				el.appendChild(span);
			}
			return true; // dur
		}
		var s = Math.floor(diff / 1000);
		var d = Math.floor(s / 86400); s -= d * 86400;
		var h = Math.floor(s / 3600); s -= h * 3600;
		var m = Math.floor(s / 60); s -= m * 60;
		var map = { d: d, h: h, m: m, s: s };
		each(el.querySelectorAll(".vst-cd-num"), function (n) {
			var u = n.getAttribute("data-u");
			if (map[u] !== undefined) { n.textContent = u === "d" ? String(map[u]) : pad(map[u]); }
		});
		return false;
	}
	function initCountdowns(root) {
		each((root || document).querySelectorAll(".vst-countdown[data-deadline]"), function (el) {
			if (el.__vstCd) { return; }
			el.__vstCd = true;
			if (cdTick(el)) { return; }
			// !el.isConnected: Elementor editöründe widget yeniden render olunca eski node kopar →
			// eski interval kendini temizlesin (yoksa her düzenlemede yeni interval birikir).
			var iv = setInterval(function () { if (!el.isConnected || cdTick(el)) { clearInterval(iv); } }, 1000);
		});
	}

	/* ------------------------------------------------------------ Sekmeli Ürünler */
	function initTabs(root) {
		each((root || document).querySelectorAll(".vst-ptabs"), function (wrap) {
			if (wrap.__vstTabs) { return; }
			wrap.__vstTabs = true;
			var tabs = wrap.querySelectorAll(".vst-ptabs-tab");
			var panels = wrap.querySelectorAll(".vst-ptabs-panel");
			each(tabs, function (tab, i) {
				tab.addEventListener("click", function () {
					each(tabs, function (t) { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
					each(panels, function (p) { p.classList.remove("is-active"); });
					tab.classList.add("is-active");
					tab.setAttribute("aria-selected", "true");
					if (panels[i]) { panels[i].classList.add("is-active"); }
					// carousel.js gizli panelde track'i 0 ölçüp okları pasifleştirmişti; panel görünür
					// olunca resize yayınla → carousel.js init()→updateButtons tüm track'leri yeniden ölçer.
					window.dispatchEvent(new Event("resize"));
				});
			});
		});
	}

	/* ------------------------------------------------------------ Hero Slider (tek slayt) */
	function initSliders(root) {
		each((root || document).querySelectorAll(".vst-slider"), function (sl) {
			if (sl.__vstSlider) { return; }
			sl.__vstSlider = true;
			var track = sl.querySelector(".vst-slider-track");
			var slides = sl.querySelectorAll(".vst-slide");
			var n = slides.length;
			if (!track || n === 0) { return; }
			var dotsWrap = sl.querySelector(".vst-slider-dots");
			var idx = 0;
			var autoplay = sl.getAttribute("data-autoplay") === "1" && n > 1;
			var interval = Math.max(1500, parseInt(sl.getAttribute("data-interval"), 10) || 5000);
			var timer = null;

			function go(i) {
				var prev = idx;
				idx = (i % n + n) % n;
				// Son↔ilk sarma: düz indeks sarması (n-1→0 / 0→n-1) canlı geçişle TÜM slaytları geri
				// sardırırdı (~.5s geri-kayma flaşı). Sarma adımında geçişi kapat → anlık atla.
				var wrap = n > 1 && ((prev === n - 1 && idx === 0) || (prev === 0 && idx === n - 1));
				if (wrap) {
					track.style.transition = "none";
					track.style.transform = "translateX(" + (-idx * 100) + "%)";
					void track.offsetWidth; // reflow: transform'u geçişsiz uygula
					track.style.transition = ""; // stil sayfasındaki .5s geçişe geri dön
				} else {
					track.style.transform = "translateX(" + (-idx * 100) + "%)";
				}
				if (dotsWrap) {
					each(dotsWrap.children, function (dot, di) {
						dot.classList.toggle("is-active", di === idx);
						dot.setAttribute("aria-selected", di === idx ? "true" : "false");
					});
				}
			}
			function next() { go(idx + 1); }
			function prev() { go(idx - 1); }
			function stop() { if (timer) { clearInterval(timer); timer = null; } }
			function start() {
				stop();
				if (autoplay) { timer = setInterval(function () { if (!sl.isConnected) { stop(); return; } next(); }, interval); }
			}

			each(sl.querySelectorAll(".vst-slider-arrow"), function (btn) {
				btn.addEventListener("click", function () { (btn.getAttribute("data-dir") === "prev" ? prev : next)(); start(); });
			});
			if (dotsWrap) {
				each(dotsWrap.children, function (dot, di) { dot.addEventListener("click", function () { go(di); start(); }); });
			}

			sl.addEventListener("mouseenter", stop);
			sl.addEventListener("mouseleave", start);

			// Basit dokunmatik kaydırma.
			var x0 = null;
			track.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; stop(); }, { passive: true });
			track.addEventListener("touchend", function (e) {
				if (x0 === null) { return; }
				var dx = e.changedTouches[0].clientX - x0;
				if (Math.abs(dx) > 40) { (dx < 0 ? next : prev)(); }
				x0 = null; start();
			}, { passive: true });

			go(0);
			start();
		});
	}

	/* ------------------------------------------------------------ Modal (Beden Rehberi vb.) */
	function closeModal(m) { m.classList.remove("is-open"); document.documentElement.style.overflow = ""; }
	function initModals(root) {
		each((root || document).querySelectorAll("[data-vst-modal]"), function (btn) {
			if (btn.__vstModalBtn) { return; }
			btn.__vstModalBtn = true;
			btn.addEventListener("click", function () {
				var m = document.getElementById(btn.getAttribute("data-vst-modal"));
				if (m) { m.classList.add("is-open"); document.documentElement.style.overflow = "hidden"; }
			});
		});
		each((root || document).querySelectorAll(".vst-modal"), function (m) {
			if (m.__vstModal) { return; }
			m.__vstModal = true;
			// position:fixed, dönüşümlü (transform/filter) bir Elementor atası altında viewport yerine
			// o ataya göre konumlanır → overlay bozulur. Modalı body'ye taşı: hiçbir widget-sarmalayıcı
			// dönüşümü kapsayıcı-blok olamaz. id benzersiz → getElementById tetikleyiciden yine bulur.
			if (m.parentNode !== document.body) { document.body.appendChild(m); }
			m.addEventListener("click", function (e) {
				if (e.target === m || (e.target.closest && e.target.closest("[data-vst-modal-close]"))) { closeModal(m); }
			});
		});
	}

	function initAll(root) { initCountdowns(root); initTabs(root); initSliders(root); initModals(root); }

	if (document.readyState !== "loading") { initAll(); }
	else { document.addEventListener("DOMContentLoaded", function () { initAll(); }); }

	// Esc → açık modalı kapat (bir kez bağlanır).
	document.addEventListener("keydown", function (e) {
		if (e.key === "Escape") { each(document.querySelectorAll(".vst-modal.is-open"), function (m) { closeModal(m); }); }
	});

	// Elementor editörü: widget yerleştirilince/güncellenince yeniden başlat.
	if (window.jQuery) {
		window.jQuery(window).on("elementor/frontend/init", function () {
			if (!window.elementorFrontend || !elementorFrontend.hooks) { return; }
			var map = {
				"velocity-countdown": initCountdowns,
				"velocity-products-tabs": initTabs,
				"velocity-content-tabs": initTabs,
				"velocity-slider": initSliders,
				"velocity-size-guide": initModals,
				"velocity-offcanvas": initModals,
			};
			for (var name in map) {
				(function (fn) {
					elementorFrontend.hooks.addAction("frontend/element_ready/" + name + ".default", function ($el) { fn($el && $el[0]); });
				})(map[name]);
			}
		});
	}
})();
