<?php
if (!defined('WP_CLI') || !WP_CLI || !in_array(wp_parse_url(home_url(),PHP_URL_HOST),['127.0.0.1','localhost'],true)) { throw new RuntimeException('Yalnız izole localhost WP-CLI test ortamında çalıştırın.'); }
add_filter('pre_wp_mail','__return_true');
function ensure_perf($ok,$message){if(!$ok)throw new Exception($message);echo "PASS $message\n";}
VST_Performance::install();global $wpdb;
$p=new WC_Product_Simple();$p->set_name('Velocity Performance QA '.time());$p->set_regular_price(100);$p->set_status('publish');$pid=$p->save();
$id=hash('sha256','performance-test-'.microtime(true));$now=time();$day=VST_Performance::day();
$empty=['items'=>[],'coupons'=>[],'total'=>0,'currency'=>'TRY'];
VST_Live_Shopping_Store::save($id,['user_id'=>0,'started_at'=>$now,'last_seen'=>$now,'cart_json'=>wp_json_encode($empty),'currency'=>'TRY'],false);
$path=wp_parse_url(get_permalink($pid),PHP_URL_PATH);
foreach(['view-token-a','view-token-b','view-token-a'] as $token)VST_Performance::observe($id,$empty,$empty,$path,$token,'https://www.google.com/','',true);
$get=function()use($wpdb,$pid,$day){return $wpdb->get_row($wpdb->prepare('SELECT * FROM '.VST_Performance::table()." WHERE day=%s AND kind='product' AND dimension=%s AND is_admin=0 AND currency='TRY'",$day,(string)$pid),ARRAY_A);};
$r=$get();ensure_perf((int)$r['views']===2 && (int)$r['visitors']===1,'Multiple tabs and repeated heartbeat dedupe, one daily unique');
$cart=['items'=>[['product_id'=>$pid,'quantity'=>2]],'coupons'=>[],'total'=>200,'currency'=>'TRY'];
VST_Performance::observe($id,$empty,$cart);VST_Performance::observe($id,$cart,$cart);
$r=$get();ensure_perf((int)$r['adds']===1 && (int)$r['added_qty']===2 && (int)$r['carts']===1,'Cart changes counted once, quantity separate');
$order=wc_create_order();$order->add_product($p,2);$order->set_currency('TRY');$order->calculate_totals();$order->save();
VST_Performance_Orders::bind($order,$id);$r=$get();ensure_perf((int)$r['orders']===0,'Pending order not counted as sale');
$order->update_status('processing');$r=$get();ensure_perf((int)$r['orders']===1 && (float)$r['revenue']===200.0,'Paid status contributes one order and net item revenue');
VST_Performance_Orders::reconcile($order->get_id());$r=$get();ensure_perf((int)$r['orders']===1 && (float)$r['revenue']===200.0,'Repeated order hook idempotent');
$items=$order->get_items();$iid=key($items);
$refund=wc_create_refund(['order_id'=>$order->get_id(),'amount'=>100,'line_items'=>[$iid=>['qty'=>1,'refund_total'=>100]],'refund_payment'=>false,'restock_items'=>false]);
ensure_perf(!is_wp_error($refund),'Partial refund created');$r=$get();ensure_perf((float)$r['revenue']===100.0 && (float)$r['units']===1.0,'Partial refund subtracts revenue and quantity');
$order=wc_get_order($order->get_id());$order->update_status('cancelled');$r=$get();ensure_perf((int)$r['orders']===0 && (float)$r['revenue']===0.0,'Cancellation reverses sales');
$order->update_status('completed');$r=$get();ensure_perf((int)$r['orders']===1 && (float)$r['revenue']===100.0,'Reinstating sale respects existing refund');
$report=VST_Performance_Report::get(['tab'=>'products','from'=>$day,'to'=>$day,'search'=>$p->get_name()]);ensure_perf($report['total']===1 && $report['rows'][0]['orders']==1,'Product report includes enriched aggregate');
$adminId=hash('sha256',$id.'admin');VST_Live_Shopping_Store::save($adminId,['user_id'=>1,'started_at'=>$now,'last_seen'=>$now,'cart_json'=>wp_json_encode($empty),'currency'=>'TRY'],false);
VST_Performance::observe($adminId,$empty,$empty,$path,'admin-token-a','','',true);
$excluded=VST_Performance_Report::get(['search'=>$p->get_name(),'from'=>$day,'to'=>$day]);$included=VST_Performance_Report::get(['search'=>$p->get_name(),'from'=>$day,'to'=>$day,'include_admin'=>'1']);ensure_perf($excluded['rows'][0]['views']==2 && $included['rows'][0]['views']==3,'Admin stats excluded by default and optionally included');
echo json_encode(['product_id'=>$pid,'order_id'=>$order->get_id(),'session'=>$id])."\n";

function qa($ok,$msg){if(!$ok)throw new Exception($msg);echo "PASS $msg\n";}
global $wpdb;$id=hash('sha256','abandon-'.microtime(true));$now=time();$empty=['items'=>[],'currency'=>'TRY'];$cart=['items'=>[['product_id'=>$pid,'quantity'=>1]],'currency'=>'TRY'];
VST_Live_Shopping_Store::save($id,['user_id'=>0,'started_at'=>$now,'last_seen'=>$now,'cart_json'=>wp_json_encode($cart),'cart_count'=>1,'currency'=>'TRY'],false);
VST_Performance::observe($id,$empty,$cart,'','abandon-token','','',true);
VST_Live_Shopping_Store::save($id,['last_seen'=>$now-1900],true);
$get=function()use($wpdb,$pid){return(float)$wpdb->get_var($wpdb->prepare('SELECT SUM(abandoned_carts) FROM '.VST_Performance::table()." WHERE kind='product' AND dimension=%s",(string)$pid));};
$before=$get();VST_Performance::mark_abandoned();qa($get()==$before+1,'Inactive cart becomes abandoned');VST_Performance::mark_abandoned();qa($get()==$before+1,'Repeated cron does not double count');
VST_Live_Shopping_Store::save($id,['last_seen'=>time()],true);VST_Performance::observe($id,$cart,$cart,'','return-token','','',true);qa($get()==$before,'Visitor return reverses abandonment');
VST_Live_Shopping_Store::save($id,['last_seen'=>time()-1900],true);VST_Performance::mark_abandoned();VST_Performance::resume($id);qa($get()==$before,'Order resume reverses abandonment');

// Önceki günün terk işareti, yeni günün ilk hareketi heartbeat olmasa da geri alınır.
$row=VST_Live_Shopping_Store::get($id);$state=json_decode($row['analytics_json'],true);$yesterday=VST_Performance::day(time()-DAY_IN_SECONDS);$state['day']=$yesterday;
VST_Live_Shopping_Store::save($id,['analytics_json'=>wp_json_encode($state),'last_seen'=>time()-1900],true);
$base=$get();VST_Performance::mark_abandoned();qa($get()==$base+1,'Prior day abandonment recorded');
VST_Performance::observe($id,$cart,$cart);qa($get()==$base,'First next-day server cart activity reverses prior-day abandonment');
