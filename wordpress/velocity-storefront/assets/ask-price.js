/* Seçili stok dışı varyasyonda ana ürün fiyat aralığını da gizle; reset/stock return restores. */
jQuery(function ($) {
  $(document).on('found_variation', '.variations_form', function (_, variation) {
    $(this).closest('.product').find('.summary > .price, .elementor-widget-woocommerce-product-price .price, .vst-bundle').toggle(!variation.vst_ask_price);
  }).on('reset_data hide_variation', '.variations_form', function () {
    $(this).closest('.product').find('.summary > .price, .elementor-widget-woocommerce-product-price .price, .vst-bundle').toggle(true);
  });
});
