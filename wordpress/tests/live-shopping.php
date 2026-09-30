<?php
/** Saf politika testleri; müşteri/sipariş veya ağa yazmaz. */
define('ABSPATH', __DIR__.'/');
function wp_parse_url($s,$part=-1){return parse_url($s,$part);}
function home_url($path=''){return 'https://shop.example'.$path;}
function sanitize_text_field($s){return trim(strip_tags($s));}
function wp_strip_all_tags($s){return strip_tags($s);}
require __DIR__.'/../velocity-storefront/includes/class-vst-live-shopping.php';
require __DIR__.'/../velocity-storefront/includes/class-vst-live-shopping-store.php';
function check($ok,$msg){if(!$ok)throw new Exception($msg);echo "PASS $msg\n";}
check(VST_Live_Shopping::safe_path('https://shop.example/product/pen/?email=private#token')==='/product/pen/','URL sorgu ve fragment kaydedilmez');
check(VST_Live_Shopping::safe_path('https://evil.example/steal')==='','Dış site yolu reddedilir');
check(VST_Live_Shopping::safe_path('/checkout/order-received/123/?key=secret')==='/checkout/','Sipariş kimliği ve anahtarı saklanmaz');
check(VST_Live_Shopping::same_origin('https://shop.example','https://shop.example'),'Aynı origin geçerli');
check(!VST_Live_Shopping::same_origin('https://shop.example.evil.test','https://shop.example'),'Origin suffix saldırısı reddedilir');
check(!VST_Live_Shopping::same_origin('http://shop.example','https://shop.example'),'Şema farklıysa origin reddedilir');
check(!VST_Live_Shopping::same_origin('https://shop.example:444','https://shop.example'),'Port farklıysa origin reddedilir');
$row=['order_id'=>0,'cart_count'=>2,'last_seen'=>950];
check(VST_Live_Shopping_Store::status($row,1000)==='active','Yakın sinyal aktif sepet');
check(VST_Live_Shopping_Store::status($row,1200)==='inactive','Sinyali kesilen sepet bekliyor');
check(VST_Live_Shopping_Store::status($row,2800)==='abandoned','30dk sonra terk edilmiş');
$row['order_id']=4;check(VST_Live_Shopping_Store::status($row,2800)==='converted','Sipariş oluşan sepet terk edilmiş olmaz');
$offer=['session_id'=>'A','status'=>'queued','expires_at'=>2000];
check(VST_Live_Shopping::offer_available($offer,'A',1000),'Kendi geçerli teklifini kullanabilir');
check(!VST_Live_Shopping::offer_available($offer,'B',1000),'Başka oturum teklifi okuyamaz/uygulayamaz');
check(!VST_Live_Shopping::offer_available($offer,'A',2000),'Süresi dolan teklif kullanılamaz');
$offer['status']='revoked';check(!VST_Live_Shopping::offer_available($offer,'A',1000),'Geri çekilen teklif kullanılamaz');
$before=['items'=>[['key'=>'a','name'=>'Kalem','quantity'=>2]],'coupons'=>[]];
$after=['items'=>[['key'=>'a','name'=>'Kalem','quantity'=>1],['key'=>'b','name'=>'Defter','quantity'=>3]],'coupons'=>['INDIRIM']];
$events=VST_Live_Shopping::cart_changes($before,$after);
check(count($events)===3,'Adet değişimi, ekleme ve kupon ayrı olay');
check(count(VST_Live_Shopping::cart_changes($after,$after))===0,'Heartbeat aynı sepete tekrar olay üretmez');
check(count(VST_Live_Shopping::cart_changes($before,['items'=>[],'coupons'=>[]]))===1,'Sepetten çıkarma kaydedilir');

$_COOKIE=['cmplz_statistics'=>'deny'];check(VST_Live_Shopping::consent_denied(),'CMP reddi sunucu hooklarını da durdurur');
$_COOKIE=['cookieyes-consent'=>'consentid:abc,analytics:no,necessary:yes'];check(VST_Live_Shopping::consent_denied(),'CookieYes reddi sunucuda geçerli');
$_COOKIE=['vst_live_permission'=>'no'];check(VST_Live_Shopping::consent_denied(),'Yerel izin iptali sunucuda geçerli');
$_COOKIE=['vst_live_permission'=>'yes','cmplz_statistics'=>'deny'];check(VST_Live_Shopping::consent_denied(),'Yerel izin CMP reddini ezmez');
$_COOKIE=[];check(!VST_Live_Shopping::consent_denied(),'İzin yokluğu tek başına red sayılmaz; heartbeat ayrıca açık izin ister');

check(VST_Live_Shopping::text('Sepetinize %10 indirim <b>fırsatı</b>',120)==='Sepetinize %10 indirim fırsatı','İndirim yüzdesi korunur, HTML temizlenir');
