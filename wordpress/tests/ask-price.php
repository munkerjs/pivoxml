<?php
// Standalone behavior tests; no WordPress installation or network required.
define('ABSPATH', __DIR__);
function add_filter($hook, ...$args) { $GLOBALS['hooks'][] = $hook; }
function add_action($hook, ...$args) {}
function __( $s, $d = '' ) { return $s; }
function esc_html__( $s, $d = '' ) { return $s; }
function wc_get_product($id) { return $GLOBALS['parent']; }
function get_option($k, $default = []) { return $GLOBALS['options'] ?? $default; }
function update_option($k, $v, $autoload = false) { $GLOBALS['options'] = $v; }
function get_permalink($id) { return 'https://store.example/product'; }
function get_bloginfo($k) { return 'Our Store'; }
function wp_strip_all_tags($v) { return strip_tags($v); }
function wc_price($v) { return $v . ' TRY'; }
function apply_filters($k, $v, ...$args) { return $v; }
class FakeProduct {
 public $flag = 'yes'; public $status = 'outofstock'; public $variation = false;
 function get_meta($k) { return $this->flag; }
 function get_stock_status() { return $this->status; }
 function is_type($type) { return $type === 'variation' && $this->variation; }
 function get_parent_id() { return 1; }
 function get_price() { return '123.45'; }
 function get_price_html() { return '<b>123.45 TRY</b>'; }
 function get_name() { return 'Product Model'; }
 function get_id() { return 2; }
 function get_sku() { return '001'; }
 function get_short_description() { return ''; }
}
function check($value, $msg) { if (!$value) throw new Exception($msg); }
require __DIR__ . '/../velocity-storefront/includes/class-vst-ask-price.php';
require __DIR__ . '/../velocity-storefront/includes/class-vst-ask-ai.php';
$p = new FakeProduct();
check(VST_Ask_Price::hidden($p), 'out of stock hidden');
check(VST_Ask_Price::price_html('123.45', $p) === '<span class="vst-ask-price">Fiyat Sorunuz</span>', 'visible price replaced');
check($p->get_price() === '123.45', 'actual price preserved for JSONLD/feed');
$p->status = 'instock'; check(!VST_Ask_Price::hidden($p), 'restock restores');
$p->status = 'onbackorder'; check(!VST_Ask_Price::hidden($p), 'backorder visible');
$p->status = 'outofstock'; $p->flag = 'no'; check(!VST_Ask_Price::hidden($p), 'disabled visible');
$GLOBALS['parent'] = new FakeProduct(); $p->variation = true; $p->flag = '';
check(VST_Ask_Price::hidden($p), 'variation inherits parent');
$p->status = 'instock'; check(!VST_Ask_Price::hidden($p), 'available variation visible');
$p->status = 'outofstock';
$ai = new VST_Ask_AI(); $prompt = $ai->build_prompt(VST_Ask_AI::DEFAULT_PROMPT, $p);
check(strpos($prompt, '123.45') === false, 'hidden price absent in AI');
check(strpos($prompt, 'https://store.example/product') !== false && strpos($prompt, 'Our Store') !== false, 'store targeted');
$GLOBALS['options'] = ['ask_ai'=>['prompt'=>VST_Ask_AI::LEGACY_PROMPT]]; $ai->migrate_default();
check($GLOBALS['options']['ask_ai']['prompt'] === VST_Ask_AI::DEFAULT_PROMPT, 'old default migrates');
$GLOBALS['options'] = ['ask_ai'=>['prompt'=>'Custom prompt']]; $ai->migrate_default();
check($GLOBALS['options']['ask_ai']['prompt'] === 'Custom prompt', 'custom preserved');
$data = VST_Ask_Price::variation(['display_price'=>123.45, 'display_regular_price'=>150], $GLOBALS['parent'], $p);
check($data['display_price'] === 123.45 && $data['display_regular_price'] === 150, 'variation numeric payload unchanged');
check($data['vst_ask_price'] && strpos($data['price_html'], '123.45') === false, 'variation visible price hidden');
VST_Ask_Price::hooks();
check($GLOBALS['hooks'] === ['woocommerce_get_price_html', 'woocommerce_available_variation'], 'no numeric price or structured data filters');
echo "ask-price and ask-ai tests passed\n";
