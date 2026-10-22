<?php
// Standalone: tahmini teslimat satırı ücretsiz kargolu üründe "Ücretsiz Kargo" der; rozet basıldıysa tekrarlamaz.
define('ABSPATH', __DIR__);
define('VST_VERSION', 'test');
function add_filter($hook, ...$a) {} function add_action($hook, ...$a) {} function add_shortcode(...$a) {}
function __($s, $d = '') { return $s; } function esc_html__($s, $d = '') { return $s; } function esc_html($s) { return $s; }
function apply_filters($h, $v, ...$a) { return $v; } function esc_attr($s) { return $s; }
function get_option($k, $default = null) { return array_key_exists($k, $GLOBALS['opt']) ? $GLOBALS['opt'][$k] : $default; }
function add_option($k, $v, $d = '', $a = true) { $GLOBALS['opt'][$k] = $v; }
function get_template() { return 'woodmart'; }
class WC_Product {
  public $m; public $id;
  function __construct($id, $m) { $this->id = $id; $this->m = $m; }
  function get_meta($k) { return $this->m[$k] ?? ''; } function get_parent_id() { return 0; } function get_id() { return $this->id; }
}
function check($v, $m) { if (!$v) { fwrite(STDERR, "FAIL: $m\n"); exit(1); } }
require __DIR__ . '/../velocity-storefront/includes/class-vst-free-shipping.php';
require __DIR__ . '/../velocity-storefront/includes/class-vst-modules.php';
require __DIR__ . '/../velocity-storefront/includes/class-vst-delivery.php';

$GLOBALS['opt'] = ['vst_settings' => ['delivery' => ['fallback' => 2]], 'vst_modules' => ['_safe' => 1, 'free_shipping' => true, 'product_widgets' => true]];
$d = new VST_Delivery();
$free = new WC_Product(1, ['_vst_free_shipping' => 'yes']);
$paid = new WC_Product(2, ['_vst_free_shipping' => 'no']);
check(strpos($d->render_for($free), 'Ücretsiz Kargo') !== false, 'free product says free shipping');
check(strpos($d->render_for($free), '2 iş günü') !== false, 'fallback days');
check(strpos($d->render_for($paid), 'Ücretsiz Kargo') === false, 'paid product silent');
// Rozet basıldıysa satır tekrar yazmaz.
global $product; $product = $free; ob_start(); VST_Free_Shipping::badge(); ob_end_clean();
check(strpos($d->render_for($free), 'Ücretsiz Kargo') === false, 'no duplicate after badge');
// Modül kapalıyken (sepette kargo sıfırlanmaz) iddia etme.
$GLOBALS['opt']['vst_modules']['free_shipping'] = false;
$r = new ReflectionProperty('VST_Modules', 'cache'); $r->setValue(null, null);
check(strpos($d->render_for(new WC_Product(3, ['_vst_free_shipping' => 'yes'])), 'Ücretsiz Kargo') === false, 'module off');
// WoodMart görsel etiketi: ücretsiz kargolu üründe eklenir, şekil sınıfı mevcut etiketten kopyalanır.
$GLOBALS['opt']['vst_modules']['free_shipping'] = true;
$product = $free;
$out = VST_Free_Shipping::woodmart_label(['<span class="new product-label wd-shape-round-sm">Yeni</span>']);
check(count($out) === 2 && strpos($out[1], 'Ücretsiz Kargo') !== false && strpos($out[1], 'wd-shape-round-sm') !== false, 'woodmart label');
$product = $paid;
check(count(VST_Free_Shipping::woodmart_label([])) === 0, 'no label for paid');
echo "delivery-free: ok\n";
