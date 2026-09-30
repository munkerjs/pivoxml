<?php
require __DIR__.'/live-shopping.php';
function wc_format_coupon_code($v){return strtolower(trim($v));}
function wc_format_decimal($v){return str_replace(',','.',(string)$v);}
require_once __DIR__.'/../velocity-storefront/includes/class-vst-live-shopping-coupons.php';
$input=['code'=>'OZEL10','discount_type'=>'percent','amount'=>'10,5','minutes'=>'30','usage_limit'=>'1','minimum_amount'=>'100'];
$d=VST_Live_Shopping_Coupons::validate($input);
check($d['code']==='ozel10' && $d['amount']===10.5 && $d['usage_limit']===1,'Hızlı kupon yerel ondalık ve tek kullanım sınırını korur');
foreach ([['amount'=>'101'],['amount'=>'-1'],['amount'=>'oops'],['minutes'=>'0'],['usage_limit'=>'0'],['discount_type'=>'evil'],['minimum_amount'=>'-1'],['code'=>'']] as $bad) {
 $threw=false;try {VST_Live_Shopping_Coupons::validate(array_merge($input,$bad));}catch(RuntimeException $e){$threw=true;}check($threw,'Geçersiz kupon parametresi reddedilir: '.key($bad));
}
