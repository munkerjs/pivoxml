<?php
require __DIR__.'/live-shopping.php';
require_once __DIR__.'/../velocity-storefront/includes/class-vst-performance.php';
check(VST_Performance::source('https://www.google.com/','',false)==='google_organic','Google organik sınıflandırılır');
check(VST_Performance::source('https://google.com.evil.example/','',false)==='referral','Taklit domain Google sayılmaz');
check(VST_Performance::source('','google_paid',true)==='google_paid','Kaynak sınıfı allowlist ile alınır');
check(VST_Performance::source('','private@example.com',false)==='direct','Ham UTM veya kişisel değer saklanmaz');
$d=VST_Performance::cart_delta(['items'=>[['product_id'=>10,'quantity'=>2]]],['items'=>[['product_id'=>10,'quantity'=>5]]]);check($d[10]['adds']===1 && $d[10]['added_qty']==3,'Adet artışı bir işlem ve üç adet sayılır');
check(VST_Performance::cart_delta(['items'=>[['product_id'=>10,'quantity'=>2]]],['items'=>[['product_id'=>10,'quantity'=>2]]])===[],'Değişmeyen sepet yeniden sayılmaz');
check(VST_Performance::opportunity(['views'=>30,'visitors'=>25,'carts'=>0,'orders'=>0,'out_views'=>0])['opportunity']==='İlgi var, sepet az','Yeterli trafik düşük sepet fırsatı');
check(VST_Performance::opportunity(['views'=>3,'visitors'=>3,'carts'=>0,'orders'=>0,'out_views'=>0])===null,'Yetersiz trafik öneri üretmez');

$net=VST_Performance_Orders::net_lines([['id'=>1,'units'=>2,'revenue'=>100],['id'=>2,'units'=>1,'revenue'=>100]],50);
check($net[0]['revenue']===75.0 && $net[1]['revenue']===75.0,'Satırsız iade kalan ürün gelirine orantılı dağıtılır');
check(VST_Performance::opportunity(['carts'=>10,'abandoned_carts'=>6])['opportunity']==='Sepet sık terk ediliyor','Yeterli tekil sepet ve terk oranı fırsatı');
