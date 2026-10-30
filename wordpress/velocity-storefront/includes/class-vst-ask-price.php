<?php
/** Görünür fiyat politikası. Sayısal fiyat, feed, REST ve JSON-LD değiştirilmez. */
if ( ! defined( 'ABSPATH' ) ) { exit; }
class VST_Ask_Price {
 public static function hidden( $product ) {
  if ( ! $product || 'outofstock' !== $product->get_stock_status() ) { return false; }
  $flag = $product->get_meta( '_vst_ask_price_when_out_of_stock' );
  if ( '' === $flag && $product->is_type( 'variation' ) ) {
   $parent = wc_get_product( $product->get_parent_id() );
   $flag = $parent ? $parent->get_meta( '_vst_ask_price_when_out_of_stock' ) : '';
  }
  return in_array( $flag, array( true, 1, '1', 'yes' ), true );
 }
 public static function price_html( $html, $product ) {
  return self::hidden( $product ) ? '<span class="vst-ask-price">' . esc_html__( 'Fiyat Sorunuz', 'velocity-storefront' ) . '</span>' : $html;
 }
 public static function variation( $data, $parent, $variation ) {
  // Woo boş price_html ile seçili varyasyonda ana fiyatı bırakabilir; burada her zaman açık değer ver.
  $data['vst_ask_price'] = self::hidden( $variation );
  $data['price_html'] = '<span class="price">' . self::price_html( $variation->get_price_html(), $variation ) . '</span>';
  return $data;
 }
 public static function assets() {
  // Yalnız varyasyonlu ürün sayfasında gerekir (seçili stok dışı varyasyonda fiyatı gizler) — her sayfada
  // wc-add-to-cart-variation bağımlılığını yüklemek PageSpeed'i düşürüyordu (Pivomart ekibi raporu).
  if ( ! function_exists( 'is_product' ) || ! is_product() ) { return; }
  $product = wc_get_product( get_queried_object_id() );
  if ( ! $product || ! $product->is_type( 'variable' ) ) { return; }
  wp_enqueue_script( 'vst-ask-price', VST_URL . 'assets/ask-price.js', array( 'jquery', 'wc-add-to-cart-variation' ), VST_VERSION, true );
 }
 public static function hooks() {
  add_action( 'wp_enqueue_scripts', array( __CLASS__, 'assets' ) );
  add_filter( 'woocommerce_get_price_html', array( __CLASS__, 'price_html' ), 100, 2 );
  add_filter( 'woocommerce_available_variation', array( __CLASS__, 'variation' ), 100, 3 );
 }
}
