<?php
/** Woo HPOS uyumlu, iptal/iade durumunda geri alınabilen sipariş katkısı. */
if (!defined('ABSPATH')) { exit; }
class VST_Performance_Orders {
    public static function bind($order,$session_id) {
        VST_Performance::resume($session_id);
        global $wpdb;$row=VST_Live_Shopping_Store::get($session_id);if(!$row)return;
        $state=json_decode($row['analytics_json']??'',true)?:[];
        $funnel=VST_Performance_Funnel::bind($state,$order->get_currency());
        if($funnel)VST_Live_Shopping_Store::save($session_id,['analytics_json'=>wp_json_encode($state)],true);
        $codes=$wpdb->get_col($wpdb->prepare('SELECT DISTINCT coupon_code FROM '.VST_Live_Shopping_Store::table('offers')." WHERE session_id=%s AND status='applied'",$session_id));
        $ctx=['funnel'=>$funnel,'day'=>VST_Performance::day($order->get_date_created()?$order->get_date_created()->getTimestamp():time()),'source'=>$state['source']??'direct','admin'=>VST_Performance::admin($row),'currency'=>$order->get_currency(),'coupons'=>array_values(array_intersect(array_map('wc_format_coupon_code',$codes),array_map('wc_format_coupon_code',$order->get_coupon_codes())))];
        if($wpdb->query($wpdb->prepare('INSERT IGNORE INTO '.VST_Performance::table('orders').' (order_id,context_json,contribution_json) VALUES (%d,%s,%s)',$order->get_id(),wp_json_encode($ctx),'{}'))===false)throw new RuntimeException('Sipariş bağlantısı kaydedilemedi.');
        self::reconcile($order->get_id());
    }
    /** Ürün bazlı iadelerden sonra kalan tutara, satırsız iade orantılı uygulanır. */
    public static function net_lines($lines,$unallocated=0) {
        $total=array_sum(array_column($lines,'revenue'));$factor=$total>0?max(0,1-max(0,$unallocated)/$total):0;
        foreach($lines as &$line){$line['revenue']=round(max(0,$line['revenue'])*$factor,6);$line['units']=max(0,$line['units']);}unset($line);return $lines;
    }
    public static function contribution($order,$ctx) {
        if(!$order || !in_array($order->get_status(),['processing','completed'],true))return [];
        $lines=[];$lineRefund=0;
        foreach($order->get_items() as $iid=>$item){
            $pid=(int)$item->get_product_id();if(!$pid)continue;
            $refund=abs((float)$order->get_total_refunded_for_item($iid));$lineRefund+=$refund;
            $lines[]=['id'=>$pid,'units'=>max(0,(float)$item->get_quantity()+(float)$order->get_qty_refunded_for_item($iid)),'revenue'=>max(0,(float)$item->get_total()-$refund)];
        }
        $netRefund=max(0,(float)$order->get_total_refunded()-(float)$order->get_total_tax_refunded()-(float)$order->get_total_shipping_refunded());
        $lines=self::net_lines($lines,max(0,$netRefund-$lineRefund));$products=[];
        foreach($lines as $line){$p=$line['id'];if(!isset($products[$p]))$products[$p]=['units'=>0,'revenue'=>0];$products[$p]['units']+=$line['units'];$products[$p]['revenue']+=$line['revenue'];}
        $out=[];$revenue=0;$units=0;
        foreach($products as $p=>$v){$v['orders']=($v['units']>0 || $v['revenue']>0)?1:0;$out['product:'.$p]=$v;$revenue+=$v['revenue'];$units+=$v['units'];}
        $out['source:'.$ctx['source']]=['orders'=>1,'units'=>$units,'revenue'=>$revenue];
        foreach($order->get_items('coupon') as $item){$code=wc_format_coupon_code($item->get_code());if(!in_array($code,$ctx['coupons'],true))continue;
            // Kupon dönüşümü ilişkilendirilmiş sipariş tutarıdır; birden çok kupon varsa satırlar toplanmaz.
            $original=array_sum(array_map(function($i){return (float)$i->get_total();},$order->get_items()));
            $out['coupon:'.$code]=['orders'=>1,'units'=>$units,'revenue'=>$revenue,'discount'=>(float)$item->get_discount()*($original>0?min(1,$revenue/$original):0)];
        }
        if(!empty($ctx['funnel'])){
            $fullRefund=(float)$order->get_total()>0 && (float)$order->get_total_refunded()>=(float)$order->get_total();
            $out['funnel:'.$ctx['funnel']]=['orders'=>$fullRefund?0:1];
        }
        return $out;
    }
    public static function reconcile($id,$remove=false) {
        global $wpdb;$table=VST_Performance::table('orders');
        VST_Live_Shopping_Store::locked('performance-order:'.$id,function()use($id,$remove,$table,$wpdb){
            $row=$wpdb->get_row($wpdb->prepare("SELECT * FROM $table WHERE order_id=%d",$id),ARRAY_A);if(!$row)return;
            $ctx=json_decode($row['context_json'],true);$old=json_decode($row['contribution_json'],true)?:[];
            $new=$remove?[]:self::contribution(wc_get_order($id),$ctx);
            if($new===$old)return;
            $wpdb->query('START TRANSACTION');
            try{
                foreach(array_unique(array_merge(array_keys($old),array_keys($new))) as $key){
                    list($kind,$dimension)=explode(':',$key,2);
                    if($kind==='funnel'){VST_Performance_Funnel::order_delta($dimension,(int)($new[$key]['orders']??0)-(int)($old[$key]['orders']??0));continue;}
                    $delta=[];
                    foreach(VST_Performance::METRICS as $m){$delta[$m]=(float)($new[$key][$m]??0)-(float)($old[$key][$m]??0);}
                    VST_Performance::add($ctx['day'],$kind,$dimension,$ctx['admin'],$ctx['currency'],$delta);
                }
                if($wpdb->update($table,['contribution_json'=>wp_json_encode($new)],['order_id'=>$id])===false)throw new RuntimeException('Sipariş özeti kaydedilemedi.');
                if($wpdb->query('COMMIT')===false)throw new RuntimeException('Sipariş özeti tamamlanamadı.');
            }catch(Throwable $e){$wpdb->query('ROLLBACK');throw $e;}
        });
    }
}
