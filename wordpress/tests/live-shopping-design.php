<?php
require __DIR__.'/live-shopping.php';
function esc_url_raw($s,$protocols=null){return filter_var($s,FILTER_VALIDATE_URL)?$s:'';}
function get_woocommerce_currency(){return 'TRY';}
function get_woocommerce_currency_symbol($c){return '₺';}
function wc_format_localized_price($n){return number_format($n,2,',','.');}
require_once __DIR__.'/../velocity-storefront/includes/class-vst-live-shopping-design.php';
$d=VST_Live_Shopping_Design::sanitize(['template'=>'custom','layout'=>'celebration','accent'=>'#ff7700','radius'=>200,'font'=>'serif','image_url'=>'javascript:alert(1)','apply_label'=>'<script>bad</script>Uygula']);
check($d['template']==='custom' && $d['layout']==='celebration','Özel tasarım yerleşimi korunur');
check($d['accent']==='#ff7700' && $d['radius']===32,'Renk doğrulanır, yarıçap sınırlandırılır');
check($d['image_url']==='' && strpos($d['apply_label'],'<')===false,'Script URL ve HTML tasarıma sızmaz');
$d=VST_Live_Shopping_Design::sanitize(['template'=>'unknown','accent'=>'red;position:fixed','font'=>'evil','radius'=>-5]);
check($d['template']==='minimal' && $d['accent']==='#1f5fa7' && $d['font']==='inherit' && $d['radius']===0,'Bilinmeyen şablon ve CSS değerleri güvenli varsayılana döner');
check(count(VST_Live_Shopping_Design::presets())===7,'Altı hazır tasarım ve özel seçenek');
class DesignCoupon { public $type='percent'; public $amount=20; public $shipping=false; function get_discount_type(){return $this->type;}function get_amount(){return $this->amount;}function get_free_shipping(){return $this->shipping;} }
$c=new DesignCoupon();check(VST_Live_Shopping_Design::discount_label($c)==='%20','Yüzde gerçek Woo kuponundan gelir');
$c->type='fixed_cart';$c->amount=50;check(strpos(VST_Live_Shopping_Design::discount_label($c),'50')!==false && strpos(VST_Live_Shopping_Design::discount_label($c),'%')===false,'Sabit tutarlı kupon yüzde gibi gösterilmez');
$c->amount=0;$c->shipping=true;check(VST_Live_Shopping_Design::discount_label($c)==='Ücretsiz kargo','Kargo kuponu doğru vurgulanır');
