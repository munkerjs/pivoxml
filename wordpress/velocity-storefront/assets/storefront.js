/* Velocity Storefront — header etkileşimleri + sağdan sepet (offcanvas). jQuery bağımlı. */
(function ($) {
	"use strict";

	/* Görünürlüğün TEK kaynağı body.vst-cart-open sınıfıdır. Perdenin `hidden` özniteliği açılışta
	   kaldırılıp kapanışta geri konmadığı için kapandıktan sonra saydam ama tıklamaları yutan bir
	   katman kalıyordu (site tıklanamaz hale geliyordu) → artık `hidden` ile oynanmıyor. */
	function setCart(open) {
		document.body.classList.toggle("vst-cart-open", open);
		var d = document.querySelector(".vst-cart-drawer");
		if (d) d.setAttribute("aria-hidden", open ? "false" : "true");
	}
	function openCart() { setCart(true); }
	function closeCart() { setCart(false); }

	$(function () {
		var $body = $(document.body);

		// "Tüm Kategoriler" — tıkla aç/kapa (masaüstünde CSS hover da var; mobilde tıklama şart).
		$(".vst-cats-btn").on("click", function (e) { e.preventDefault(); $(this).closest(".vst-cats").toggleClass("open"); });

		// Mobil menü
		$(".vst-mobile-toggle").on("click", function (e) { e.preventDefault(); $body.toggleClass("vst-menu-open"); });

		// Dışarı tıklayınca kategori/mobil menüyü kapat
		$(document).on("click", function (e) {
			if (!$(e.target).closest(".vst-cats").length) $(".vst-cats").removeClass("open");
		});

		// Sepet ikonu → drawer aç (JS'siz href sepet sayfasına düşer)
		$body.on("click", ".vst-cart-toggle", function (e) { e.preventDefault(); openCart(); });
		// Kapat: X / overlay / Esc
		$body.on("click", ".vst-cart-close, .vst-cart-overlay", function () { closeCart(); });
		$(document).on("keyup", function (e) { if (e.key === "Escape") closeCart(); });

		// AJAX sepete-ekleme (arşiv + tekil) sonrası drawer aç
		$body.on("added_to_cart", function () { openCart(); });

		// Tekil ürün formunu AJAX'a çevir (WooCommerce tekil sayfada varsayılan olarak POST/yenileme yapar)
		$body.on("submit", "form.cart", function (e) {
			var $form = $(this);
			// SADECE basit ürünleri AJAX'a çeviriyoruz. `wc-ajax=add_to_cart` ucu tek bir product_id +
			// quantity bekler ve POST'taki variation_id/attribute_* alanlarını OKUMAZ:
			//   - varyasyonlu: ana ürün id'si gider → yanlış/eksik satır ya da "sepete eklenemedi";
			//   - gruplu: adetler quantity[child_id] dizisidir, ana ürün satın alınabilir değildir.
			// Bu iki tipte WooCommerce'in kendi form POST'una dokunmuyoruz (sayfa yenilenir, doğru çalışır).
			if ($form.hasClass("variations_form") || $form.find('input[name^="quantity["]').length) { return; }
			var $btn = $form.find(".single_add_to_cart_button");
			if ($btn.is(".disabled, [disabled]")) { return; }
			var productId = $form.find('[name="add-to-cart"]').val() || $btn.val();
			if (!productId) { return; } // bilinmiyor → varsayılan gönderim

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
						window.location = res.product_url; // ör. varyasyon gerekli
					} else {
						window.location.reload();
					}
				})
				.fail(function () { window.location.reload(); })
				.always(function () { $btn.removeClass("loading").prop("disabled", false); });
		});
	});
})(jQuery);
