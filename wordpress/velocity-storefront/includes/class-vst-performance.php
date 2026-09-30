<?php
/** Kimliksiz günlük performans özetleri; hiçbir hata alışverişi durdurmaz. */
if (!defined('ABSPATH')) { exit; }
class VST_Performance {
    const METRICS=['views','visitors','adds','added_qty','removes','removed_qty','carts','sent','viewed','applied','orders','units','revenue','discount','out_views','abandoned_carts','cart_visitors'];
    public static function table($suffix='daily') { global $wpdb; return $wpdb->prefix.'vst_performance_'.$suffix; }
    public static function install() {
        if (get_option('vst_performance_schema')==='4') { return; }
        global $wpdb; require_once ABSPATH.'wp-admin/includes/upgrade.php'; $t=self::table();$o=self::table('orders');$collate=$wpdb->get_charset_collate();
        $metrics='';foreach(self::METRICS as $m) { $metrics.="$m decimal(22,6) NOT NULL DEFAULT 0,\n"; }
        dbDelta("CREATE TABLE $t (
            day date NOT NULL,
            kind varchar(12) NOT NULL,
            dimension varchar(200) NOT NULL,
            is_admin tinyint NOT NULL DEFAULT 0,
            currency varchar(8) NOT NULL,
            $metrics            PRIMARY KEY  (day,kind,dimension,is_admin,currency),
            KEY kind_day (kind,day)
        ) $collate;");
        dbDelta("CREATE TABLE $o (
            order_id bigint(20) unsigned NOT NULL,
            context_json longtext NOT NULL,
            contribution_json longtext NOT NULL,
            PRIMARY KEY  (order_id)
        ) $collate;");
        $funnel_ready=VST_Performance_Funnel::install();
        $sessions=VST_Live_Shopping_Store::table('sessions');
        if (!$wpdb->get_var("SHOW COLUMNS FROM $sessions LIKE 'analytics_json'")) { $wpdb->query("ALTER TABLE $sessions ADD analytics_json longtext NULL"); }
        if ($funnel_ready && $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s',$wpdb->esc_like($t)))===$t && $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s',$wpdb->esc_like($o)))===$o && $wpdb->get_var("SHOW COLUMNS FROM $sessions LIKE 'analytics_json'") && $wpdb->get_var("SHOW COLUMNS FROM $t LIKE 'abandoned_carts'") && $wpdb->get_var("SHOW COLUMNS FROM $t LIKE 'cart_visitors'")) {
            update_option('vst_performance_schema','4',false); add_option('vst_performance_started',time(),'','no'); add_option('vst_funnel_started',time(),'','no');
        }
    }
    public static function hooks() {
        add_filter('cron_schedules',function($s){$s['vst_five_minutes']=['interval'=>300,'display'=>'Velocity 5 dakika'];return $s;});
        add_action('vst_performance_abandoned',[self::class,'scan_abandoned']);
        add_action('init',function(){if(!wp_next_scheduled('vst_performance_abandoned'))wp_schedule_event(time()+300,'vst_five_minutes','vst_performance_abandoned');});
        add_action('woocommerce_order_status_changed',[self::class,'order_changed'],30,1);
        add_action('woocommerce_order_refunded',[self::class,'order_changed'],30,1);
        add_action('woocommerce_refund_deleted',[self::class,'refund_deleted'],30,2);
        add_action('woocommerce_saved_order_items',[self::class,'order_changed'],30,1);
        add_action('woocommerce_before_delete_order',[self::class,'order_deleted'],10,1);
        add_action('before_delete_post',[self::class,'legacy_order_deleted'],10,1);
    }
    public static function safe($method,...$args) {
        try { if (get_option('vst_performance_schema')==='4') { return call_user_func_array([self::class,$method],$args); } }
        catch(Throwable $e) { error_log('Velocity performans kaydı tamamlanamadı: '.get_class($e)); }
        return null;
    }
    private static function atomic($fn) {
        global $wpdb;$wpdb->query('START TRANSACTION');
        try { $r=$fn();if($wpdb->query('COMMIT')===false)throw new RuntimeException('Özet tamamlanamadı.');return $r; }
        catch(Throwable $e){$wpdb->query('ROLLBACK');throw $e;}
    }
    public static function day($time=null) {return wp_date('Y-m-d',$time ?? time(),wp_timezone());}
    public static function admin($row) { $uid=(int)($row['user_id'] ?? 0);return $uid && (user_can($uid,'manage_options') || user_can($uid,'manage_woocommerce'))?1:0; }
    public static function source($referrer,$hint='',$paid=false) {
        $allowed=['google_paid','bing_paid','search_paid','social_paid','social','email','referral'];
        if(in_array($hint,$allowed,true))return $hint;
        $host=strtolower((string)wp_parse_url($referrer,PHP_URL_HOST));
        if(!$host || $host===strtolower((string)wp_parse_url(home_url(),PHP_URL_HOST)))return 'direct';
        if(preg_match('/(^|\.)google\.(com|com\.tr|co\.uk|de|fr)$/D',$host))return $paid?'google_paid':'google_organic';
        if(preg_match('/(^|\.)(bing\.com|yandex\.(com|ru|com\.tr)|duckduckgo\.com)$/D',$host))return $paid?'search_paid':'search_organic';
        if(preg_match('/(^|\.)(instagram\.com|facebook\.com|t\.co|x\.com|tiktok\.com|linkedin\.com|pinterest\.com)$/D',$host))return 'social';
        return 'referral';
    }
    public static function cart_delta($before,$after) {
        $old=[];$new=[];foreach(($before['items']??[]) as $i){$p=(int)($i['product_id']??0);if($p)$old[$p]=($old[$p]??0)+(float)$i['quantity'];}
        foreach(($after['items']??[]) as $i){$p=(int)($i['product_id']??0);if($p)$new[$p]=($new[$p]??0)+(float)$i['quantity'];}
        $out=[];foreach(array_unique(array_merge(array_keys($old),array_keys($new))) as $p){$d=($new[$p]??0)-($old[$p]??0);if($d>0)$out[$p]=['adds'=>1,'added_qty'=>$d];elseif($d<0)$out[$p]=['removes'=>1,'removed_qty'=>-$d];}return $out;
    }
    public static function add($day,$kind,$key,$admin,$currency,$values) {
        global $wpdb;$cols=[];$args=[$day,$kind,(string)$key,(int)$admin,$currency];$updates=[];
        foreach(self::METRICS as $m){if(isset($values[$m]) && (float)$values[$m]!=0){$cols[]=$m;$args[]=(float)$values[$m];$updates[]="$m=$m+VALUES($m)";}}
        if(!$cols)return;
        $query='INSERT INTO '.self::table().' (day,kind,dimension,is_admin,currency,'.implode(',',$cols).') VALUES (%s,%s,%s,%d,%s,'.implode(',',array_fill(0,count($cols),'%f')).') ON DUPLICATE KEY UPDATE '.implode(',',$updates);
        if($wpdb->query($wpdb->prepare($query,$args))===false)throw new RuntimeException('Günlük özet kaydedilemedi.');
    }
    public static function observe($id,$before,$after,$path='',$token='',$referrer='',$hint='',$heartbeat=false) {
        self::atomic(function()use($id,$before,$after,$path,$token,$referrer,$hint,$heartbeat){
            $row=VST_Live_Shopping_Store::get($id);if(!$row || !empty($row['order_id']))return;
            $state=json_decode($row['analytics_json']??'',true)?:[];$day=self::day();
            $source=$state['source']??self::source($referrer,$hint);
            if(!empty($state['abandonment'])){self::abandoned_delta($state['abandonment'],-1);unset($state['abandonment']);}
            $admin=self::admin($row);$currency=$after['currency']??get_woocommerce_currency();
            if(($state['day']??'')!==$day || ($state['admin']??-1)!==$admin || ($state['currency']??'')!==$currency){$state=['day'=>$day,'source'=>$source,'products'=>[],'admin'=>$admin,'currency'=>$currency];}
            $sourceDelta=[];$funnelView=false;
            if($heartbeat && preg_match('/^[a-zA-Z0-9-]{8,80}$/D',$token)){
                if(empty($state['tokens'][$token])){$sourceDelta['views']=1;$state['tokens'][$token]=1;
                    $pid=$path?url_to_postid(home_url($path)):0;$p=$pid?wc_get_product($pid):null;
                    if($p && in_array(get_post_status($pid),['publish','private'],true)){
                        $funnelView=true;
                        $pid=$p->get_parent_id()?:$p->get_id();$v=['views'=>1];
                        if(empty($state['products'][$pid]['viewed'])){$v['visitors']=1;$state['products'][$pid]['viewed']=1;}
                        if(!empty($state['products'][$pid]['cart']) && empty($state['products'][$pid]['converted_view'])){$v['cart_visitors']=1;$state['products'][$pid]['converted_view']=1;}
                        if(!$p->is_in_stock())$v['out_views']=1;
                        self::add($day,'product',$pid,$admin,$currency,$v);
                    }
                }
                if(empty($state['visited'])){$sourceDelta['visitors']=1;$state['visited']=1;}
            }
            foreach(self::cart_delta($before,$after) as $pid=>$delta){
                if(!empty($delta['adds']) && empty($state['products'][$pid]['cart'])){$delta['carts']=1;$state['products'][$pid]['cart']=1;}
                self::add($day,'product',$pid,$admin,$currency,$delta);
                foreach($delta as $k=>$v){if($k!=='carts')$sourceDelta[$k]=($sourceDelta[$k]??0)+$v;}
            }
            foreach(($after['items']??[]) as $item){$pid=(int)($item['product_id']??0);if($pid && empty($state['products'][$pid]['cart'])){self::add($day,'product',$pid,$admin,$currency,['carts'=>1]);$state['products'][$pid]['cart']=1;}}
            foreach(($after['items']??[]) as $item){$pid=(int)($item['product_id']??0);if($pid && !empty($state['products'][$pid]['viewed']) && empty($state['products'][$pid]['converted_view'])){self::add($day,'product',$pid,$admin,$currency,['cart_visitors'=>1]);$state['products'][$pid]['converted_view']=1;}}
            if(!empty($after['items']) && empty($state['cart'])){$sourceDelta['carts']=1;$state['cart']=1;}
            if(!empty($state['visited']) && !empty($state['cart']) && empty($state['converted_view'])){$sourceDelta['cart_visitors']=1;$state['converted_view']=1;}
            self::add($day,'source',$source,$admin,$currency,$sourceDelta);
            VST_Performance_Funnel::observe($state,$funnelView,!empty($sourceDelta['adds']),$heartbeat && VST_Performance_Funnel::is_checkout_path($path));
            // Bound per-session state for crawler/very large catalogs; daily totals remain aggregate.
            if(count($state['tokens']??[])>2000)$state['tokens']=array_slice($state['tokens'],-2000,null,true);
            if(count($state['products'])>2000)$state['products']=array_slice($state['products'],-2000,null,true);
            VST_Live_Shopping_Store::save($id,['analytics_json'=>wp_json_encode($state)],true);
        });
    }
    public static function offer_metric($id,$coupon,$metric) {
        if(!in_array($metric,['sent','viewed','applied'],true))return;
        $row=VST_Live_Shopping_Store::get($id);if(!$row)return;
        self::add(self::day(),'coupon',wc_format_coupon_code($coupon),self::admin($row),$row['currency']?:get_woocommerce_currency(),[$metric=>1]);
    }
    public static function opportunity($r) {
        if(($r['carts']??0)>=5 && ($r['abandoned_carts']??0)/$r['carts']>=0.5)return ['opportunity'=>'Sepet sık terk ediliyor','reason'=>'En az 5 günlük tekil sepet ve en az %50 terk oranı; 30 dakika hareketsiz sepetler.'];
        if(($r['out_views']??0)>=5)return ['opportunity'=>'Stoksuz ürüne ilgi','reason'=>$r['out_views'].' stoksuz görüntüleme; stok durumunu inceleyin.'];
        if(($r['views']??0)>=20 && ($r['visitors']??0)>0 && ($r['cart_visitors']??$r['carts']??0)/$r['visitors']<=0.05)return ['opportunity'=>'İlgi var, sepet az','reason'=>'En az 20 görüntüleme ve en fazla %5 günlük tekil oturum → sepet oranı.'];
        if(($r['carts']??0)>=5 && ($r['orders']??0)/$r['carts']<=0.2)return ['opportunity'=>'Sepet var, sipariş az','reason'=>'En az 5 günlük tekil sepet ve en fazla %20 sipariş/sepet oranı. Bu, kesin terk edilme ölçümü değildir.'];
        return null;
    }
    private static function abandoned_delta($context,$sign) {
        self::add($context['day'],'source',$context['source'],$context['admin'],$context['currency'],['abandoned_carts'=>$sign]);
        foreach($context['products'] as $pid)self::add($context['day'],'product',$pid,$context['admin'],$context['currency'],['abandoned_carts'=>$sign]);
    }
    public static function resume($id) {
        $row=VST_Live_Shopping_Store::get($id);if(!$row)return;
        $state=json_decode($row['analytics_json']??'',true)?:[];
        if(!empty($state['abandonment']))self::atomic(function()use($id,$state){self::abandoned_delta($state['abandonment'],-1);unset($state['abandonment']);VST_Live_Shopping_Store::save($id,['analytics_json'=>wp_json_encode($state)],true);});
    }
    public static function scan_abandoned() {self::safe('mark_abandoned');}
    public static function mark_abandoned() {
        if(!VST_Live_Shopping::settings()['enabled'])return;
        global $wpdb;
        $ids=$wpdb->get_col($wpdb->prepare('SELECT id FROM '.VST_Live_Shopping_Store::table('sessions')." WHERE order_id=0 AND cart_count>0 AND last_seen<%d AND analytics_json IS NOT NULL AND analytics_json NOT LIKE %s ORDER BY last_seen DESC LIMIT 200",time()-1800,'%"abandonment"%'));
        foreach($ids as $id)VST_Live_Shopping_Store::locked($id,function()use($id){self::atomic(function()use($id){
            $row=VST_Live_Shopping_Store::get($id);if(!$row || $row['order_id'] || !$row['cart_count'] || $row['last_seen']>=time()-1800)return;
            $state=json_decode($row['analytics_json']??'',true)?:[];if(!$state || !empty($state['abandonment']))return;
            $cart=json_decode($row['cart_json'],true)?:[];$ids=[];
            foreach(($cart['items']??[]) as $item){$pid=(int)($item['product_id']??0);if($pid && !empty($state['products'][$pid]['cart']))$ids[]=$pid;}
            $context=['day'=>$state['day'],'source'=>$state['source'],'admin'=>self::admin($row),'currency'=>$row['currency'],'products'=>array_values(array_unique($ids))];
            self::abandoned_delta($context,1);$state['abandonment']=$context;
            VST_Live_Shopping_Store::save($id,['analytics_json'=>wp_json_encode($state)],true);
        });});
    }
    // Sipariş katkıları ayrı dosyada, aynı güvenli hook sınırı altında yönetilir.
    public static function bind_order($order,$id){VST_Performance_Orders::bind($order,$id);}
    public static function order_changed($id){self::safe('reconcile_order',$id);}
    public static function reconcile_order($id){VST_Performance_Orders::reconcile((int)$id);}
    public static function refund_deleted($refund_id,$order_id){self::order_changed($order_id);}
    public static function legacy_order_deleted($id){if(get_post_type($id)==='shop_order')self::order_deleted($id);}
    public static function order_deleted($id){self::safe('remove_order',$id);}
    public static function remove_order($id){VST_Performance_Orders::reconcile((int)$id,true);}
}
