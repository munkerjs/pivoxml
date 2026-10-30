<?php
/** Onaylı, sınırlı pazarlama şablonları. Serbest kod/HTML yürütülmez. */
if (!defined('ABSPATH')) { exit; }
class VST_Growth {
    const PREFIX='vst_growth_';
    public static function hooks(){
        add_action('rest_api_init',[__CLASS__,'routes']);
        add_shortcode('velocity_campaign',[__CLASS__,'shortcode']);
        add_action('wp_footer',[__CLASS__,'automatic']);
        add_action('wp_enqueue_scripts',[__CLASS__,'assets']);
    }
    public static function permission(){return current_user_can('manage_options');}
    public static function routes(){
        register_rest_route('velocity/v1','/growth/report',['methods'=>'GET','callback'=>[__CLASS__,'report'],'permission_callback'=>[__CLASS__,'permission']]);
        $path='/growth/campaigns/(?P<id>[a-fA-F0-9-]{36})';
        register_rest_route('velocity/v1',$path,[['methods'=>'GET','callback'=>[__CLASS__,'get'],'permission_callback'=>[__CLASS__,'permission']],['methods'=>'PUT','callback'=>[__CLASS__,'put'],'permission_callback'=>[__CLASS__,'permission']]]);
        register_rest_route('velocity/v1',$path.'/stop',['methods'=>'POST','callback'=>[__CLASS__,'stop'],'permission_callback'=>[__CLASS__,'permission']]);
        register_rest_route('velocity/v1',$path.'/display',['methods'=>'GET','callback'=>[__CLASS__,'display'],'permission_callback'=>'__return_true']);
        register_rest_route('velocity/v1',$path.'/event',['methods'=>'POST','callback'=>[__CLASS__,'event'],'permission_callback'=>'__return_true']);
    }
    public static function error($message,$status=400){return new WP_Error('vst_growth',$message,['status'=>$status]);}
    public static function key($id){return preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i',(string)$id)?self::PREFIX.strtolower($id):false;}
    public static function report($r){
        try{$result=[];foreach(['products','sources','coupons','funnel'] as $tab){$result[$tab]=VST_Performance_Report::get(['tab'=>$tab,'from'=>$r['from'],'to'=>$r['to'],'page'=>max(1,min(400,(int)$r['page'])),'include_admin'=>'0']);}
            return array_merge($result,['currency'=>get_woocommerce_currency(),'timezone'=>wp_timezone_string(),'observedAt'=>gmdate('c')]);
        }catch(Throwable $e){return self::error('Rapor hazırlanamadı. Tarih aralığını ve rapor kurulumunu kontrol edin.',409);}
    }
    private static function local_url($url){
        if(!is_string($url)||strlen($url)>2000)return false;
        if($url==='')return '';
        if($url[0]==='/' && substr($url,0,2)!=='//')$url=home_url($url);
        $parts=wp_parse_url($url);$home=wp_parse_url(home_url());
        if(!$parts || !in_array($parts['scheme']??'',['https','http'],true) || ($parts['host']??'')!==$home['host'] || ($parts['port']??null)!==($home['port']??null) || isset($parts['user']) || isset($parts['pass']) || strpos($url,'\\')!==false)return false;
        return esc_url_raw($url);
    }
    public static function coupon($code){
        if($code==='')return true;
        if(!class_exists('WC_Coupon'))return false;
        try{$c=new WC_Coupon($code);$expires=$c->get_date_expires();return $c->get_id()>0 && get_post_status($c->get_id())==='publish' && (!$expires || $expires->getTimestamp()>time()) && (!$c->get_usage_limit() || $c->get_usage_count()<$c->get_usage_limit());}catch(Throwable $e){return false;}
    }
    public static function normalize($s){
        if(!is_array($s))return self::error('Kampanya alanları gerekli.');
        $out=[];foreach(['title'=>120,'body'=>1500,'buttonText'=>60,'couponCode'=>100] as $key=>$max){$value=$s[$key]??'';if(!is_string($value)||(function_exists('mb_strlen')?mb_strlen($value,'UTF-8'):preg_match_all('/./us',$value))>$max)return self::error('Metin sınırı aşıldı.');$out[$key]=$key==='body'?sanitize_textarea_field($value):sanitize_text_field($value);}
        if($out['title']==='')return self::error('Başlık gerekli.');
        foreach(['kind'=>['banner','popup','products'],'audience'=>['all','cart'],'placement'=>['shortcode','site','product','cart']] as $key=>$allowed){if(!in_array($s[$key]??null,$allowed,true))return self::error('Geçersiz kampanya seçeneği.');$out[$key]=$s[$key];}
        $out['url']=self::local_url($s['url']??'');if($out['url']===false)return self::error('Bağlantı bu mağazaya ait olmalı.');
        $image=$s['imageUrl']??'';if(!is_string($image)||strlen($image)>2000 || ($image!=='' && (!filter_var($image,FILTER_VALIDATE_URL)||wp_parse_url($image,PHP_URL_SCHEME)!=='https')))return self::error('Görsel HTTPS adresi olmalı.');$out['imageUrl']=esc_url_raw($image);
        $ids=$s['productIds']??[];if(!is_array($ids)||count($ids)>8)return self::error('En fazla 8 ürün seçilebilir.');$out['productIds']=[];
        foreach($ids as $id){if(!is_int($id)||$id<1)return self::error('Geçersiz ürün.');$p=wc_get_product($id);if(!$p || $p->get_status()!=='publish' || !$p->is_visible() || !$p->is_in_stock())return self::error('Ürün yayında ve stokta olmalı.');$out['productIds'][]=$id;}$out['productIds']=array_values(array_unique($out['productIds']));
        if($out['kind']==='products'&&!$out['productIds'])return self::error('Ürün vitrini için ürün seçin.');
        $end=$s['endsAt']??'';if(!is_string($end)||!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/',$end)||!strtotime($end)||strtotime($end)<=time()||strtotime($end)>time()+90*86400)return self::error('Bitiş tarihi gelecek 90 gün içinde olmalı.');$out['endsAt']=gmdate('c',strtotime($end));
        if(!self::coupon($out['couponCode']))return self::error('Kupon bulunamadı, süresi doldu veya kullanım sınırına ulaştı.');
        // İndirim iddiaları serbest metinden yayınlanmaz; gerçek kupon ayrı, koşul notuyla gösterilir.
        if(preg_match('/(?:%\s*\d|\d\s*%|indirim|discount|bedava|ücretsiz)/iu',$out['title'].' '.$out['body'].' '.$out['buttonText']))return self::error('İndirim/ücretsiz iddiası yerine tarafsız metin kullanın; kupon ayrı gösterilir.');
        if(isset($s['enabled'])&&!is_bool($s['enabled']))return self::error('enabled boolean olmalı.');$out['enabled']=$s['enabled']??true;return $out;
    }
    public static function active($row){
        if(!is_array($row)||empty($row['spec']['enabled'])||strtotime($row['spec']['endsAt']??'')<=time()||!self::coupon($row['spec']['couponCode']??''))return false;
        // Seçili ürün stoktan düşerse banner/popup dahil tüm tanıtım gösterimini durdur.
        foreach($row['spec']['productIds']??[] as $id){$p=wc_get_product($id);if(!$p||$p->get_status()!=='publish'||!$p->is_visible()||!$p->is_in_stock())return false;}
        return true;
    }
    private static function response($id,$row){$stats=get_option(self::key($id).'_stats',['views'=>0,'clicks'=>0]);return ['id'=>strtolower($id),'spec'=>$row['spec'],'shortcode'=>'[velocity_campaign id="'.strtolower($id).'"]','stats'=>$stats,'active'=>self::active($row),'placementInstructions'=>'Shortcode yerleşimi: Elementor Kısa Kod bileşenine veya WordPress Kısa Kod bloğuna ekleyin. Site/ürün/sepet yerleşimleri otomatik gösterilir. Popup oturumda bir kez açılır.'];}
    public static function get($r){$key=self::key($r['id']);$row=$key?get_option($key):false;return $row?self::response($r['id'],$row):self::error('Kampanya bulunamadı.',404);}
    public static function put($r){$key=self::key($r['id']);if(!$key)return self::error('Geçersiz kampanya kimliği.');$spec=self::normalize($r->get_json_params());if(is_wp_error($spec))return $spec;$row=['spec'=>$spec];update_option($key,$row,false);return self::response($r['id'],$row);}
    public static function stop($r){$key=self::key($r['id']);if(!$key)return self::error('Geçersiz kampanya kimliği.');$row=get_option($key);if(!$row)return self::error('Kampanya bulunamadı.',404);$row['spec']['enabled']=false;update_option($key,$row,false);return self::response($r['id'],$row);}
    /** Ön yüz dosyaları YALNIZ bu sayfada gösterilecek kampanya varsa (otomatik yerleşim) — kısa kod kendi çağrısında
     *  yükler. Eskiden her sayfada yükleniyordu (PageSpeed — Pivomart ekibi raporu). */
    public static function assets(){if(is_admin())return;if(self::automatic_ids())self::enqueue();}
    public static function enqueue(){wp_enqueue_style('vst-growth',VST_URL.'assets/growth.css',[],VST_VERSION);wp_enqueue_script('vst-growth',VST_URL.'assets/growth.js',[],VST_VERSION,true);}
    public static function shortcode($atts){$id=$atts['id']??'';if(!self::key($id))return '';self::enqueue();return self::placeholder($id);}
    private static function placeholder($id){return '<div class="vst-growth-slot" data-endpoint="'.esc_url(rest_url('velocity/v1/growth/campaigns/'.strtolower($id).'/display')).'"></div>';}
    /** Bu sayfada otomatik gösterilecek etkin kampanyalar (istek başına tek sorgu; assets + footer paylaşır). */
    private static function automatic_ids(){
        static $ids=null;if($ids!==null)return $ids;$ids=[];
        global $wpdb;$rows=$wpdb->get_results($wpdb->prepare("SELECT option_name,option_value FROM {$wpdb->options} WHERE option_name LIKE %s AND CHAR_LENGTH(option_name)=47 ORDER BY option_id DESC LIMIT 500",$wpdb->esc_like(self::PREFIX).'%'));
        foreach($rows as $r){$id=substr($r->option_name,strlen(self::PREFIX));if(!self::key($id))continue;$row=maybe_unserialize($r->option_value);if(!self::active($row))continue;$p=$row['spec']['placement'];if($p==='site'||($p==='product'&&function_exists('is_product')&&is_product())||($p==='cart'&&function_exists('is_cart')&&is_cart()))$ids[]=$id;}
        return $ids;
    }
    public static function automatic(){
        foreach(self::automatic_ids() as $id)echo self::placeholder($id);
    }
    public static function display($r){
        $key=self::key($r['id']);$row=$key?get_option($key):false;$response=['active'=>false];
        if(self::active($row)){$s=$row['spec'];$products=[];foreach($s['productIds'] as $id){$p=wc_get_product($id);if($p&&$p->get_status()==='publish'&&$p->is_visible()&&$p->is_in_stock())$products[]=['name'=>$p->get_name(),'url'=>get_permalink($id),'image'=>wp_get_attachment_image_url($p->get_image_id(),'medium'),'price'=>wp_strip_all_tags($p->get_price_html())];}
            $response=['active'=>true,'id'=>strtolower($r['id']),'spec'=>$s,'products'=>$products,'cartUrl'=>rest_url('wc/store/v1/cart'),'trackingAllowed'=>self::tracking_allowed(false),'consentRequired'=>VST_Live_Shopping::settings()['consent_required'],'token'=>wp_hash($r['id'].'|'.gmdate('Y-m-d')),'eventUrl'=>rest_url('velocity/v1/growth/campaigns/'.$r['id'].'/event')];}
        $res=new WP_REST_Response($response);$res->header('Cache-Control','no-store, private');return $res;
    }
    public static function tracking_allowed($require_consent=true,$consent=false){
        $settings=VST_Live_Shopping::settings();
        if(!$settings['enabled']||VST_Live_Shopping::consent_denied())return false;
        if(!$require_consent||!$settings['consent_required'])return true;
        return $consent===true || ($_COOKIE['vst_live_permission']??'')==='yes' || ($_COOKIE['cmplz_statistics']??'')==='allow' || (bool)preg_match('/(?:^|,)analytics:yes(?:,|$)/',rawurldecode((string)($_COOKIE['cookieyes-consent']??'')));
    }
    public static function event($r){
        if(current_user_can('manage_options'))return ['ok'=>true];$id=strtolower($r['id']);$key=self::key($id);$row=$key?get_option($key):false;if(!self::active($row))return self::error('Kampanya kapalı.',410);
        $data=$r->get_json_params();if(!self::tracking_allowed(true,$data['consent']??false))return self::error('Alışveriş analizi kapalı veya izin verilmedi.',403);$kind=$data['kind']??'';$session=$data['session']??'';if(!in_array($kind,['views','clicks'],true)||!is_string($session)||!preg_match('/^[a-f0-9]{32}$/',$session)||!hash_equals(wp_hash($id.'|'.gmdate('Y-m-d')),(string)($data['token']??'')))return self::error('Geçersiz olay.');
        $rate='vst_g_rate_'.hash_hmac('sha256',($_SERVER['REMOTE_ADDR']??'unknown').'|'.gmdate('YmdHi'),wp_salt());$count=(int)get_transient($rate);if($count>=60)return self::error('Olay sınırı.',429);set_transient($rate,$count+1,120);
        // Aynı kampanyanın olaylarını atomik seçenek kilidiyle sırala.
        $lock=$key.'_lock';$lockedAt=(int)get_option($lock,0);
        if($lockedAt && $lockedAt<time()-30){global $wpdb;$wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_name=%s AND option_value=%s",$lock,(string)$lockedAt));wp_cache_delete($lock,'options');}
        if(!add_option($lock,time(),'',false))return self::error('Tekrar deneyin.',429);
        try{
            $dedupe='vst_g_seen_'.hash_hmac('sha256',$id.$kind.$session.gmdate('Ymd'),wp_salt());
            if(get_transient($dedupe))return ['ok'=>true];
            $statskey=$key.'_stats';wp_cache_delete($statskey,'options');$stats=get_option($statskey,['views'=>0,'clicks'=>0]);$stats[$kind]++;
            update_option($statskey,$stats,false);set_transient($dedupe,1,86400);
        }finally{delete_option($lock);}return ['ok'=>true];
    }
}
