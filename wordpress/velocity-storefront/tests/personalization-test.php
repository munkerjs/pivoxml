<?php
// WordPress bağımsız test: php tests/personalization-test.php
define('ABSPATH', '/');
function wp_strip_all_tags($s){return trim(strip_tags($s));}
require __DIR__.'/../includes/class-vst-personalization.php';
function check($v,$l){if(!$v){fwrite(STDERR,"FAIL: $l\n");exit(1);}}
$n=VST_Personalization::normalize(['fields'=>[
  ['id'=>'isim','type'=>'text','label'=>'<b>İsim</b>','required'=>true,'maxLength'=>999],
  ['id'=>'isim','type'=>'text','label'=>'Tekrar'],
  ['id'=>'x','type'=>'exec','label'=>'Kötü'],
  ['id'=>'renk','type'=>'color','label'=>'Renk','options'=>[['label'=>'Kırmızı','hex'=>'#FF0000','price'=>'5,5'],['label'=>'Mavi','hex'=>'javascript:']]],
  ['id'=>'bos','type'=>'select','label'=>'Boş','options'=>[]],
  ['id'=>'hediye','type'=>'checkbox','label'=>'Hediye','required'=>true,'price'=>20],
  ['id'=>'foto','type'=>'image','label'=>'Foto','accept'=>['png','php','pdf'],'maxMb'=>999],
]]);
check(count($n)===4,'alan sayısı');
check($n[0]['label']==='İsim' && $n[0]['maxLength']===200 && $n[0]['required'],'metin');
check($n[1]['options'][0]['hex']==='#ff0000' && $n[1]['options'][0]['price']===5.5 && $n[1]['options'][1]['hex']==='#cccccc','renk');
check($n[2]['required']===false && $n[2]['price']===20.0,'onay');
check($n[3]['accept']===['png'] && $n[3]['maxMb']===50,'görsel');
check(VST_Personalization::normalize(null)===[] && VST_Personalization::normalize(['fields'=>'x'])===[],'boş');
echo "personalization ok\n";
