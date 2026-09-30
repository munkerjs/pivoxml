<?php
/** İzole Woo/WordPress doubles; ağ veya gerçek sipariş yazmaz. */
define('ABSPATH', __DIR__);
class WP_Error { public $code; function __construct($code, $message, $data) { $this->code=$code; } }
function is_wp_error($value) { return $value instanceof WP_Error; }
function clean_post_cache($id) {}
$stored=[];
function get_post_meta($id,$key,$single) { global $stored; return $stored[$key]??''; }
class FakeDb { public $prefix='wp_'; function prepare($q,$key) { return $q; } function get_var($q) { return '1'; } }
$wpdb=new FakeDb();
function wc_update_product_stock($p,$n,$operation) { $p->stock=$n; }
class FakeProduct {
 public $price=100; public $stock=20; public $meta=[]; public $backorders='yes'; public $status='instock';
 function get_price(){return $this->price;} function get_name(){return 'Test ürün';}
 function has_enough_stock($q){return $this->stock >= $q;}
 function get_id(){return 1;} function get_stock_quantity(){return $this->stock;}
 function set_stock_quantity($n){$this->stock=$n;} function set_stock_status($s){$this->status=$s;}
 function set_manage_stock($b){} function set_backorders($b){$this->backorders=$b;}
 function update_meta_data($k,$v){$this->meta[$k]=$v;} function get_meta($k){return $this->meta[$k]??'';}
}
class FakeRequest { public $meta; function __construct($meta){$this->meta=$meta;} function get_param($key){return array_map(fn($k,$v)=>['key'=>$k,'value'=>$v],array_keys($this->meta),array_values($this->meta));} }
require __DIR__.'/../velocity-storefront/includes/class-vst-excel-offers.php';
function check($truth,$message){if(!$truth){throw new Exception($message);} echo "PASS $message\n";}
function run_offer($updates=[]){$p=new FakeProduct();$r=new FakeRequest(array_merge(['_vst_excel_revision'=>'r1','_vst_excel_revision_at'=>'1000','_vst_excel_offer'=>'yes','_vst_excel_expires'=>time()+1000,'_vst_excel_stop'=>'no'],$updates));return VST_Excel_Offers::before_rest_save($p,$r,false);}
$stored=['_vst_excel_revision'=>'r1','_vst_excel_revision_at'=>'1000','_vst_excel_offer'=>'yes','_stock'=>7];
$p=run_offer();check($p->stock===7,'Aynı revizyon stale DB stoğunu geri yükseltmez');check($p->backorders==='no','Backorder kapalı');
$p=run_offer(['_vst_excel_revision'=>'r2','_vst_excel_revision_at'=>'2000']);check($p->stock===20,'Yeni onaylı revizyon stoğu günceller');
$p=run_offer(['_vst_excel_revision_at'=>'900']);check($p instanceof WP_Error && $p->code==='excel_stale_revision','Eski revizyon reddedilir');
$p=run_offer(['_vst_excel_expires'=>1]);check($p->stock===0 && $p->status==='outofstock','Süre dolunca site sıfırlar');
$stored['_vst_excel_stop']='yes';$p=run_offer();check($p->stock===0,'Durdurulan revizyon yeniden açılamaz');
$stored['_vst_excel_offer']='no';$p=run_offer();check($p instanceof WP_Error && $p->code==='excel_released_revision','Tükenen revizyon gecikmiş istekle açılamaz');
$p=run_offer(['_vst_excel_offer'=>'no']);check($p->stock===20,'XML dönüşü teklif kotasıyla sınırlandırılmaz');
$stored['_vst_excel_offer']='yes';$p=VST_Excel_Offers::before_rest_save(new FakeProduct(),new FakeRequest([]),false);check($p instanceof WP_Error && $p->code==='excel_revision_required','Yönetilen üründe metasız yazım reddedilir');
$p=new FakeProduct();$p->meta=['_vst_excel_offer'=>'yes','_vst_excel_expires'=>1];check(!VST_Excel_Offers::purchasable(true,$p),'Süresi dolan ürün satın alınamaz');
VST_Excel_Offers::after_rest_save(new FakeProduct(), null, false);
$stored=['_vst_excel_offer'=>'yes','_stock'=>7];$p=new FakeProduct();VST_Excel_Offers::before_stock($p);$p->stock=12;VST_Excel_Offers::after_stock($p);check($p->stock===7,'İade aynı satış kotasını geri açmaz');
$p=new FakeProduct();$p->meta=['_vst_excel_offer'=>'yes','_vst_excel_offer_id'=>'offer1','_vst_excel_revision'=>'revision1'];
$item=new class { public $meta=[]; function add_meta_data($k,$v,$unique){$this->meta[$k]=$v;} };
VST_Excel_Offers::order_line($item,'key',['data'=>$p],null);check($item->meta===['_vst_excel_offer_id'=>'offer1','_vst_excel_revision'=>'revision1'],'Sipariş satırı teklif kimliğini checkout anında sabitler');
VST_Excel_Offers::release_all();

// Ödeme tercihi yalnız Excel kontrolünü değiştirir; normal Woo sonucu korunur.
$p=new FakeProduct();$p->meta=['_vst_excel_offer'=>'yes','_vst_excel_expires'=>1,'_vst_excel_checkout_guard'=>'no'];
check(VST_Excel_Offers::purchasable(true,$p),'Ödeme kontrolü kapalı ürün Excel süresi nedeniyle engellenmez');
check(!VST_Excel_Offers::purchasable(false,$p),'Ödeme tercihi Woo engelini kaldırmaz');
$notices=[];$current=$p;
function wc_add_notice($message,$type){global $notices;$notices[]=$message;}
function wc_get_product($id){global $current;return $current;}
$cart=new class {public $items=[];function get_cart(){return $this->items;}};
$woo=(object)['cart'=>$cart];
function WC(){global $woo;return $woo;}
$cartProduct=clone $p;$cartProduct->price=80;
$cart->items=[['data'=>$cartProduct,'quantity'=>1]];
VST_Excel_Offers::check_cart();
check(count($notices)===0,'Kapalı tercihte bayat fiyat ve süre Excel ödeme hatası üretmez');
$p->meta['_vst_excel_checkout_guard']='yes';
VST_Excel_Offers::check_cart();
check(count($notices)===1,'Açık tercihte aynı sepet Excel ödeme hatası üretir');
unset($p->meta['_vst_excel_checkout_guard']);
VST_Excel_Offers::check_cart();
check(count($notices)===2,'Tercihi olmayan eski ürünler korumalı kalır');
$p->meta['_vst_excel_checkout_guard']='no';
$p->meta['_vst_excel_offer_id']='o2';$p->meta['_vst_excel_revision']='r2';
VST_Excel_Offers::order_line($item,'key',['data'=>$p],null);
check($item->meta['_vst_excel_offer_id']==='o2','Kontrol kapalıyken sipariş kota eşleştirmesi korunur');
