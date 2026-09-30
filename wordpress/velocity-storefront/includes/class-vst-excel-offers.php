<?php
/** Excel teklifleri: eski revizyon, stok geri açılması ve bayat sepet fiyatını engeller. */
if ( ! defined( 'ABSPATH' ) ) { exit; }
class VST_Excel_Offers {
 private static $locks = array();
 private static $rest_locks = array();
 private static $stock_caps = array();
 private static $correcting = array();
 public static function hooks() {
  add_filter( 'woocommerce_rest_pre_insert_product_object', array( __CLASS__, 'before_rest_save' ), 99, 3 );
  add_action( 'woocommerce_rest_insert_product_object', array( __CLASS__, 'after_rest_save' ), 99, 3 );
  add_action( 'woocommerce_product_before_set_stock', array( __CLASS__, 'before_stock' ) );
  add_action( 'woocommerce_product_set_stock', array( __CLASS__, 'after_stock' ) );
  add_action( 'shutdown', array( __CLASS__, 'release_all' ) );
  add_filter( 'woocommerce_is_purchasable', array( __CLASS__, 'purchasable' ), 99, 2 );
  add_action( 'woocommerce_check_cart_items', array( __CLASS__, 'check_cart' ) );
  add_action( 'woocommerce_checkout_process', array( __CLASS__, 'check_cart' ) );
  add_action( 'woocommerce_checkout_create_order_line_item', array( __CLASS__, 'order_line' ), 10, 4 );
 }
 private static function lock( $id ) {
  global $wpdb;
  if ( isset( self::$locks[ $id ] ) ) { return true; }
  $key = 'vst_excel_' . substr( md5( $wpdb->prefix . ':' . $id ), 0, 40 );
  if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 10)', $key ) ) ) { return false; }
  self::$locks[ $id ] = $key;
  return true;
 }
 private static function unlock( $id ) {
  global $wpdb;
  if ( ! isset( self::$locks[ $id ] ) ) { return; }
  $wpdb->get_var( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', self::$locks[ $id ] ) );
  unset( self::$locks[ $id ] );
 }
 public static function release_all() { foreach ( array_keys( self::$locks ) as $id ) { self::unlock( $id ); } }
 public static function before_stock( $product ) {
  // REST, her yeni teklifte önceden yönetilmeyen ürünü de kilitler; sipariş tarafı aynı kilidi kullanır.
  if ( ! self::lock( $product->get_id() ) ) { throw new Exception( 'Ürün stok kilidi alınamadı; işlem yeniden denenmelidir.' ); }
  $id = $product->get_id();
  if ( ! isset( self::$rest_locks[ $id ] ) && ! isset( self::$correcting[ $id ] ) && 'yes' === get_post_meta( $id, '_vst_excel_offer', true ) ) {
   clean_post_cache( $id );
   self::$stock_caps[ $id ] = max( 0, (int) get_post_meta( $id, '_stock', true ) );
  }
 }
 public static function after_stock( $product ) {
  $id = $product->get_id();
  if ( isset( self::$rest_locks[ $id ] ) || isset( self::$correcting[ $id ] ) ) { return; }
  // İptal/iade stok artışı, yeni tedarikçi sayımı değildir; aynı kotayı tekrar açmaz.
  if ( isset( self::$stock_caps[ $id ] ) && $product->get_stock_quantity() > self::$stock_caps[ $id ] ) {
   self::$correcting[ $id ] = true;
   try { wc_update_product_stock( $product, self::$stock_caps[ $id ], 'set' ); }
   finally { unset( self::$correcting[ $id ] ); }
  }
  unset( self::$stock_caps[ $id ] );
  self::unlock( $id );
 }
 public static function after_rest_save( $product, $request, $creating ) { unset( self::$rest_locks[ $product->get_id() ] ); self::unlock( $product->get_id() ); }
 public static function before_rest_save( $product, $request, $creating ) {
  if ( is_wp_error( $product ) ) { return $product; }
  $meta = array();
  foreach ( (array) $request->get_param( 'meta_data' ) as $entry ) {
   if ( isset( $entry['key'] ) ) { $meta[ $entry['key'] ] = isset( $entry['value'] ) ? (string) $entry['value'] : ''; }
  }
  $id = $product->get_id();
  if ( ! $creating && ! self::lock( $id ) ) { return new WP_Error( 'excel_stock_busy', 'Stok başka işlemde; yeniden deneyin.', array( 'status' => 409 ) ); }
  if ( ! $creating ) { self::$rest_locks[ $id ] = true; }
  // Woo nesne önbelleği kilitten önce okunmuş olabilir; kalıcı değeri kilit altında yeniden oku.
  clean_post_cache( $id );
  $old_revision = (string) get_post_meta( $id, '_vst_excel_revision', true );
  $old_at = (float) get_post_meta( $id, '_vst_excel_revision_at', true );
  if ( ! isset( $meta['_vst_excel_revision'] ) ) {
   if ( $old_revision && 'yes' === get_post_meta( $id, '_vst_excel_offer', true ) ) {
    return new WP_Error( 'excel_revision_required', 'Yönetilen teklif için revizyon gereklidir.', array( 'status' => 409 ) );
   }
   return $product;
  }
  $revision = $meta['_vst_excel_revision'];
  $at = isset( $meta['_vst_excel_revision_at'] ) ? (float) $meta['_vst_excel_revision_at'] : 0;
  if ( ! $revision || $at <= 0 || $at < $old_at || ( $at === $old_at && $old_revision && $revision !== $old_revision ) ) {
   return new WP_Error( 'excel_stale_revision', 'Eski veya geçersiz Excel revizyonu reddedildi.', array( 'status' => 409 ) );
  }
  $managed = isset( $meta['_vst_excel_offer'] ) && 'yes' === $meta['_vst_excel_offer'];
  $same = $revision === $old_revision;
  if ( $same && $managed && 'no' === get_post_meta( $id, '_vst_excel_offer', true ) ) {
   return new WP_Error( 'excel_released_revision', 'Tükenmiş teklif yeniden açılamaz.', array( 'status' => 409 ) );
  }
  if ( $managed ) {
   $expires = isset( $meta['_vst_excel_expires'] ) ? (int) $meta['_vst_excel_expires'] : 0;
   $stopped = $expires <= time() || 'yes' === ( $meta['_vst_excel_stop'] ?? '' );
   if ( $same && 'yes' === get_post_meta( $id, '_vst_excel_stop', true ) ) { $stopped = true; }
   $stock = max( 0, (int) $product->get_stock_quantity() );
   if ( $same ) { $stock = min( $stock, max( 0, (int) get_post_meta( $id, '_stock', true ) ) ); }
   $product->set_manage_stock( true );
   $product->set_backorders( 'no' );
   $product->set_stock_quantity( $stopped ? 0 : $stock );
   $product->set_stock_status( ! $stopped && $stock > 0 ? 'instock' : 'outofstock' );
   if ( $stopped ) { $product->update_meta_data( '_vst_excel_stop', 'yes' ); }
  }
  return $product;
 }
 public static function order_line( $item, $cart_item_key, $values, $order ) {
  $product = $values['data'] ?? null;
  if ( ! self::managed( $product ) ) { return; }
  $item->add_meta_data( '_vst_excel_offer_id', $product->get_meta( '_vst_excel_offer_id' ), true );
  $item->add_meta_data( '_vst_excel_revision', $product->get_meta( '_vst_excel_revision' ), true );
 }
 private static function managed( $product ) { return $product && 'yes' === $product->get_meta( '_vst_excel_offer' ); }
 private static function checkout_guard( $product ) {
  // Eski kayıtlar korumalı kalır; yalnız panelden açıkça kapatılan ürün atlanır.
  return self::managed( $product ) && 'no' !== $product->get_meta( '_vst_excel_checkout_guard' );
 }
 public static function purchasable( $can, $product ) {
  if ( ! self::checkout_guard( $product ) ) { return $can; }
  return $can && 'yes' !== $product->get_meta( '_vst_excel_stop' ) && (int) $product->get_meta( '_vst_excel_expires' ) > time();
 }
 public static function check_cart() {
  if ( ! WC()->cart ) { return; }
  foreach ( WC()->cart->get_cart() as $item ) {
   $cart_product = $item['data'];
   $product = wc_get_product( $cart_product->get_id() );
   if ( ! self::checkout_guard( $product ) ) { continue; }
   $minimum = max( 1, (int) $product->get_meta( '_vst_excel_minimum' ) );
   $quantity = (int) $item['quantity'];
   $price_changed = abs( (float) $cart_product->get_price() - (float) $product->get_price() ) > 0.001;
   $revision_changed = $cart_product->get_meta( '_vst_excel_revision' ) !== $product->get_meta( '_vst_excel_revision' );
   if ( ! self::purchasable( true, $product ) || $quantity < $minimum || 0 !== $quantity % $minimum || $price_changed || $revision_changed || ! $product->has_enough_stock( $quantity ) ) {
    wc_add_notice( sprintf( '%s: teklif, fiyat veya stok değişti. Sepeti güncelleyiniz.', $product->get_name() ), 'error' );
   }
  }
 }
}
