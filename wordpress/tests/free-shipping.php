<?php
// Standalone: ürün bazlı ücretsiz kargo + modül kurulum kararı (WordPress kurulumu gerekmez).
define('ABSPATH', __DIR__);
function add_filter($hook, ...$a) { $GLOBALS['hooks'][] = $hook; }
function add_action($hook, ...$a) { $GLOBALS['hooks'][] = $hook; }
function __($s, $d = '') { return $s; }
function esc_html__($s, $d = '') { return $s; }
function wc_get_product($id) { return $GLOBALS['parent'] ?? null; }
function get_option($k, $default = null) { return array_key_exists($k, $GLOBALS['opt']) ? $GLOBALS['opt'][$k] : $default; }
function add_option($k, $v, $d = '', $a = true) { $GLOBALS['opt'][$k] = $v; }
function update_option($k, $v, $a = true) { $GLOBALS['opt'][$k] = $v; }
function did_action($h) { return 1; }
function WC() { return $GLOBALS['wc'] ?? null; }
function get_template() { return $GLOBALS['template'] ?? 'storefront'; }
class WC_Product {
  public $meta = ''; public $parent = 0;
  function __construct($meta = '', $parent = 0) { $this->meta = $meta; $this->parent = $parent; }
  function get_meta($k) { return $this->meta; }
  function get_parent_id() { return $this->parent; }
}
class WC_Shipping_Rate {
  public $cost; public $label; public $taxes = ['x' => 3];
  function __construct($cost, $label) { $this->cost = $cost; $this->label = $label; }
  function get_cost() { return $this->cost; } function set_cost($c) { $this->cost = $c; }
  function set_taxes($t) { $this->taxes = $t; } function get_label() { return $this->label; } function set_label($l) { $this->label = $l; }
}
function check($v, $m) { if (!$v) { fwrite(STDERR, "FAIL: $m\n"); exit(1); } }
require __DIR__ . '/../velocity-storefront/includes/class-vst-free-shipping.php';
require __DIR__ . '/../velocity-storefront/includes/class-vst-modules.php';

// Ücretsiz kargolu ürün sepetteyse TÜM yöntemlerin ücreti 0; yöntemler silinmez.
$rates = ['flat_rate:1' => new WC_Shipping_Rate(115, 'Kargo'), 'local_pickup:2' => new WC_Shipping_Rate(0, 'Mağazadan Teslim')];
$out = VST_Free_Shipping::zero_rates($rates, ['contents' => [['data' => new WC_Product('no')], ['data' => new WC_Product('yes')]]]);
check(count($out) === 2, 'methods kept');
check($out['flat_rate:1']->get_cost() == 0 && $out['flat_rate:1']->taxes === [], 'paid rate zeroed with taxes');
check(strpos($out['flat_rate:1']->get_label(), 'Ücretsiz Kargo') !== false, 'label notes free shipping');
check($out['local_pickup:2']->get_label() === 'Mağazadan Teslim', 'free rate untouched');
// Ücretsiz kargolu ürün yoksa dokunulmaz.
$rates = ['flat_rate:1' => new WC_Shipping_Rate(115, 'Kargo')];
$out = VST_Free_Shipping::zero_rates($rates, ['contents' => [['data' => new WC_Product('no')]]]);
check($out['flat_rate:1']->get_cost() == 115, 'no free item → paid');
// Varyasyon üst ürünün bayrağını miras alır.
$GLOBALS['parent'] = new WC_Product('yes');
check(VST_Free_Shipping::is_free(new WC_Product('', 7)), 'variation inherits parent');
check(!VST_Free_Shipping::is_free(new WC_Product('no', 7)), 'explicit no on variation wins');

// Tema çubukları: sepette ücretsiz kargolu ürün varsa eşik 0,01 ("kazanıldı"), yoksa dokunulmaz.
$GLOBALS['wc'] = (object) ['cart' => new class { public $items = []; function get_cart() { return $this->items; } }];
check(VST_Free_Shipping::bar_limit(2000) === 2000, 'no free item → limit kept');
check(VST_Free_Shipping::woodmart_option('custom', 'shipping_progress_bar_calculation') === 'custom' && VST_Free_Shipping::woodmart_option(2000, 'shipping_progress_bar_amount') === 2000, 'woodmart options kept');
$GLOBALS['wc']->cart->items = [['data' => new WC_Product('yes')]];
check(VST_Free_Shipping::bar_limit(2000) === 0.01, 'free item → limit 0.01');
check(VST_Free_Shipping::woodmart_option('wc', 'shipping_progress_bar_calculation') === 'custom' && VST_Free_Shipping::woodmart_option(2000, 'shipping_progress_bar_amount') === 0.01, 'woodmart options overridden');
check(VST_Free_Shipping::woodmart_option('x', 'other_slug') === 'x', 'other options untouched');
check(VST_Free_Shipping::unlocked(false) === true, 'velocity-theme unlocked');
$hFree = VST_Free_Shipping::cart_hash('abc'); $GLOBALS['wc']->cart->items = [['data' => new WC_Product('no')]];
check($hFree !== VST_Free_Shipping::cart_hash('abc') && VST_Free_Shipping::cart_hash('') === '', 'cart hash reflects free-shipping state; empty stays empty');
$GLOBALS['wc']->cart->items = [['data' => new WC_Product('yes')]];

// Modüller: yeni kurulum + başka tema → güvenli mod (checkout kapalı, ücretsiz kargo açık).
$GLOBALS['opt'] = [];
check(VST_Modules::on('free_shipping') && !VST_Modules::on('checkout') && !VST_Modules::on('mail'), 'safe mode on fresh install');
check(!empty($GLOBALS['opt']['vst_modules']['_safe']), 'decision persisted');
// Panelden açma.
VST_Modules::set(['checkout' => true, 'bogus' => true]);
check(VST_Modules::on('checkout') && !isset($GLOBALS['opt']['vst_modules']['bogus']), 'set applies known keys only');
// Mevcut kurulum (vst_settings var) → her şey açık (eski davranış).
$GLOBALS['opt'] = ['vst_settings' => ['brand_kit' => []]];
$r = new ReflectionClass('VST_Modules'); $c = $r->getProperty('cache'); $c->setValue(null, null);
check(VST_Modules::on('checkout') && VST_Modules::on('bundle') && VST_Modules::on('free_shipping'), 'existing install keeps all on');
// velocity-theme aktif yeni kurulum → her şey açık.
$GLOBALS['opt'] = []; $GLOBALS['template'] = 'velocity-theme'; $c->setValue(null, null);
check(VST_Modules::on('checkout'), 'own theme → all on');
// Eski sürümden kalan vst_* ayarı (vst_settings olmasa da) → mevcut kurulum, her şey açık.
class FakeWpdb { public $options = 'wp_options'; public $hit = 'vst_cache_ver';
  function esc_like($s) { return $s; } function prepare($q, ...$a) { return $q; } function get_var($q) { return $this->hit; } }
$GLOBALS['wpdb'] = new FakeWpdb(); $GLOBALS['opt'] = []; $GLOBALS['template'] = 'storefront'; $c->setValue(null, null);
check(VST_Modules::on('checkout'), 'legacy vst_ option → existing install');
$GLOBALS['wpdb']->hit = null; $GLOBALS['opt'] = []; $c->setValue(null, null);
check(!VST_Modules::on('checkout'), 'no legacy option → safe mode');
echo "free-shipping: ok\n";
