/* Velocity Storefront Theme — header etkileşimleri + sağdan sepet (offcanvas). */
(function ($) {
	"use strict";

	/* Drawer görünürlüğünün TEK kaynağı body.vt-cart-open sınıfıdır (perde de ondan görünür/tıklanır
	 * olur). Daha önce perdenin `hidden` özniteliği açılışta kaldırılıp kapanışta geri konmuyordu →
	 * kapandıktan sonra saydam ama tıklamaları yutan tam-ekran katman kalıyor, site tıklanamaz
	 * hale geliyordu. Bu yüzden `hidden` ile oynanmıyor. */
	/* Erişilebilirlik: drawer/pencere açılınca odağı içine taşı (ilk odaklanabilir öğe = kapat butonu), kapanınca
	 * tetikleyiciye geri döndür; açıkken Tab / Shift+Tab İÇERİDE döner (odak tuzağı) — klavye/ekran-okuyucu
	 * kullanıcısı arkadaki sayfaya kaçmaz (aria-modal="true" sözü tutulur). */
	var vtLastFocus = null, vtTrapEl = null;
	var VT_FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
	document.addEventListener("keydown", function (e) {
		if (e.key !== "Tab" || !vtTrapEl) return;
		var f = Array.prototype.filter.call(vtTrapEl.querySelectorAll(VT_FOCUSABLE), function (x) { return x.offsetParent !== null || x === document.activeElement; });
		if (!f.length) { e.preventDefault(); return; }
		var first = f[0], last = f[f.length - 1];
		if (!vtTrapEl.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
		else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
		else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
	});
	function vtDrawerFocus(open, selector) {
		var el = document.querySelector(selector);
		vtTrapEl = open ? el : null;
		if (open) {
			vtLastFocus = document.activeElement;
			if (el) { var f = el.querySelector("button, a[href], input, [tabindex]"); if (f) { setTimeout(function () { try { f.focus(); } catch (e) { /* yoksay */ } }, 40); } }
		} else if (vtLastFocus && vtLastFocus.focus) {
			var prev = vtLastFocus; vtLastFocus = null; setTimeout(function () { try { prev.focus(); } catch (e) { /* yoksay */ } }, 0);
		}
	}

	function setCart(open) {
		document.body.classList.toggle("vt-cart-open", open);
		var d = document.querySelector(".vt-cart-drawer");
		if (d) d.setAttribute("aria-hidden", open ? "false" : "true");
		vtDrawerFocus(open, ".vt-cart-drawer");
	}
	function openCart() { setCart(true); }
	function closeCart() { setCart(false); }

	$(function () {
		var $body = $(document.body);

		// Kategori mega-menü (mobilde tıklama şart; masaüstünde CSS hover da var)
		$(".vt-cats-btn").on("click", function (e) { e.preventDefault(); var open = $(this).closest(".vt-cats").toggleClass("open").hasClass("open"); $(this).attr("aria-expanded", open ? "true" : "false"); });
		$(document).on("click", function (e) {
			if (!$(e.target).closest(".vt-cats").length) { $(".vt-cats").removeClass("open"); $(".vt-cats-btn").attr("aria-expanded", "false"); }
		});

		// Mobil menü
		// Mobil sol offcanvas menü (Kategoriler/Sayfalar). Burger açar, overlay/kapat kapatır.
		function openMmenu() { $body.addClass("vt-mmenu-open"); var a = document.querySelector(".vt-mmenu"); if (a) a.setAttribute("aria-hidden", "false"); vtDrawerFocus(true, ".vt-mmenu"); }
		function closeMmenu() { $body.removeClass("vt-mmenu-open"); var a = document.querySelector(".vt-mmenu"); if (a) a.setAttribute("aria-hidden", "true"); vtDrawerFocus(false, ".vt-mmenu"); }
		$body.on("click", ".vt-mobile-toggle", function (e) { e.preventDefault(); openMmenu(); });
		$body.on("click", ".vt-mmenu-close, .vt-mmenu-overlay", function () { closeMmenu(); });
		// Sekme geçişi (Kategoriler / Sayfalar)
		$body.on("click", ".vt-mmenu-tab", function () {
			var tab = $(this).data("tab");
			$(".vt-mmenu-tab").removeClass("is-active").attr("aria-selected", "false");
			$(this).addClass("is-active").attr("aria-selected", "true");
			$(".vt-mmenu-panel").each(function () { this.hidden = $(this).data("panel") !== tab; });
		});

		// Sepet drawer
		$body.on("click", ".vt-cart-toggle", function (e) { e.preventDefault(); openCart(); });
		$body.on("click", ".vt-cart-close, .vt-cart-overlay", function () { closeCart(); });

		// Arşiv filtre offcanvas (mobil): Filtreler butonu açar, perde/kapat kapatır.
		function closeFilters() { if (!$body.hasClass("vt-filters-open")) return; $body.removeClass("vt-filters-open"); vtDrawerFocus(false, ".vt-shop-sidebar"); }
		$body.on("click", ".vt-filters-toggle", function (e) { e.preventDefault(); $body.addClass("vt-filters-open"); vtDrawerFocus(true, ".vt-shop-sidebar"); });
		$body.on("click", ".vt-filters-close, .vt-filters-overlay", function () { closeFilters(); });

		$(document).on("keyup", function (e) { if (e.key === "Escape") { closeCart(); closeMmenu(); closeFilters(); setWish(false); if (typeof cmpClose === "function") cmpClose(); $(".vt-cats").removeClass("open"); } });

		// AJAX sepete-ekleme sonrası drawer aç (arşiv + tekil). Favori drawer'ından eklenmişse ÖNCE onu
		// kapat → iki drawer üst üste binmesin (favorideki ürünü sepete atınca favori kapanır, sepet açılır).
		$body.on("added_to_cart", function () { setWish(false); if (typeof cmpClose === "function") cmpClose(); openCart(); });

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
			var step = parseInt($inp.attr("data-step"), 10) || 1; // adet-artış miktarı N (min-adet)
			var v = parseInt($inp.val(), 10) || step;
			v = $(this).hasClass("vt-ci-plus") ? v + step : v - step;
			if (v < step) v = step;
			$inp.val(v);
			vtCartDebounced($q.data("key"), v);
		});
		$body.on("change", ".vt-ci-qval", function () {
			var $inp = $(this), step = parseInt($inp.attr("data-step"), 10) || 1;
			var v = parseInt($inp.val(), 10);
			if (isNaN(v) || v < step) v = step;
			v = Math.ceil(v / step) * step; // N'in katına yukarı yuvarla
			$inp.val(v);
			vtCartDebounced($inp.closest(".vt-ci-qty").data("key"), v);
		});
		// Silme anında (debounce yok) — beklenen ani tepki; yalnız O satırın bekleyen debounce'unu iptal et.
		$body.on("click", ".vt-ci-remove", function () {
			var key = $(this).data("key");
			if (key != null) { clearTimeout(vtCartTimers[key]); delete vtCartTimers[key]; }
			vtCartSend(key, 0);
		});

			// ---- Checkout: sağ sütun "Siparişiniz" özetinde ADET düzenleme → sepeti güncelle + WC özetini tazele.
			// vt_cart_update sepet adedini set eder; yanıtı yok sayıp `update_checkout` tetikleriz → WC review-order'ı
			// (bizim override) gerçek sepetle yeniden çizer. Handler'lar $body'ye delege → re-render sonrası da çalışır.
			if ($(".woocommerce-checkout").length) {
				var vtCoTimers = {};
				var vtCoSend = function (key, qty) {
					if (!key || qty < 1) return;
					$(".vt-co-table").addClass("vt-co-busy");
					$.ajax({ url: VT.ajaxUrl, method: "POST", timeout: 12000, data: { action: "vt_cart_update", nonce: VT.cartNonce, key: key, qty: qty } })
						.always(function () { $body.trigger("update_checkout"); });
				};
				$body.on("click", ".vt-co-plus, .vt-co-minus", function () {
					var $inp = $(this).closest(".vt-co-qtybox").find(".vt-co-qty");
					var step = parseInt($inp.attr("data-step"), 10) || 1;
					var v = parseInt($inp.val(), 10) || step;
					v = $(this).hasClass("vt-co-plus") ? v + step : Math.max(step, v - step);
					$inp.val(v);
					var vtCoKey = $inp.data("key"); clearTimeout(vtCoTimers[vtCoKey]); vtCoTimers[vtCoKey] = setTimeout(function () { vtCoSend(vtCoKey, v); }, 350);
				});
				$body.on("change", ".vt-co-qty", function () {
					var step = parseInt($(this).attr("data-step"), 10) || 1;
					var v = parseInt($(this).val(), 10); if (isNaN(v) || v < step) v = step;
					v = Math.ceil(v / step) * step;
					$(this).val(v);
					vtCoSend($(this).data("key"), v);
				});
			}

					// ---- Sepet sayfası: adet değişince gizli "Sepeti Güncelle" butonunu OTOMATİK tetikle (buton kaldırıldı, istek).
			if ($(".woocommerce-cart .woocommerce-cart-form").length) {
				var vtCartUpdTimer;
				$body.on("change", ".woocommerce-cart-form .qty", function () {
					clearTimeout(vtCartUpdTimer);
					vtCartUpdTimer = setTimeout(function () {
						var $b = $("button[name='update_cart']");
						if ($b.length) { $b.prop("disabled", false).trigger("click"); }
					}, 700);
				});
			}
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

		/* ---- Favoriler: zengin nesne listesi {id,name,url,img,price}; sağdan offcanvas. ---- */
		function wishGet() {
			// rev6 öncesi salt-id (string) kayıtlar ad/url içermez → boş kart olarak render olurdu; onları ele
			// (kullanıcı sonraki toggle'da LS.set ile temizlenir). Yalnız render edilebilir (adı/url'i olan) kayıtlar.
			return LS.get("vt_wishlist").map(function (it) {
				return (it && typeof it === "object") ? it : { id: String(it) };
			}).filter(function (it) { return it && it.id != null && (it.name || it.url); });
		}
		function wishIndex(list, id) { for (var i = 0; i < list.length; i++) { if (String(list[i].id) === String(id)) return i; } return -1; }
		function wishSyncCount() { var n = wishGet().length; $(".vt-wish-count").text(n > 0 ? n : ""); }
		function renderWishlist() {
			var $list = $(".vt-wish-list"); if (!$list.length) return;
			var list = wishGet();
			$(".vt-wish-empty").toggle(list.length === 0);
			$list.empty();
			list.forEach(function (it) {
				var $li = $('<li class="vt-wish-item"></li>').attr("data-id", it.id);
				var $a = $('<a class="vt-wi-img"></a>').attr("href", it.url || "#");
				if (it.img) $a.append($("<img>").attr("src", it.img).attr("alt", it.name || ""));
				var $info = $('<div class="vt-wi-info"></div>');
				$('<a class="vt-wi-name"></a>').attr("href", it.url || "#").text(it.name || "").appendTo($info);
				if (it.price) $('<div class="vt-wi-price"></div>').text(it.price).appendTo($info);
				// Sepete Ekle — WC'nin kendi AJAX add-to-cart'ını yeniden kullanır (ajax_add_to_cart sınıfı;
				// WC JS yoksa href="?add-to-cart=ID" ile sayfa-yenilemeli ekleme → nazik degrade).
				$('<a class="button add_to_cart_button ajax_add_to_cart vt-wi-cart" rel="nofollow"></a>')
					.attr("href", "?add-to-cart=" + encodeURIComponent(it.id))
					.attr("data-product_id", String(it.id))
					.attr("data-quantity", "1")
					.text(T.addCart || "Sepete Ekle")
					.appendTo($info);
				var $rm = $('<button type="button" class="vt-wi-remove"></button>').attr("aria-label", T.remove || "Ürünü kaldır").html("&times;");
				$li.append($a, $info, $rm);
				$list.append($li);
			});
		}
		function wishButtonsSync() {
			var list = wishGet();
			$(".vt-wish-add").each(function () {
				var on = wishIndex(list, $(this).data("id")) > -1;
				$(this).toggleClass("is-on", on).find("span").text(on ? (T.inList || "In list") : (T.wish || "Favorilere ekle"));
			});
		}
		wishButtonsSync();
		cmpButtons();
		/* Favoriler hesap senkronu (inc/wishlist.php). Yerel liste SAHİBİYLE tutulur (vt_wishlist_owner):
		 *  - sahipsiz (misafirken eklenenler) → girişte hesaba BİRLEŞTİRİLİR, sonra sahibi bu kullanıcı olur;
		 *  - sahibi bu kullanıcı → hesap listesi esastır (başka cihazda silinen geri gelmez);
		 *  - sahibi başka kullanıcı (ortak bilgisayar) → yerel liste atılır, hesabınki gelir;
		 *  - çıkış yapılmışsa ve liste birine aitse → temizlenir (sonraki ziyaretçi görmesin).
		 * Sunucudan okuma oturum başına bir kez; her değişiklik 500ms gecikmeyle hesaba yazılır. */
		var WS = (window.VT && VT.wishSync) || null, wishPushT;
		function lsRaw(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } return null; }
		function ssRaw(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } return null; }
		var wishOwner = lsRaw("vt_wishlist_owner");
		if (!WS && wishOwner) { lsRaw("vt_wishlist", null); lsRaw("vt_wishlist_owner", null); wishSyncCount(); wishButtonsSync(); }
		function wishPush() {
			if (!WS) return;
			clearTimeout(wishPushT);
			wishPushT = setTimeout(function () {
				var ids = wishGet().map(function (it) { return parseInt(it.id, 10); }).filter(function (n) { return n > 0; });
				$.ajax({ url: WS.url, method: "POST", contentType: "application/json", headers: { "X-WP-Nonce": WS.nonce }, data: JSON.stringify({ ids: ids }) });
			}, 500);
		}
		var wishUid = WS ? String(WS.user || "") : "";
		if (WS && !(wishOwner === wishUid && ssRaw("vt_wish_synced") === wishUid)) {
			$.ajax({ url: WS.url, dataType: "json", headers: { "X-WP-Nonce": WS.nonce } }).done(function (d) {
				var merged = ((d && d.items) || []).slice(), added = false;
				if (!wishOwner) { // misafir listesi → hesaba ekle
					wishGet().forEach(function (it) { if (wishIndex(merged, it.id) < 0) { merged.push(it); added = true; } });
				}
				LS.set("vt_wishlist", merged); lsRaw("vt_wishlist_owner", wishUid); wishOwner = wishUid; ssRaw("vt_wish_synced", wishUid);
				wishSyncCount(); renderWishlist(); wishButtonsSync();
				if (added) wishPush();
			}); // 403 (bayat nonce) / ağ hatası: sessizce yerel liste kalır
		} else if (WS && !wishOwner) { lsRaw("vt_wishlist_owner", wishUid); }
		$body.on("click", ".vt-wish-add", function () {
			var $b = $(this), list = wishGet(), i = wishIndex(list, $b.data("id"));
			if (i > -1) { list.splice(i, 1); $b.removeClass("is-on").find("span").text(T.wish || "Favorilere ekle"); }
			else {
				list.push({ id: String($b.data("id")), name: $b.attr("data-name") || "", url: $b.attr("data-url") || "", img: $b.attr("data-img") || "", price: $b.attr("data-price") || "" });
				$b.addClass("is-on").find("span").text(T.inList || "In list");
			}
			LS.set("vt_wishlist", list); wishSyncCount(); renderWishlist(); wishPush();
		});
		/* ---- Karşılaştırma: liste = ürün id'leri (localStorage vt_compare, en fazla VT.compareMax). Tablo verisi
		 * inc/compare.php REST ucundan; satırlar fiyat/stok/marka/SKU + TÜM görünür niteliklerin birleşimi.
		 * Paylaşılabilir bağlantı: ?vt-compare=12,44 → liste o ürünler olur ve tablo açılır. ---- */
		var CMP_MAX = (window.VT && VT.compareMax) || 6, cmpData = null;
		function fmtN(str, n) { return String(str || "").replace("%d", n); }
		function cmpGet() { return LS.get("vt_compare").map(String).filter(function (x) { return /^\d+$/.test(x); }); }
		function cmpSet(list) { LS.set("vt_compare", list); cmpButtons(); cmpSync(); }
		function cmpButtons() {
			var list = cmpGet();
			$(".vt-compare-add").each(function () {
				var $b = $(this), on = list.indexOf(String($b.data("id"))) > -1;
				$b.toggleClass("is-on", on).find("span").text(on ? (T.inList || "In list") : (T.compare || "Compare"));
			});
		}
		function vtNotice(msg) {
			var $n = $(".vt-notice");
			if (!$n.length) $n = $('<div class="vt-notice" role="status" aria-live="polite"></div>').appendTo($body);
			$n.text(msg).addClass("is-on");
			clearTimeout(vtNotice.t); vtNotice.t = setTimeout(function () { $n.removeClass("is-on"); }, 2600);
		}
		function cmpSync() {
			if (window.VT && VT.compareOn === false) { $(".vt-cmp-bar").remove(); return; } // karşılaştırma kapalı
			var n = cmpGet().length;
			$(".vt-compare-count").text(n > 0 ? n : "");
			var $bar = $(".vt-cmp-bar");
			if (!n || $body.hasClass("vt-cmp-open")) { $bar.remove(); return; }
			if (!$bar.length) {
				$bar = $('<div class="vt-cmp-bar" role="region"></div>').attr("aria-label", T.cmpTitle || "Product Comparison");
				$('<span class="vt-cmp-bar-txt"></span>').appendTo($bar);
				$('<button type="button" class="button vt-cmp-bar-open"></button>').text(T.cmpOpen || "Compare now").appendTo($bar);
				$('<button type="button" class="vt-cmp-bar-clear"></button>').text(T.cmpClear || "Clear list").appendTo($bar);
				$body.append($bar);
			}
			$bar.find(".vt-cmp-bar-txt").text(fmtN(T.cmpCount || "%d products in comparison", n));
		}
		function cmpModal() {
			var $m = $(".vt-cmp-modal");
			if ($m.length) return $m;
			$m = $('<div class="vt-cmp-modal" aria-hidden="true"><div class="vt-cmp-overlay"></div>'
				+ '<div class="vt-cmp-panel" role="dialog" aria-modal="true"><div class="vt-cmp-head"><h2 class="vt-cmp-title"></h2>'
				+ '<label class="vt-cmp-diff"><input type="checkbox"><span></span></label>'
				+ '<button type="button" class="vt-cmp-share"></button><button type="button" class="vt-cmp-clear"></button>'
				+ '<button type="button" class="vt-cmp-close">&times;</button></div><div class="vt-cmp-body"></div></div></div>');
			$m.find(".vt-cmp-title").text(T.cmpTitle || "Product Comparison");
			$m.find(".vt-cmp-diff span").text(T.cmpDiff || "Show only differences");
			$m.find(".vt-cmp-share").text(T.cmpShare || "Copy link");
			$m.find(".vt-cmp-clear").text(T.cmpClear || "Clear list");
			$m.find(".vt-cmp-close").attr("aria-label", T.close || "Close");
			$m.find(".vt-cmp-panel").attr("aria-label", T.cmpTitle || "Product Comparison");
			return $m.appendTo($body);
		}
		function cmpOpen() {
			if (window.VT && VT.compareOn === false) return;
			var $m = cmpModal();
			$body.addClass("vt-cmp-open"); $m.attr("aria-hidden", "false");
			cmpSync(); vtDrawerFocus(true, ".vt-cmp-panel");
			cmpLoad();
		}
		function cmpClose() {
			if (!$body.hasClass("vt-cmp-open")) return;
			$body.removeClass("vt-cmp-open"); $(".vt-cmp-modal").attr("aria-hidden", "true");
			vtDrawerFocus(false, ".vt-cmp-panel"); cmpSync();
		}
		function cmpMsg(cls, txt) { $(".vt-cmp-body").empty().append($("<p></p>").addClass(cls).text(txt)); }
		function cmpLoad() {
			var ids = cmpGet();
			if (!ids.length) { cmpData = null; cmpMsg("vt-cmp-empty", T.cmpEmpty || ""); return; }
			cmpMsg("vt-cmp-loading", T.loading || "…");
			$.getJSON(VT.compareUrl, { ids: ids.join(",") })
				.done(function (d) {
					cmpData = d || { products: [], rows: [] };
					// Yayından kalkmış/silinmiş ürünler listeden düşer.
					var alive = (cmpData.products || []).map(function (p) { return String(p.id); });
					if (alive.length !== ids.length) cmpSet(ids.filter(function (id) { return alive.indexOf(id) > -1; }));
					cmpRender();
				})
				.fail(function () { cmpMsg("vt-cmp-error", T.cmpError || "Error"); });
		}
		function cmpCell(p, key) {
			if (key === "stock") return p.stock || "";
			if (key === "rating") return p.rating ? "★ " + String(p.rating).replace(".", ",") + (p.reviews ? " (" + p.reviews + ")" : "") : "";
			if (key.indexOf("attr:") === 0) return (p.attributes && p.attributes[key.slice(5)]) || "";
			return p[key] == null ? "" : String(p[key]);
		}
		function cmpRender() {
			var prods = (cmpData && cmpData.products) || [];
			if (!prods.length) { cmpMsg("vt-cmp-empty", T.cmpEmpty || ""); return; }
			var $t = $('<table class="vt-cmp-table"></table>'), $head = $("<tr></tr>").append('<th class="vt-cmp-corner" scope="col"></th>');
			prods.forEach(function (p) {
				var $th = $('<th scope="col" class="vt-cmp-prod"></th>');
				$('<button type="button" class="vt-cmp-rm"></button>').attr("data-id", p.id).attr("aria-label", T.remove || "Remove").html("&times;").appendTo($th);
				$('<a class="vt-cmp-img"></a>').attr("href", p.url).append($("<img>").attr({ src: p.image, alt: p.name, loading: "lazy" })).appendTo($th);
				$('<a class="vt-cmp-name"></a>').attr("href", p.url).text(p.name).appendTo($th);
				$('<div class="vt-cmp-price"></div>').html(p.price_html || "").appendTo($th); // sunucuda wp_kses_post'tan geçti
				var c = p.cart || {};
				var $btn = $('<a class="button vt-cmp-cart" rel="nofollow"></a>').attr("href", c.url || p.url).text(c.text || T.addCart || "Add to cart");
				if (c.ajax) $btn.addClass("add_to_cart_button ajax_add_to_cart").attr({ "data-product_id": String(p.id), "data-quantity": "1" });
				$btn.appendTo($th);
				$head.append($th);
			});
			$t.append($("<thead></thead>").append($head));
			var $tb = $("<tbody></tbody>");
			(cmpData.rows || []).forEach(function (r) {
				if (r.key === "price") return; // fiyat başlık hücresinde
				var vals = prods.map(function (p) { return cmpCell(p, r.key); });
				if (vals.every(function (v) { return !v; })) return; // hiçbir üründe yok
				var same = vals.every(function (v) { return v === vals[0]; });
				var $tr = $("<tr></tr>").toggleClass("is-same", same && prods.length > 1).append($('<th scope="row"></th>').text(r.label));
				vals.forEach(function (v, i) {
					var $td = $("<td></td>").text(v || "—");
					if (r.key === "stock") $td.addClass(prods[i].in_stock ? "is-in" : "is-out");
					$tr.append($td);
				});
				$tb.append($tr);
			});
			$t.append($tb);
			$(".vt-cmp-body").empty().append($('<div class="vt-cmp-scroll"></div>').append($t));
		}
		$body.on("click", ".vt-compare-add", function () {
			var id = String($(this).data("id")), list = cmpGet(), i = list.indexOf(id);
			if (i > -1) list.splice(i, 1);
			else if (list.length >= CMP_MAX) { vtNotice(fmtN(T.cmpMax || "Max %d", CMP_MAX)); return; }
			else list.push(id);
			cmpSet(list);
		});
		$body.on("click", ".vt-compare-toggle, .vt-cmp-bar-open", function (e) { e.preventDefault(); cmpOpen(); });
		$body.on("click", ".vt-cmp-close, .vt-cmp-overlay", function () { cmpClose(); });
		$body.on("click", ".vt-cmp-bar-clear, .vt-cmp-clear", function () { cmpSet([]); if (cmpData) { cmpData.products = []; cmpRender(); } });
		$body.on("change", ".vt-cmp-diff input", function () { $(".vt-cmp-modal").toggleClass("only-diff", this.checked); });
		$body.on("click", ".vt-cmp-rm", function () {
			var id = String($(this).data("id"));
			cmpSet(cmpGet().filter(function (x) { return x !== id; }));
			if (cmpData) { cmpData.products = (cmpData.products || []).filter(function (p) { return String(p.id) !== id; }); cmpRender(); }
		});
		$body.on("click", ".vt-cmp-share", function () {
			var url = location.origin + location.pathname + "?vt-compare=" + cmpGet().join(",");
			vtCopy(url, $(this)); vtNotice(T.copied || "Link copied");
		});
		(function () {
			var m = /[?&]vt-compare=([\d,]+)/.exec(location.search);
			if (m) {
				var ids = m[1].split(",").filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, CMP_MAX);
				if (ids.length) { cmpSet(ids); cmpOpen(); }
			} else { cmpSync(); }
		})();
		// Favoriler offcanvas: sayaç + aç/kapa/sil
		wishSyncCount();
		function setWish(open) { $body.toggleClass("vt-wish-open", open); var a = document.querySelector(".vt-wish-drawer"); if (a) a.setAttribute("aria-hidden", open ? "false" : "true"); vtDrawerFocus(open, ".vt-wish-drawer"); }
		$body.on("click", ".vt-wishlist-toggle", function (e) { e.preventDefault(); renderWishlist(); setWish(true); });
		$body.on("click", ".vt-wish-close, .vt-wish-overlay", function () { setWish(false); });
		$body.on("click", ".vt-wi-remove", function () {
			var id = $(this).closest(".vt-wish-item").data("id");
			LS.set("vt_wishlist", wishGet().filter(function (it) { return String(it.id) !== String(id); }));
			wishSyncCount(); renderWishlist(); wishPush();
			$('.vt-wish-add[data-id="' + id + '"]').removeClass("is-on").find("span").text(T.wish || "Favorilere ekle");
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
			// WooCommerce add-to-cart.js adedi $button.data() ile okur; jQuery .data() önbelleği ilk okumada
			// dolar ve .attr() değişikliklerini GÖRMEZ → 2. eklemede eski adet giderdi. .data() ile önbelleği güncelle.
			$(this).closest("li.product").find("a.add_to_cart_button").attr("data-quantity", v).data("quantity", v);
		});
		$body.on("click", ".vt-copy-link", function () { vtCopy($(this).data("url"), $(this)); });
		// Gemini hazır soru kabul etmiyor → soruyu panoya kopyalayıp Gemini'yi aç.
		$body.on("click", ".vt-ai-btn[data-copy]", function () { vtCopy($(this).data("copy"), $(this)); });

		/* ---- Tekil ürün: sepete-ekle adet input'una +/- butonu (WC .quantity input.qty sarılır) ---- */
		function vtSingleQty() {
			$(".single-product form.cart .quantity").each(function () {
				var $q = $(this);
				if ($q.hasClass("vt-qty-enh")) return;
				if (!$q.find("input.qty").length) return;
				$q.addClass("vt-qty-enh");
				$('<button type="button" class="vt-qtybtn vt-qtyminus" tabindex="-1" aria-label="' + (T.qtyMinus || "Decrease") + '">−</button>').prependTo($q);
				$('<button type="button" class="vt-qtybtn vt-qtyplus" tabindex="-1" aria-label="' + (T.qtyPlus || "Increase") + '">+</button>').appendTo($q);
			});
		}
		vtSingleQty();
		$body.on("click", ".vt-qtyplus, .vt-qtyminus", function () {
			var $inp = $(this).closest(".quantity").find("input.qty"); if (!$inp.length) return;
			var step = parseFloat($inp.attr("step")) || 1;
			var mn = $inp.attr("min"), mx = $inp.attr("max");
			var min = (mn !== undefined && mn !== "") ? parseFloat(mn) : 1;
			var max = (mx !== undefined && mx !== "") ? parseFloat(mx) : Infinity;
			var v = parseFloat($inp.val()); if (isNaN(v)) v = min;
			v = $(this).hasClass("vt-qtyplus") ? v + step : v - step;
			if (v < min) v = min;
			if (v > max) v = max;
			$inp.val(v).trigger("change");
		});

		/* ---- Ürün detay sekmeleri: mobilde dikey accordion (her panel kendi başlığıyla açılır) ---- */
		function vtMobileTabs() {
			var $wrap = $(".woocommerce-tabs"); if (!$wrap.length) return;
			var mobile = window.matchMedia("(max-width: 782px)").matches;
			if (mobile && !$wrap.hasClass("vt-tabs-acc")) {
				$wrap.addClass("vt-tabs-acc");
				var first = true;
				$wrap.find("ul.tabs > li > a").each(function () {
					var $a = $(this), target = $a.attr("href");
					if (!target || target.charAt(0) !== "#") return;
					var $panel = $wrap.find(target); if (!$panel.length) return;
					var $h = $('<button type="button" class="vt-tab-acc-h"></button>').text(($a.text() || "").trim()).attr("data-target", target);
					$panel.before($h);
					if (first) { $h.addClass("is-open"); $panel.show(); first = false; } else { $panel.hide(); }
				});
			} else if (!mobile && $wrap.hasClass("vt-tabs-acc")) {
				$wrap.removeClass("vt-tabs-acc");
				$wrap.find(".vt-tab-acc-h").remove();
				// Masaüstüne dönüşte WC varsayılan sekme durumuna dön: yalnız İLK panel görünür (aksi halde
				// display:'' TÜM panelleri açardı; WC'nin tabs JS'i resize dinlemediği için hepsi yığılı kalırdı).
				var $panels = $wrap.find(".panel, .woocommerce-Tabs-panel");
				$panels.css("display", "none").first().css("display", "");
				$wrap.find("ul.tabs > li").removeClass("active").first().addClass("active");
			}
		}
		$body.on("click", ".vt-tab-acc-h", function () {
			var $h = $(this), target = $h.attr("data-target"), open = !$h.hasClass("is-open");
			$h.toggleClass("is-open", open);
			$(target).slideToggle(180);
		});
		vtMobileTabs();

		/* ---- Sıralama (orderby): mobilde native select yerine alt-sayfa popup ---- */
		function vtOrderingMobile() {
			var mobile = window.matchMedia("(max-width: 600px)").matches;
			$(".woocommerce-ordering").each(function () {
				var $form = $(this), $sel = $form.find("select.orderby"); if (!$sel.length) return;
				if (mobile && !$form.hasClass("vt-ord-enh")) {
					$form.addClass("vt-ord-enh");
					$('<button type="button" class="vt-ord-trigger"></button>').text(($sel.find("option:selected").text() || "").trim()).appendTo($form);
				} else if (!mobile && $form.hasClass("vt-ord-enh")) {
					$form.removeClass("vt-ord-enh").find(".vt-ord-trigger").remove();
				}
			});
		}
		vtOrderingMobile();
		$body.on("click", ".vt-ord-trigger", function () {
			var $sel = $(this).closest(".woocommerce-ordering").find("select.orderby"); if (!$sel.length) return;
			var $ov = $('<div class="vt-ord-pop-ov"></div>'), $pop = $('<div class="vt-ord-pop"></div>');
			$('<div class="vt-ord-pop-h"></div>').text(T.sortTitle || "Sırala").appendTo($pop);
			$sel.find("option").each(function () {
				var $o = $(this), $b = $('<button type="button" class="vt-ord-opt"></button>').text(($o.text() || "").trim()).attr("data-val", $o.attr("value"));
				if ($o.is(":selected")) $b.addClass("is-sel");
				$pop.append($b);
			});
			$ov.append($pop); $("body").append($ov);
			window.requestAnimationFrame(function () { $ov.addClass("is-open"); });
			function close() { $ov.removeClass("is-open"); setTimeout(function () { $ov.remove(); }, 220); }
			$ov.on("click", function (e) { if (e.target === $ov[0]) close(); });
			$pop.on("click", ".vt-ord-opt", function () { $sel.val($(this).attr("data-val")).trigger("change"); close(); });
		});


		/* ---- Canlı arama (inc/search.php): yazdıkça ürün + kategori önerileri; ok tuşları / Enter / Esc ---- */
		(function vtLiveSearch() {
			if (!window.VT || !VT.searchUrl) return;
			var cache = {}, xhr = null, timer = null, seq = 0;
			function srClose($form) {
				$form.removeClass("vt-sr-open vt-sr-loading").find(".vt-sr").remove();
				$form.find(".vt-search-input").attr("aria-expanded", "false").removeAttr("aria-activedescendant");
			}
			function srRender($form, d) {
				var $inp = $form.find(".vt-search-input"), $b = $form.find(".vt-sr");
				if (!$b.length) {
					$b = $('<div class="vt-sr" role="listbox"></div>').attr("id", "vt-sr-" + (++seq)).appendTo($form);
					$inp.attr("aria-controls", $b.attr("id"));
				}
				$b.empty(); $form.addClass("vt-sr-open"); $inp.attr("aria-expanded", "true").removeAttr("aria-activedescendant");
				var cats = d.cats || [], prods = d.products || [];
				if (cats.length) {
					$('<div class="vt-sr-h"></div>').text(T.srCats || "Categories").appendTo($b);
					cats.forEach(function (c) {
						$('<a class="vt-sr-cat vt-sr-opt" role="option"></a>').attr("href", c.url).text(c.name)
							.append($('<span class="vt-sr-n"></span>').text(c.count)).appendTo($b);
					});
				}
				if (prods.length) {
					$('<div class="vt-sr-h"></div>').text(T.srProducts || "Products").appendTo($b);
					prods.forEach(function (p) {
						var $a = $('<a class="vt-sr-item vt-sr-opt" role="option"></a>').attr("href", p.url);
						$("<img>").attr({ src: p.img, alt: "", loading: "lazy" }).appendTo($a);
						var $i = $('<span class="vt-sr-info"></span>').appendTo($a);
						$('<span class="vt-sr-name"></span>').text(p.name).appendTo($i);
						if (p.sku) $('<span class="vt-sr-sku"></span>').text(p.sku).appendTo($i);
						if (!p.stock) $('<span class="vt-sr-out"></span>').text(T.srOut || "Out of stock").appendTo($i);
						$('<span class="vt-sr-price"></span>').html(p.price || "").appendTo($a); // sunucuda wp_kses_post'tan geçti
						$b.append($a);
					});
				}
				if (!cats.length && !prods.length) $('<div class="vt-sr-empty"></div>').text(T.srNone || "No products found.").appendTo($b);
				else $('<button type="submit" class="vt-sr-all vt-sr-opt" role="option"></button>').text(T.srAll || "See all results").appendTo($b);
				$b.find(".vt-sr-opt").each(function (i) { this.id = $b.attr("id") + "-o" + i; });
			}
			function srMove($form, dir) {
				var $opts = $form.find(".vt-sr-opt"); if (!$opts.length) return;
				var i = $opts.index($opts.filter(".is-active"));
				i = i < 0 ? (dir > 0 ? 0 : $opts.length - 1) : (i + dir + $opts.length) % $opts.length;
				$opts.removeClass("is-active").eq(i).addClass("is-active");
				$form.find(".vt-search-input").attr("aria-activedescendant", $opts.eq(i).attr("id"));
			}
			$body.on("input", ".vt-search-input", function () {
				var $inp = $(this), $form = $inp.closest(".vt-search"), q = $.trim($inp.val());
				clearTimeout(timer);
				if (xhr) { xhr.abort(); xhr = null; }
				if (q.length < 2) { srClose($form); return; }
				if (cache[q]) { srRender($form, cache[q]); return; }
				timer = setTimeout(function () {
					$form.addClass("vt-sr-loading");
					xhr = $.getJSON(VT.searchUrl, { q: q })
						.done(function (d) { cache[q] = d || {}; if ($.trim($inp.val()) === q) srRender($form, cache[q]); })
						.always(function () { $form.removeClass("vt-sr-loading"); });
				}, 300);
			});
			$body.on("keydown", ".vt-search-input", function (e) {
				var $form = $(this).closest(".vt-search");
				if (e.key === "ArrowDown" || e.key === "ArrowUp") { if ($form.hasClass("vt-sr-open")) { e.preventDefault(); srMove($form, e.key === "ArrowDown" ? 1 : -1); } }
				else if (e.key === "Escape") { srClose($form); }
				else if (e.key === "Enter") {
					var $act = $form.find(".vt-sr-opt.is-active");
					if ($act.length && $act.is("a")) { e.preventDefault(); window.location = $act.attr("href"); }
				}
			});
			$body.on("focus", ".vt-search-input", function () {
				var q = $.trim($(this).val()), $form = $(this).closest(".vt-search");
				if (q.length >= 2 && cache[q] && !$form.hasClass("vt-sr-open")) srRender($form, cache[q]);
			});
			$(document).on("click", function (e) {
				if (!$(e.target).closest(".vt-search").length) $(".vt-search.vt-sr-open").each(function () { srClose($(this)); });
			});
		})();

		/* ---- Arşiv AJAX gezinme (inc/filters.php): kategori/filtre/sıralama/sayfalama sayfayı yenilemeden
		 * [data-vt-shop-region] bölgelerini değiştirir. Hedef sayfa aynı bölgeleri basmıyorsa ya da hata olursa
		 * normal gezinmeye düşer (hiçbir şey kırılmaz). URL + geri/ileri tuşu korunur. ---- */
		(function vtShopAjax() {
			if (!window.VT || !VT.shopAjax || !window.history || !history.pushState || !window.DOMParser || !window.URL) return;
			if (!$("[data-vt-shop-region]").length) return;
			var req = null;
			function sameOrigin(url) { try { return new URL(url, location.href).origin === location.origin; } catch (e) { return false; } }
			// Tembel yükleme eklentileri (LiteSpeed/Smush/Rocket…) src'yi data-* içine alır ve JS'le doldurur; DOMParser ile
			// gelen HTML'de o JS çalışmaz → görseller boş kalırdı. Yer tutuculu görsellerde gerçek adresi geri koy.
			function vtLazyFix() {
				$("[data-vt-shop-region] img").each(function () {
					var src = this.getAttribute("data-lazy-src") || this.getAttribute("data-src"), cur = this.getAttribute("src") || "";
					if (src && (!cur || cur.indexOf("data:") === 0 || cur !== src)) this.setAttribute("src", src);
					var set = this.getAttribute("data-lazy-srcset") || this.getAttribute("data-srcset");
					if (set) this.setAttribute("srcset", set);
				});
			}
			function load(url, push) {
				if (req) req.abort();
				$body.addClass("vt-shop-loading");
				$("[data-vt-shop-region]").attr("aria-busy", "true");
				req = $.ajax({ url: url, dataType: "html", timeout: 20000 })
					.done(function (html) {
						var doc = new DOMParser().parseFromString(html, "text/html"), pairs = [], ok = true;
						$("[data-vt-shop-region]").each(function () {
							var n = doc.querySelector('[data-vt-shop-region="' + this.getAttribute("data-vt-shop-region") + '"]');
							if (n) pairs.push([this, n]); else ok = false;
						});
						if (!ok || !pairs.length) { window.location.href = url; return; }
						var hadFocus = document.activeElement && $(document.activeElement).closest("[data-vt-shop-region]").length > 0;
						pairs.forEach(function (p) { p[0].parentNode.replaceChild(document.importNode(p[1], true), p[0]); });
						vtLazyFix();
						// Tıklanan bağlantı yenilendi → odak <body>'ye düşerdi; sonuç bölgesine taşı (klavye/ekran okuyucu).
						if (hadFocus) { var r = document.querySelector('[data-vt-shop-region="results"]') || document.querySelector("[data-vt-shop-region]"); if (r) { r.setAttribute("tabindex", "-1"); try { r.focus({ preventScroll: true }); } catch (e) { r.focus(); } } }
						if (push) history.pushState({ vtShop: 1 }, "", url);
						if (doc.title) document.title = doc.title;
						closeFilters();
						var off = $("[data-vt-shop-region]").first().offset();
						if (off && $(window).scrollTop() > off.top - 20) $("html, body").animate({ scrollTop: Math.max(0, off.top - 100) }, 200);
						$body.trigger("vt:shop-updated");
					})
					.fail(function (x, st) { if (st !== "abort") window.location.href = url; })
					.always(function (x, st) {
						if (st === "abort") return;
						req = null; $body.removeClass("vt-shop-loading"); $("[data-vt-shop-region]").removeAttr("aria-busy");
					});
			}
			try { history.replaceState($.extend({}, history.state, { vtShop: 1 }), ""); } catch (e) { /* yoksay */ }
			$(window).on("popstate", function (e) { var st = e.originalEvent && e.originalEvent.state; if (st && st.vtShop) load(location.href, false); });
			$body.on("click", "[data-vt-shop-region] a", function (e) {
				if (e.isDefaultPrevented() || e.which > 1 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
				var href = this.getAttribute("href");
				if (!href || href.charAt(0) === "#" || this.target === "_blank" || this.hasAttribute("download") || !sameOrigin(this.href)) return;
				// Yalnız katalog gezinmesi: kenar çubuğu, sayfalama, filtre çipleri. Ürün kartı / sepete ekle normal davranır.
				if (!$(this).closest(".vt-shop-sidebar, .woocommerce-pagination, .vt-fchips, .vt-active-filters, [data-vt-shop-nav]").length) return;
				if ($(this).closest("form").length) return; // form içi bağlantılar formun işi
				e.preventDefault(); load(this.href, true);
			});
			// Yalnız bilinen GET formları: sıralama, temanın fiyat formu, WooCommerce fiyat kaydırıcısı. Satıcının kenar
			// çubuğundaki üçüncü-parti filtre eklentilerinin (kendi AJAX'ı olan) formlarına dokunulmaz.
			var SHOP_FORMS = "form.woocommerce-ordering, form.vt-price-form, .widget_price_filter form";
			$body.on("submit", "[data-vt-shop-region] form", function (e) {
				var f = this, $f = $(f);
				if (e.isDefaultPrevented() || !$f.is(SHOP_FORMS)) return;
				if ((f.getAttribute("method") || "get").toLowerCase() !== "get") return;
				var action = f.getAttribute("action");
				if (action && !sameOrigin(action)) return;
				e.preventDefault();
				// Sıralama formu action'sızdır (mevcut sorgu korunur); filtre formları korunanları gizli alanla taşır.
				var u = new URL(action || location.href, location.href);
				if (action) u.search = "";
				var seen = {};
				$f.serializeArray().forEach(function (p) {
					if (!seen[p.name]) { u.searchParams.delete(p.name); seen[p.name] = 1; }
					if (p.value !== "") u.searchParams.append(p.name, p.value); // name[] gibi tekrarlı alanlar korunur
				});
				u.searchParams.delete("paged");
				u.pathname = u.pathname.replace(/\/page\/\d+\/?$/, "/");
				load(u.toString(), true);
			});
			// WooCommerce sıralama değişimini yalnız sayfa açılışındaki forma bağlar → yalnız SONRADAN gelen (yenilenmiş)
			// formlar için biz tetikleriz; açılıştaki formda iki kez gönderim olmasın.
			$(".woocommerce-ordering").attr("data-vt-wc-bound", "1");
			$body.on("change", "[data-vt-shop-region] .woocommerce-ordering:not([data-vt-wc-bound]) select.orderby", function () { $(this).closest("form").trigger("submit"); });
			$body.on("vt:shop-updated", function () {
				cmpButtons(); wishButtonsSync(); vtOrderingMobile();
				$body.trigger("init_price_filter"); // WooCommerce fiyat kaydırıcı widget'ı varsa yeniden kur
			});
		})();

		// Kırılım değişince mobil bileşenleri yeniden değerlendir.
		var vtRt;
		$(window).on("resize", function () { clearTimeout(vtRt); vtRt = setTimeout(function () { vtMobileTabs(); vtOrderingMobile(); }, 200); });
	});
})(jQuery);
