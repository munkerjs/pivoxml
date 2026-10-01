<?php
if (!defined('WP_CLI') || !WP_CLI || !in_array(wp_parse_url(home_url(),PHP_URL_HOST),['localhost','127.0.0.1'],true))throw new RuntimeException('Local test only');
function contract_ok($v,$m){if(!$v)throw new RuntimeException($m);echo "PASS $m\n";}
add_filter('pre_wp_mail','__return_true');
$c=new VST_Contracts();
$old=get_option('vst_contract_templates',null);delete_option('vst_contract_templates');
$page=get_page_by_path('mesafeli-satis-sozlesmesi');$pid=$page?$page->ID:wp_insert_post(['post_type'=>'page','post_status'=>'publish','post_name'=>'mesafeli-satis-sozlesmesi','post_title'=>'Local contract']);$original=get_post($pid)->post_content;
try {
 wp_update_post(['ID'=>$pid,'post_content'=>'<p>PRIVATE ORIGINAL {{fatura_adi}} {{siparis_no}} {{urun_tablosu}}</p>']);
 $store=VST_Contract_Templates::all();contract_ok(strpos($store['mesafeli']['content'],'PRIVATE ORIGINAL')!==false,'Legacy template migrates once');
 wp_update_post(['ID'=>$pid,'post_content'=>'PUBLIC STATIC REVISED']);
 contract_ok(strpos(VST_Contract_Templates::get('mesafeli-satis-sozlesmesi'),'PRIVATE ORIGINAL')!==false,'Public edits cannot change checkout template');
 $r=new ReflectionMethod(VST_Checkout::class,'doc_raw');$r->setAccessible(true);contract_ok(strpos($r->invoke(new VST_Checkout(),'mesafeli-satis-sozlesmesi'),'PRIVATE ORIGINAL')!==false,'Checkout uses private template');
 $safe=$c->render_with('<p>{{fatura_adi}}</p>{{urun_tablosu}}',['fatura_adi'=>'<img src=x onerror=alert(1)>','urun_tablosu'=>'<table><tr><td>OK</td></tr></table>']);contract_ok(strpos($safe,'<img')===false && strpos($safe,'<table>')!==false,'Customer text escaped while trusted product table preserved');
 try{VST_Contract_Templates::validate('<p>{{typo_field}}</p>');throw new Exception('accepted bad field');}catch(InvalidArgumentException $e){echo "PASS Unknown token rejected\n";}
 contract_ok(strpos(VST_Contract_Templates::validate('<script>alert(1)</script><p>{{fatura_adi}}</p>'),'<script')===false,'Template scripts stripped');
 $p=new WC_Product_Simple();$p->set_name('Contract QA');$p->set_regular_price('100');$p->save();
 $o=new WC_Order();$o->set_billing_first_name('First Buyer');$o->set_currency('TRY');$o->add_product($p,1);$o->calculate_totals();
 $c->freeze_order($o);$o->save();$c->capture_order($o);
 $snapshot=$o->get_meta('_vst_contract_snapshot');contract_ok(strpos($snapshot['documents']['mesafeli']['html'],'First Buyer')!==false && strpos($snapshot['documents']['mesafeli']['html'],(string)$o->get_order_number())!==false,'Order snapshot includes buyer and assigned order number');
 $store['mesafeli']['content']='<p>NEW TEMPLATE {{fatura_adi}}</p>';update_option('vst_contract_templates',$store,false);$o->set_billing_first_name('Edited Buyer');$o->save();$c->capture_order($o);
 contract_ok($o->get_meta('_vst_contract_snapshot')===$snapshot,'Order and template edits cannot rewrite saved document');
 $files=$c->attach_contracts([],'customer_processing_order',$o);contract_ok(count($files)===2 && strpos(file_get_contents($files[0]),'First Buyer')!==false,'Email uses immutable documents');
 $legacy=wc_create_order();contract_ok($c->attach_contracts([],'customer_completed_order',$legacy)===[],'Old order gets no fabricated new contract');
} finally {wp_update_post(['ID'=>$pid,'post_content'=>$original]);if($old===null)delete_option('vst_contract_templates');else update_option('vst_contract_templates',$old,false);}
// Checkout and order vocabularies must match; unknown shipping placeholders never leak.
wc_load_cart();$c=new VST_Contracts();$vars=$c->cart_variables(['billing_first_name'=>'Billing','billing_address_1'=>'Bill street','billing_address_2'=>'Floor B','billing_country'=>'TR','ship_to_different_address'=>'1','shipping_first_name'=>'Shipping','shipping_address_1'=>'Ship street','shipping_address_2'=>'Floor S','shipping_country'=>'TR','shipping_postcode'=>'34000']);
contract_ok($vars['teslimat_adres_1']==='Ship street' && $vars['teslimat_adres_2']==='Floor S' && $vars['teslimat_posta_kodu']==='34000','Checkout uses separate shipping fields');
contract_ok($c->render_with('{{ fatura_adres_1 }} / {{teslimat_adres_2}}',$vars)==='Bill street / Floor S','Numbered address tokens and whitespace render');
contract_ok(!array_diff(VST_Contract_Templates::keys(),array_keys($vars)),'Every advertised placeholder resolves in checkout');
contract_ok(!array_diff(VST_Contract_Templates::keys(),array_keys($c->variables($o))),'Every advertised placeholder resolves on order');
$cleared=$c->cart_variables(['billing_first_name'=>'']);contract_ok($cleared['fatura_adi']==='','Explicitly cleared checkout value stays empty');
$old=get_option('vst_contract_templates',null);delete_option('vst_contract_templates');$page=get_page_by_path('mesafeli-satis-sozlesmesi');$original=$page->post_content;
try {
 wp_update_post(['ID'=>$page->ID,'post_content'=>'REVISION ORIGINAL {{fatura_adi}}']);wp_save_post_revision($page->ID);
 wp_update_post(['ID'=>$page->ID,'post_content'=>'PUBLIC STATIC AFTER EDIT']);
 $all=VST_Contract_Templates::all();contract_ok(strpos($all['mesafeli']['content'],'REVISION ORIGINAL')!==false,'Already edited public page recovers latest tokenized revision');
 contract_ok(get_post($page->ID)->post_content==='PUBLIC STATIC AFTER EDIT','Migration never edits public page');
} finally {wp_update_post(['ID'=>$page->ID,'post_content'=>$original]);if($old===null)delete_option('vst_contract_templates');else update_option('vst_contract_templates',$old,false);}
$o->set_billing_address_1('Billing road');$o->set_billing_address_2('Billing floor');$o->set_billing_company('Billing Corp');$o->set_billing_postcode('12345');$o->set_shipping_address_1('Other street');$o->set_shipping_address_2('');$o->set_shipping_company('');$o->set_shipping_postcode('');
$vars=$c->variables($o);contract_ok($vars['teslimat_adres_2']==='' && $vars['teslimat_sirket']==='' && $vars['teslimat_posta_kodu']==='','Separate order shipping keeps empty optional fields');
$o->set_status('pending');$o->set_billing_first_name('Retry Buyer');$prior=$o->get_meta('_vst_contract_snapshot');
$c->freeze_checkout_order($o);$o->save();$c->capture_order($o);$retried=$o->get_meta('_vst_contract_snapshot');
contract_ok($retried!==$prior && strpos($retried['documents']['mesafeli']['html'],'Retry Buyer')!==false,'Retry captures newly accepted customer data');
$history=$o->get_meta('_vst_contract_previous_attempt');contract_ok($history['snapshot']===$prior,'Retry retains previous immutable copy');
$newFiles=$c->attach_contracts([],'customer_processing_order',$o);contract_ok($files[0]!==$newFiles[0] && strpos(file_get_contents($newFiles[0]),'Retry Buyer')!==false && strpos(file_get_contents($files[0]),'First Buyer')!==false,'New attempt gets distinct archive without overwriting previous file');
