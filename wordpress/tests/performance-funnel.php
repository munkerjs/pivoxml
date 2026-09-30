<?php
require __DIR__.'/performance.php';
require_once __DIR__.'/../velocity-storefront/includes/class-vst-performance-funnel.php';
check(VST_Performance_Funnel::advance(0,false,true,true)===0,'Doğrudan sepet/ödeme ürün hunisini başlatmaz');
check(VST_Performance_Funnel::advance(0,true,false,false)===1,'Ürün görüntüleme huniyi başlatır');
check(VST_Performance_Funnel::advance(1,false,false,true)===1,'Sepete eklemeden ödeme adımı atlanamaz');
check(VST_Performance_Funnel::advance(1,false,true,false)===2,'Gerçek ekleme ikinci adıma geçirir');
check(VST_Performance_Funnel::advance(2,false,false,true)===3,'Ödeme sayfası üçüncü adıma geçirir');
check(VST_Performance_Funnel::advance(3,true,true,true)===3,'Tekrarlar huniyi çoğaltmaz');
$steps=VST_Performance_Funnel::steps([10,4,2,1]);
check($steps[1]['rate']===40.0 && $steps[1]['lost']===6,'Adımlar arası dönüşüm ve kayıp hesaplanır');
check(VST_Performance_Funnel::steps([0,0,0,0])[1]['rate']===null,'Veri yokken sahte sıfır oran gösterilmez');
