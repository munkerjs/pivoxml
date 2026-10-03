<?php
/** Yalnız localhost WordPress test ortamı: php /tmp/growth-integration.php */
require '/var/www/html/wp-load.php';
if(PHP_SAPI!=='cli'||!in_array(wp_parse_url(home_url(),PHP_URL_HOST),['localhost','127.0.0.1'],true))throw new RuntimeException('Yalnız yerel test ortamı.');
add_filter('pre_wp_mail','__return_true');
function growth_assert($value,$message){if(!$value)throw new Exception($message);echo "PASS $message\n";}
function growth_request($method,$path,$body=null,$query=[]){$r=new WP_REST_Request($method,'/velocity/v1/growth'.$path);if($body!==null){$r->set_header('content-type','application/json');$r->set_body(wp_json_encode($body));}$r->set_query_params($query);return rest_do_request($r);}
VST_Performance::install();$id=wp_generate_uuid4();$route='/campaigns/'.$id;
wp_set_current_user(0);growth_assert(growth_request('GET','/report')->get_status()===401,'anonymous report denied');growth_assert(growth_request('PUT',$route,[])->get_status()===401,'anonymous campaign write denied');
$admins=get_users(['role'=>'administrator','number'=>1]);wp_set_current_user($admins[0]->ID);
$day=VST_Performance::day();$report=growth_request('GET','/report',null,['from'=>$day,'to'=>$day,'page'=>1]);growth_assert($report->get_status()===200,'administrator report succeeds');foreach(['products','sources','coupons','funnel','currency','timezone','observedAt'] as $field)growth_assert(array_key_exists($field,$report->get_data()),'report field '.$field);
growth_assert(isset($report->get_data()['funnel']['steps']),'funnel returns actual steps');
$p=new WC_Product_Simple();$p->set_name('Growth integration product');$p->set_regular_price('100');$p->set_status('publish');$pid=$p->save();
$c=new WC_Coupon();$c->set_code('growth-smoke-'.substr($id,0,8));$c->set_discount_type('percent');$c->set_amount(10);$c->set_date_expires(time()+86400);$cid=$c->save();
$spec=['title'=>'Seçili ürünleri keşfedin','body'=>'Mağazamızın seçkisini inceleyin.','buttonText'=>'İncele','url'=>home_url('/shop/'),'imageUrl'=>'https://assets.pivo.example/image.png','kind'=>'products','audience'=>'all','placement'=>'shortcode','productIds'=>[$pid],'couponCode'=>$c->get_code(),'endsAt'=>gmdate('c',time()+86400),'enabled'=>true];
try {
    $created=growth_request('PUT',$route,$spec);growth_assert($created->get_status()===200,'valid existing coupon campaign accepted');$body=$created->get_data();growth_assert($body['active']===true&&$body['spec']['couponCode']===$c->get_code(),'coupon and active response correct');growth_assert($body['spec']['imageUrl']===$spec['imageUrl'],'external HTTPS Pivo image accepted');
    growth_assert(growth_request('PUT',$route,$spec)->get_data()===$body,'actual WP PUT retry idempotent');
    $p->set_stock_status('outofstock');$p->save();
    growth_assert(growth_request('PUT',$route,$spec)->get_status()===400,'out-of-stock selected product rejected');
    growth_assert(growth_request('GET',$route)->get_data()['active']===false,'stock change disables existing campaign');
    growth_assert(growth_request('GET',$route.'/display')->get_data()['active']===false,'out-of-stock campaign not publicly promoted');
    $p->set_stock_status('instock');$p->save();
    $bad=$spec;$bad['couponCode']='does-not-exist';growth_assert(growth_request('PUT',$route,$bad)->get_status()===400,'nonexistent coupon rejected');
    $bad=$spec;$bad['title']='%50 indirim';growth_assert(growth_request('PUT',$route,$bad)->get_status()===400,'unverified discount claim rejected');
    $html=do_shortcode($body['shortcode']);growth_assert(strpos($html,'vst-growth-slot')!==false&&strpos($html,$id)!==false,'shortcode produces fresh display placeholder');
    wp_set_current_user(0);$display=growth_request('GET',$route.'/display');$public=$display->get_data();growth_assert($public['active']&&count($public['products'])===1,'anonymous display product payload');growth_assert($display->get_headers()['Cache-Control']==='no-store, private','display cannot cache stale stopped state');
    $event=['kind'=>'views','session'=>str_repeat('c',32),'token'=>$public['token']];growth_assert(growth_request('POST',$route.'/event',$event)->get_status()===200,'anonymous measured view');growth_request('POST',$route.'/event',$event);
    wp_set_current_user($admins[0]->ID);growth_assert(growth_request('GET',$route)->get_data()['stats']['views']===1,'actual WP deduped event count');
    growth_assert(growth_request('POST',$route.'/stop')->get_data()['active']===false,'actual WP stop active false');growth_assert(growth_request('POST',$route.'/stop')->get_status()===200,'actual WP stop retry');
    wp_set_current_user(0);growth_assert(growth_request('GET',$route.'/display')->get_data()['active']===false,'stopped campaign no longer publicly displayed');
    wp_set_current_user($admins[0]->ID);growth_request('PUT',$route,$spec);
    $c->set_usage_limit(1);$c->set_usage_count(1);$c->save();
    growth_assert(growth_request('GET',$route)->get_data()['active']===false,'exhausted coupon disables existing campaign');
    growth_assert(growth_request('GET',$route.'/display')->get_data()['active']===false,'exhausted coupon hidden publicly');
    $c->set_usage_count(0);$c->save();$c->set_date_expires(time()-100);$c->save();growth_assert(growth_request('GET',$route)->get_data()['active']===false,'expired coupon disables existing campaign');growth_assert(growth_request('GET',$route.'/display')->get_data()['active']===false,'expired coupon hidden publicly');growth_assert(growth_request('PUT',$route,$spec)->get_status()===400,'expired Woo coupon rejected');
}finally{delete_option(VST_Growth::key($id));delete_option(VST_Growth::key($id).'_stats');$p->delete(true);$c->delete(true);}
echo "Growth WordPress REST integration passed\n";
