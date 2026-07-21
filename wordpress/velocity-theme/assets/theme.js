/* Velocity Storefront Theme — header etkileşimleri + sağdan sepet (offcanvas). */
(function ($) {
	"use strict";

	function openCart() {
		document.body.classList.add("vt-cart-open");
		var o = document.querySelector(".vt-cart-overlay");
		if (o) o.hidden = false;
	}
	function closeCart() { document.body.classList.remove("vt-cart-open"); }

	$(function () {
		var $body = $(document.body);

		// Kategori mega-menü (mobilde tıklama şart; masaüstünde CSS hover da var)
		$(".vt-cats-btn").on("click", function (e) { e.preventDefault(); $(this).closest(".vt-cats").toggleClass("open"); });
		$(document).on("click", function (e) {
			if (!$(e.target).closest(".vt-cats").length) $(".vt-cats").removeClass("open");
		});

		// Mobil menü
		$(".vt-mobile-toggle").on("click", function (e) { e.preventDefault(); $body.toggleClass("vt-menu-open"); });

		// Sepet drawer
		$body.on("click", ".vt-cart-toggle", function (e) { e.preventDefault(); openCart(); });
		$body.on("click", ".vt-cart-close, .vt-cart-overlay", function () { closeCart(); });
		$(document).on("keyup", function (e) { if (e.key === "Escape") { closeCart(); $(".vt-cats").removeClass("open"); } });

		// AJAX sepete-ekleme sonrası drawer aç (arşiv + tekil)
		$body.on("added_to_cart", function () { openCart(); });

		// Tekil ürün formunu AJAX'a çevir (WooCommerce tekil sayfada varsayılan olarak sayfa yeniler)
		$body.on("submit", "form.cart", function (e) {
			var $form = $(this);
			if ($form.hasClass("variations_form") && !$form.find('input[name="variation_id"]').val()) return;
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
	});
})(jQuery);
