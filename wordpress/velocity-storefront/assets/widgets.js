/* Velocity Storefront — native Elementor widget'larının çalışma-zamanı JS'i.
   Vanilla (jQuery bağımsız). İki iş: (1) Geri Sayım tik'i, (2) Sekmeli Ürünler sekme geçişi.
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

	function initAll(root) { initCountdowns(root); initTabs(root); }

	if (document.readyState !== "loading") { initAll(); }
	else { document.addEventListener("DOMContentLoaded", function () { initAll(); }); }

	// Elementor editörü: widget yerleştirilince/güncellenince yeniden başlat.
	if (window.jQuery) {
		window.jQuery(window).on("elementor/frontend/init", function () {
			if (!window.elementorFrontend || !elementorFrontend.hooks) { return; }
			elementorFrontend.hooks.addAction("frontend/element_ready/velocity-countdown.default", function ($el) { initCountdowns($el && $el[0]); });
			elementorFrontend.hooks.addAction("frontend/element_ready/velocity-products-tabs.default", function ($el) { initTabs($el && $el[0]); });
		});
	}
})();
