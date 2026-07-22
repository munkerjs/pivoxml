/* Velocity Storefront Theme — header etkileşimleri + sağdan sepet (offcanvas). */
(function ($) {
	"use strict";

	/* Drawer görünürlüğünün TEK kaynağı body.vt-cart-open sınıfıdır (perde de ondan görünür/tıklanır
	 * olur). Daha önce perdenin `hidden` özniteliği açılışta kaldırılıp kapanışta geri konmuyordu →
	 * kapandıktan sonra saydam ama tıklamaları yutan tam-ekran katman kalıyor, site tıklanamaz
	 * hale geliyordu. Bu yüzden `hidden` ile oynanmıyor. */
	function setCart(open) {
		document.body.classList.toggle("vt-cart-open", open);
		var d = document.querySelector(".vt-cart-drawer");
		if (d) d.setAttribute("aria-hidden", open ? "false" : "true");
	}
	function openCart() { setCart(true); }
	function closeCart() { setCart(false); }

	$(function () {
		var $body = $(document.body);

		// Kategori mega-menü (mobilde tıklama şart; masaüstünde CSS hover da var)
		$(".vt-cats-btn").on("click", function (e) { e.preventDefault(); $(this).closest(".vt-cats").toggleClass("open"); });
		$(document).on("click", function (e) {
			if (!$(e.target).closest(".vt-cats").length) $(".vt-cats").removeClass("open");
		});

		// Mobil menü
		// Mobil sol offcanvas menü (Kategoriler/Sayfalar). Burger açar, overlay/kapat kapatır.
		function openMmenu() { $body.addClass("vt-mmenu-open"); var a = document.querySelector(".vt-mmenu"); if (a) a.setAttribute("aria-hidden", "false"); }
		function closeMmenu() { $body.removeClass("vt-mmenu-open"); var a = document.querySelector(".vt-mmenu"); if (a) a.setAttribute("aria-hidden", "true"); }
		$body.on("click", ".vt-mobile-toggle", function (e) { e.preventDefault(); openMmenu(); });
		$body.on("click", ".vt-mmenu-close, .vt-mmenu-overlay", function () { closeMmenu(); });
		// Sekme geçişi (Kategoriler / Sayfalar)
		$body.on("click", ".vt-mmenu-tab", function () {
			var tab = $(this).data("tab");
			$(".vt-mmenu-tab").removeClass("is-active");
			$(this).addClass("is-active");
			$(".vt-mmenu-panel").each(function () { this.hidden = $(this).data("panel") !== tab; });
		});

		// Sepet drawer
		$body.on("click", ".vt-cart-toggle", function (e) { e.preventDefault(); openCart(); });
		$body.on("click", ".vt-cart-close, .vt-cart-overlay", function () { closeCart(); });

		// Arşiv filtre offcanvas (mobil): Filtreler butonu açar, perde/kapat kapatır.
		function closeFilters() { $body.removeClass("vt-filters-open"); }
		$body.on("click", ".vt-filters-toggle", function (e) { e.preventDefault(); $body.addClass("vt-filters-open"); });
		$body.on("click", ".vt-filters-close, .vt-filters-overlay", function () { closeFilters(); });

		$(document).on("keyup", function (e) { if (e.key === "Escape") { closeCart(); closeMmenu(); closeFilters(); $(".vt-cats").removeClass("open"); } });

		// AJAX sepete-ekleme sonrası drawer aç (arşiv + tekil)
		$body.on("added_to_cart", function () { openCart(); });

		// Footer accordion (mobil): başlığa basınca bloğu aç/kapa. Masaüstünde gövde daima açık (CSS).
		$body.on("click", ".vt-footer-toggle", function () {
			var $col = $(this).closest(".vt-footer-col"), open = !$col.hasClass("is-open");
			$col.toggleClass("is-open", open);
			$(this).attr("aria-expanded", open ? "true" : "false");
		});
		// aria-expanded yalnız mobilde anlamlı (masaüstünde gövde daima görünür → durum yanıltıcı olmasın).
		function syncFooterA11y() {
			var mobile = window.matchMedia("(max-width: 900px)").matches;
			$(".vt-footer-toggle").each(function () {
				if (mobile) { $(this).attr("aria-expanded", $(this).closest(".vt-footer-col").hasClass("is-open") ? "true" : "false"); }
				else { $(this).removeAttr("aria-expanded"); }
			});
		}
		syncFooterA11y();
		var footA11yT;
		$(window).on("resize", function () { clearTimeout(footA11yT); footA11yT = setTimeout(syncFooterA11y, 200); });

		// Sepet drawer içi adet güncelleme / satır silme (AJAX → vt_cart_update; fragment ile tazelenir).
		// Debounce timer'ı ve bekleyen değer HER SATIR İÇİN AYRI (key'e göre) tutulur — aksi halde bir
		// satırı düzenleyip 300ms içinde başka satıra dokununca ilkinin gönderimi iptal olurdu (kayıp).
		// Tek kilit (vtCartBusy): WC sepeti eşzamanlı yazıma güvenli değil → istekler sırayla drenlenir.
		var vtCartBusy = false, vtCartPending = {}, vtCartTimers = {};
		function vtCartNotice(msg) {
			var $d = $(".vt-cart-drawer"); if (!$d.length) return;
			$d.find(".vt-cart-notice").remove();
			var $n = $('<div class="vt-cart-notice" role="alert"></div>').text(msg);
			$d.find(".vt-cart-head").after($n);
			setTimeout(function () { $n.fadeOut(200, function () { $(this).remove(); }); }, 3500);
		}
		function vtCartFlushPending() {
			var keys = Object.keys(vtCartPending);
			if (!keys.length) return;
			var k = keys[0], q = vtCartPending[k];
			delete vtCartPending[k];
			vtCartSend(k, q);
		}
		function vtCartSend(key, qty) {
			if (!key) return;
			if (vtCartBusy) { vtCartPending[key] = qty; return; } // aynı key gelirse son değer kalır (doğru)
			vtCartBusy = true;
			$(".vt-cart-drawer").addClass("vt-cart-loading");
			$.ajax({ url: VT.ajaxUrl, method: "POST", timeout: 12000,
				data: { action: "vt_cart_update", nonce: VT.cartNonce, key: key, qty: qty } })
				.done(function (res) {
					if (res && res.success && res.data && res.data.fragments) {
						$.each(res.data.fragments, function (sel, val) { $(sel).replaceWith(val); });
						$body.trigger("wc_fragments_refreshed");
					} else {
						vtCartNotice((VT.i18n && VT.i18n.cartError) || "Could not update the cart. Please try again.");
					}
				})
				.fail(function () {
					vtCartNotice((VT.i18n && VT.i18n.cartError) || "Could not update the cart. Please try again.");
				})
				.always(function () {
					vtCartBusy = false; $(".vt-cart-drawer").removeClass("vt-cart-loading");
					vtCartFlushPending(); // bekleyen diğer satırları sırayla gönder
				});
		}
		// +/- ve manuel değişiklik: satır-bazlı debounce (300ms) → aynı satırın hızlı tıklamaları birleşir.
		function vtCartDebounced(key, qty) {
			if (!key) return;
			clearTimeout(vtCartTimers[key]);
			vtCartTimers[key] = setTimeout(function () { delete vtCartTimers[key]; vtCartSend(key, qty); }, 300);
		}
		$body.on("click", ".vt-ci-plus, .vt-ci-minus", function () {
			var $q = $(this).closest(".vt-ci-qty"), $inp = $q.find(".vt-ci-qval");
			var v = parseInt($inp.val(), 10) || 1;
			v = $(this).hasClass("vt-ci-plus") ? v + 1 : v - 1;
			if (v < 1) v = 1;
			$inp.val(v);
			vtCartDebounced($q.data("key"), v);
		});
		$body.on("change", ".vt-ci-qval", function () {
			var v = parseInt($(this).val(), 10);
			if (isNaN(v) || v < 1) v = 1;
			$(this).val(v);
			vtCartDebounced($(this).closest(".vt-ci-qty").data("key"), v);
		});
		// Silme anında (debounce yok) — beklenen ani tepki; yalnız O satırın bekleyen debounce'unu iptal et.
		$body.on("click", ".vt-ci-remove", function () {
			var key = $(this).data("key");
			if (key != null) { clearTimeout(vtCartTimers[key]); delete vtCartTimers[key]; }
			vtCartSend(key, 0);
		});

		// Tekil ürün formunu AJAX'a çevir (WooCommerce tekil sayfada varsayılan olarak sayfa yeniler)
		$body.on("submit", "form.cart", function (e) {
			var $form = $(this);
			// SADECE basit ürünleri AJAX'a çeviriyoruz. `wc-ajax=add_to_cart` ucu tek bir product_id +
			// quantity bekler:
			//   - varyasyonlu: seçilen öznitelikler (attribute_*) bu uca taşınmaz → sepete yanlış/eksik
			//     satır düşer;
			//   - gruplu: adetler quantity[child_id] dizisidir, ana ürün satın alınabilir değildir.
			// Bu iki tipte WooCommerce'in kendi form POST'una dokunmuyoruz (sayfa yenilenir, doğru çalışır).
			if ($form.hasClass("variations_form") || $form.find('input[name^="quantity["]').length) return;
			var $btn = $form.find(".single_add_to_cart_button");
			if ($btn.is(".disabled, [disabled]")) return;
			var productId = $form.find('[name="add-to-cart"]').val() || $btn.val();
			if (!productId) return;

			e.preventDefault();
			$btn.addClass("loading").prop("disabled", true);
			var data = $form.serializeArray();
			data.push({ name: "product_id", value: productId });

			var url = (window.wc_add_to_cart_params && wc_add_to_cart_params.wc_ajax_url)
				? wc_add_to_cart_params.wc_ajax_url.replace("%%endpoint%%", "add_to_cart")
				: "/?wc-ajax=add_to_cart";

			$.post(url, $.param(data))
				.done(function (res) {
					if (res && res.fragments) {
						$.each(res.fragments, function (key, val) { $(key).replaceWith(val); });
						$body.trigger("added_to_cart", [res.fragments, res.cart_hash, $btn]);
					} else if (res && res.error && res.product_url) {
						window.location = res.product_url;
					} else {
						window.location.reload();
					}
				})
				.fail(function () { window.location.reload(); })
				.always(function () { $btn.removeClass("loading").prop("disabled", false); });
		});

		/* ---- Ürün aksiyonları: favori / karşılaştır (localStorage) + link kopyala ---- */
		var LS = {
			get: function (k) { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch (e) { return []; } },
			set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* kota dolu */ } }
		};
		function toggleList(key, id, $btn, onLabel, offLabel) {
			var list = LS.get(key), i = list.indexOf(id);
			if (i > -1) { list.splice(i, 1); $btn.removeClass("is-on").find("span").text(offLabel); }
			else { list.push(id); $btn.addClass("is-on").find("span").text(onLabel); }
			LS.set(key, list);
			$(document.body).trigger("vt:list-changed", [key, list]);
		}
		// Sayfa açılışında mevcut durumu yansıt
		var T = (window.VT && VT.i18n) || {};
		$(".vt-wish-add, .vt-compare-add").each(function () {
			var $b = $(this), key = $b.hasClass("vt-wish-add") ? "vt_wishlist" : "vt_compare";
			if (LS.get(key).indexOf(String($b.data("id"))) > -1) $b.addClass("is-on").find("span").text(T.inList || "In list");
		});
		$body.on("click", ".vt-wish-add", function () {
			toggleList("vt_wishlist", String($(this).data("id")), $(this), T.inList || "In list", T.wish || "Add to Wishlist");
		});
		$body.on("click", ".vt-compare-add", function () {
			toggleList("vt_compare", String($(this).data("id")), $(this), T.inList || "In list", T.compare || "Compare");
		});
		function vtCopy(text, $btn) {
			var done = function () { if ($btn) { $btn.addClass("is-copied"); setTimeout(function () { $btn.removeClass("is-copied"); }, 1400); } };
			if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done).catch(function () { vtExec(text, done); }); }
			else { vtExec(text, done); } // https dışı / eski tarayıcı yedeği
		}
		function vtExec(text, done) {
			try { var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta); done(); } catch (e) { /* kopyalanamadı */ }
		}
		// Kart adet inputu: +/- ve butonun data-quantity'sini güncelle (WC AJAX bunu okur).
		$body.on("click", ".vt-qminus, .vt-qplus", function () {
			var $box = $(this).closest(".vt-loop-qty"), $inp = $box.find(".vt-qval");
			var min = parseInt($box.data("min"), 10) || 1, v = parseInt($inp.val(), 10) || min;
			v = $(this).hasClass("vt-qplus") ? v + 1 : Math.max(min, v - 1);
			$inp.val(v).trigger("change");
		});
		$body.on("change keyup", ".vt-qval", function () {
			var v = parseInt($(this).val(), 10) || 1;
			// Kart içindeki sepete-ekle bağlantısının adedini güncelle.
			$(this).closest("li.product").find("a.add_to_cart_button").attr("data-quantity", v);
		});
		$body.on("click", ".vt-copy-link", function () { vtCopy($(this).data("url"), $(this)); });
		// Gemini hazır soru kabul etmiyor → soruyu panoya kopyalayıp Gemini'yi aç.
		$body.on("click", ".vt-ai-btn[data-copy]", function () { vtCopy($(this).data("copy"), $(this)); });
	});
})(jQuery);
