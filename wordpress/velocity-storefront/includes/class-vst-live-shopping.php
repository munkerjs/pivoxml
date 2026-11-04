<?php
/** Oturum bazlı canlı sepet takibi ve yönetici teklifleri. */
if (!defined('ABSPATH')) { exit; }
require_once __DIR__.'/class-vst-live-shopping-design.php';
require_once __DIR__.'/class-vst-live-shopping-coupons.php';
require_once __DIR__.'/class-vst-performance.php';
require_once __DIR__.'/class-vst-performance-funnel.php';
require_once __DIR__.'/class-vst-performance-orders.php';
require_once __DIR__.'/class-vst-performance-report.php';
class VST_Live_Shopping {
    const COOKIE = 'vst_live_session';
    public static function hooks() {
        require_once __DIR__.'/class-vst-live-shopping-store.php';
        require_once __DIR__.'/class-vst-live-shopping-admin.php';
        VST_Live_Shopping_Admin::hooks();
        VST_Performance::hooks();
        add_action('init',[self::class,'init']);
        add_action('wp_enqueue_scripts',[self::class,'assets']);
        add_action('wp_ajax_vst_live_admin',[self::class,'admin_ajax']);
        add_action('wp_ajax_vst_live_visit',[self::class,'visitor_ajax']);
        add_action('wp_ajax_nopriv_vst_live_visit',[self::class,'visitor_ajax']);
        add_action('vst_live_cleanup',[VST_Live_Shopping_Store::class,'cleanup']);
        add_action('woocommerce_after_calculate_totals',[self::class,'sync_cart'],100,1);
        add_action('woocommerce_checkout_order_processed',[self::class,'classic_order'],20,3);
        add_action('woocommerce_store_api_checkout_order_processed',[self::class,'order'],20,1);
        add_action('wp_logout',[self::class,'clear_cookie']);
        add_filter('wp_privacy_personal_data_erasers',[self::class,'privacy_erasers']);
        add_filter('wp_privacy_personal_data_exporters',[self::class,'privacy_exporters']);
        add_filter('pm_push_session',[self::class,'push_session']); // Pivomart bildirim aboneliği ↔ onaylı alışveriş oturumu (VST_Push)
    }
    /**
     * Pivomart Web Push aboneliğinin bağlanacağı oturum: '' = takip kapalı / onay geri alındı (bağ kopar),
     * 64 hex = onaylı oturum, null = henüz oturum yok (temanın eski bağı kalır). Yalnız onaylı ziyaretçide kimlik vardır
     * (çerez yalnız onaylı heartbeat'te oluşur).
     */
    public static function push_session($current=null) {
        if (!self::settings()['enabled'] || self::consent_denied()) { return ''; }
        $id=self::identity();
        return $id ?: null;
    }
    public static function settings() {
        $s=get_option('vst_live_settings',[]);
        return ['enabled'=>!empty($s['enabled']),'consent_required'=>!isset($s['consent_required']) || !empty($s['consent_required']),'retention_days'=>max(1,min(30,(int)($s['retention_days'] ?? 7))),'design'=>VST_Live_Shopping_Design::sanitize($s['design'] ?? [])];
    }
    public static function init() {
        // Upgrade runs in admin, including first AJAX after an update, never cached page requests.
        if (is_admin()) { VST_Live_Shopping_Store::install(); VST_Performance::install(); }
        if (!wp_next_scheduled('vst_live_cleanup')) { wp_schedule_event(time()+HOUR_IN_SECONDS,'daily','vst_live_cleanup'); }
    }
    public static function assets() {
        // Canlı Alışveriş kapalıysa ön yüze hiçbir dosya yükleme (PageSpeed — Pivomart ekibi raporu).
        if (!function_exists('WC') || is_admin() || !self::settings()['enabled']) { return; }
        wp_enqueue_style('vst-live-design',VST_URL.'assets/live-shopping-design.css',[],VST_VERSION);
        wp_enqueue_script('vst-live-design',VST_URL.'assets/live-shopping-design.js',[],VST_VERSION,true);
        wp_enqueue_style('vst-live',VST_URL.'assets/live-shopping.css',['vst-live-design'],VST_VERSION);
        wp_enqueue_script('vst-live',VST_URL.'assets/live-shopping.js',['vst-live-design'],VST_VERSION,true);
        wp_localize_script('vst-live','VSTLive',['url'=>admin_url('admin-ajax.php'),'consentRequired'=>self::settings()['consent_required'],'interval'=>20000,'settingsCheck'=>true]);
    }
    public static function text($value, $length) {
        $value=is_scalar($value)?(string)$value:'';
        if (function_exists('wp_check_invalid_utf8')) { $value=wp_check_invalid_utf8($value); }
        // sanitize_text_field removes %10 / %25 as encoded octets, corrupting discount titles.
        $value=trim(preg_replace('/[\x00-\x1F\x7F]+/u',' ',wp_strip_all_tags($value)) ?? '');
        return function_exists('mb_substr')?mb_substr($value,0,$length):substr($value,0,$length);
    }
    public static function same_origin($source,$target) {
        $a=wp_parse_url($source); $b=wp_parse_url($target);
        if (!$a || !$b || empty($a['host']) || empty($b['host']) || empty($a['scheme']) || empty($b['scheme'])) { return false; }
        return strtolower($a['host'])===strtolower($b['host']) && strtolower($a['scheme'])===strtolower($b['scheme']) && ($a['port'] ?? (strtolower($a['scheme'])==='https'?443:80))===($b['port'] ?? (strtolower($b['scheme'])==='https'?443:80));
    }
    /** URL query/fragment, ödeme anahtarları ve hesap alt yollarını kayıt dışı bırak. */
    public static function safe_path($url) {
        if (!is_string($url) || strlen($url)>4000) { return ''; }
        if (strpos($url,'://')!==false && !self::same_origin($url,home_url())) { return ''; }
        $path=wp_parse_url($url,PHP_URL_PATH);
        if (!$path || substr($path,0,1)!=='/' || substr($path,0,2)==='//') { return ''; }
        $path=preg_replace('#/(order-received|order-pay)/.*$#','/',$path);
        // my-account/custom account URL can contain endpoints with personal references.
        if (function_exists('wc_get_page_permalink')) {
            $account=wp_parse_url(wc_get_page_permalink('myaccount'),PHP_URL_PATH);
            if ($account && $account!=='/' && strpos($path,rtrim($account,'/').'/')===0) { $path=rtrim($account,'/').'/'; }
        }
        return self::text($path,500);
    }
    public static function offer_available($offer,$id,$now=null) { return $offer && hash_equals((string)$offer['session_id'],(string)$id) && in_array($offer['status'],['queued','viewed'],true) && (int)$offer['expires_at']>($now ?? time()); }
    public static function cart_changes($before,$after) {
        $changes=[]; $old=[]; $new=[];
        foreach (($before['items'] ?? []) as $item) { $old[$item['key']]=$item; }
        foreach (($after['items'] ?? []) as $item) { $new[$item['key']]=$item; }
        foreach ($new as $key=>$item) {
            if (!isset($old[$key])) { $changes[]=['type'=>'cart_add','message'=>$item['name'].' · '.$item['quantity'].' adet eklendi']; }
            elseif ((float)$old[$key]['quantity']!==(float)$item['quantity']) { $changes[]=['type'=>'cart_quantity','message'=>$item['name'].' · '.$old[$key]['quantity'].' → '.$item['quantity'].' adet']; }
        }
        foreach ($old as $key=>$item) { if (!isset($new[$key])) { $changes[]=['type'=>'cart_remove','message'=>$item['name'].' sepetten çıkarıldı']; } }
        if (($before['coupons'] ?? [])!==($after['coupons'] ?? [])) { $changes[]=['type'=>'cart_coupon','message'=>'Sepet kuponları: '.implode(', ',$after['coupons'] ?? [])]; }
        return $changes;
    }
    /** Respect consent changes before JavaScript runs (e.g. Woo cart hooks on a new page). */
    public static function consent_denied() {
        if (($_COOKIE['vst_live_permission'] ?? '')==='no' || ($_COOKIE['cmplz_statistics'] ?? '')==='deny') { return true; }
        $cy=$_COOKIE['cookieyes-consent'] ?? '';
        return is_string($cy) && (bool)preg_match('/(?:^|,)analytics:no(?:,|$)/',rawurldecode($cy));
    }
    private static function cookie($token) {
        setcookie(self::COOKIE,$token,['expires'=>time()+DAY_IN_SECONDS,'path'=>'/','secure'=>is_ssl(),'httponly'=>true,'samesite'=>'Lax']);
        $_COOKIE[self::COOKIE]=$token;
        setcookie('vst_live_permission','yes',['expires'=>time()+DAY_IN_SECONDS,'path'=>'/','secure'=>is_ssl(),'httponly'=>false,'samesite'=>'Lax']);
        $_COOKIE['vst_live_permission']='yes';
    }
    public static function clear_cookie() {
        if (!headers_sent()) { setcookie(self::COOKIE,'',['expires'=>time()-HOUR_IN_SECONDS,'path'=>'/','secure'=>is_ssl(),'httponly'=>true,'samesite'=>'Lax']); }
        if (!headers_sent()) { setcookie('vst_live_permission','',['expires'=>time()-HOUR_IN_SECONDS,'path'=>'/','secure'=>is_ssl(),'samesite'=>'Lax']); }
        unset($_COOKIE[self::COOKIE],$_COOKIE['vst_live_permission']);
    }
    private static function identity($create=false) {
        $token=$_COOKIE[self::COOKIE] ?? '';
        if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/D',$token)) {
            if (!$create) { return ''; }
            $token=bin2hex(random_bytes(32)); self::cookie($token);
        }
        return hash_hmac('sha256',$token,wp_salt('auth'));
    }
    private static function posted($key,$default='') { return isset($_POST[$key]) && is_scalar($_POST[$key]) ? wp_unslash((string)$_POST[$key]) : $default; }
    private static function error($message,$status=400) { wp_send_json_error(['message'=>$message],$status); }
    public static function visitor_ajax() {
        nocache_headers();
        if (($_SERVER['REQUEST_METHOD'] ?? '')!=='POST' || ($_SERVER['HTTP_X_VST_ACTIVITY'] ?? '')!=='1') { self::error('Geçersiz istek.',403); }
        $origin=$_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? '');
        if (!self::same_origin($origin,home_url())) { self::error('Geçersiz kaynak.',403); }
        $op=self::posted('op');
        // Configuration creates no visitor identity; bypass full-page cached consent settings.
        if ($op==='config') { $s=self::settings(); wp_send_json_success(['enabled'=>$s['enabled'],'consent_required'=>$s['consent_required']]); }
        // Revocation remains usable even after the admin disables tracking.
        if ($op==='forget') {
            $id=self::identity();
            try { if ($id) { VST_Live_Shopping_Store::locked($id,function() use($id){ VST_Live_Shopping_Store::forget($id); }); } } catch (Throwable $e) { self::error('İzin kaldırıldı; geçmiş silinemedi, tekrar deneyin.',503); }
            self::clear_cookie(); wp_send_json_success(['forgotten'=>true]);
        }
        if (!self::settings()['enabled'] || self::consent_denied() || (self::settings()['consent_required'] && self::posted('consent')!=='1') || !function_exists('WC')) { self::error('Canlı takip kapalı veya izin verilmedi.',403); }
        if (!in_array($op,['heartbeat','viewed','dismiss','apply'],true)) { self::error('Geçersiz işlem.'); }
        try {
            $id=self::identity($op==='heartbeat');
            if (!$id) { throw new RuntimeException('Oturum bulunamadı.'); }
            $result=VST_Live_Shopping_Store::locked($id,function() use($op,$id){
                $row=VST_Live_Shopping_Store::get($id);
                // A logged out/shared browser must never see a previous user's targeted offer.
                if ($row && (int)$row['user_id']!==get_current_user_id() && (int)$row['user_id']!==0) { self::clear_cookie(); throw new RuntimeException('Oturum değişti; sayfayı yenileyin.'); }
                if ($op==='heartbeat') { return self::heartbeat($id,$row); }
                if (!$row || (int)$row['order_id']>0) { throw new RuntimeException('Bu alışveriş oturumu sona erdi.'); }
                return self::offer_action($id,$op);
            });
            wp_send_json_success($result);
        } catch (Throwable $e) { self::error($e instanceof RuntimeException ? $e->getMessage() : 'İşlem tamamlanamadı; lütfen tekrar deneyin.'); }
    }
    private static function cart() {
        if (null===WC()->cart && function_exists('wc_load_cart')) { wc_load_cart(); }
        return WC()->cart;
    }
    private static function snapshot($cart=null) {
        $cart=$cart ?: self::cart(); $items=[];
        if (!$cart) { throw new RuntimeException('WooCommerce sepeti okunamadı.'); }
        foreach ($cart->get_cart() as $key=>$line) {
            $product=$line['data'] ?? null; if (!$product) { continue; }
            $items[]=['key'=>$key,'product_id'=>$product->get_parent_id() ?: $product->get_id(),'name'=>self::text($product->get_name(),200),'sku'=>self::text($product->get_sku(),100),'quantity'=>(float)$line['quantity'],'total'=>(float)($line['line_total'] ?? 0)+(float)($line['line_tax'] ?? 0),'url'=>get_permalink($product->get_parent_id() ?: $product->get_id())];
        }
        return ['items'=>$items,'coupons'=>array_values($cart->get_applied_coupons()),'total'=>(float)$cart->get_total('edit'),'currency'=>get_woocommerce_currency()];
    }
    /** Woo mutations are captured on the server, including changes between browser heartbeats. */
    public static function sync_cart($cart) {
        if (!self::settings()['enabled'] || self::consent_denied()) { return; }
        $id=self::identity(); if (!$id) { return; }
        try {
            VST_Live_Shopping_Store::locked($id,function() use($id,$cart){
                $row=VST_Live_Shopping_Store::get($id);
                if (!$row || !empty($row['order_id']) || ((int)$row['user_id'] && (int)$row['user_id']!==get_current_user_id())) { return; }
                $snapshot=self::snapshot($cart); $json=wp_json_encode($snapshot);
                if ($json===$row['cart_json']) { return; }
                VST_Performance::safe('observe',$id,json_decode($row['cart_json'],true)?:[],$snapshot);
                VST_Live_Shopping_Store::save($id,['cart_json'=>$json,'cart_count'=>array_sum(array_column($snapshot['items'],'quantity')),'cart_total'=>$snapshot['total'],'currency'=>$snapshot['currency']],true);
                foreach (self::cart_changes(json_decode($row['cart_json'],true) ?: [],$snapshot) as $event) { VST_Live_Shopping_Store::event($id,$event['type'],$event['message']); }
            });
        } catch (Throwable $e) { /* Analytics must not interrupt a cart change. */ }
    }
    private static function page_label($path,$row) {
        if ($row && $path===$row['page_path']) { return $row['page_title']; }
        if (!$path) { return ''; }
        if ($path==='/') { return 'Ana sayfa'; }
        $post_id=url_to_postid(home_url($path));
        return $post_id ? self::text(get_the_title($post_id),200) : '';
    }
    private static function heartbeat($id,$row) {
        $now=time();
        if ($row && $now-(int)$row['last_seen']<3) { return self::visit_result($id); }
        $snapshot=self::snapshot();
        // Preserve the converted cart; a new purchase receives a fresh visit record.
        if ($row && (int)$row['order_id']>0) {
            if (empty($snapshot['items'])) { return ['offer'=>null,'checkout_url'=>wc_get_checkout_url()]; }
            self::clear_cookie(); $id=self::identity(true); $row=null;
        }
        $path=self::safe_path(self::posted('page'));
        $data=['user_id'=>get_current_user_id(),'last_seen'=>$now,'page_path'=>$path,'page_title'=>self::page_label($path,$row),'device'=>in_array(self::posted('device'),['mobile','tablet','desktop'],true)?self::posted('device'):'desktop','cart_json'=>wp_json_encode($snapshot),'cart_count'=>array_sum(array_column($snapshot['items'],'quantity')),'cart_total'=>$snapshot['total'],'currency'=>$snapshot['currency']];
        if (!$row) { $data['started_at']=$now; $data['referrer_host']=self::text(wp_parse_url(self::posted('referrer'),PHP_URL_HOST) ?: '',200); }
        VST_Live_Shopping_Store::save($id,$data,(bool)$row);
        if (!$row || $path!==$row['page_path']) { VST_Live_Shopping_Store::event($id,'page',$path ?: 'Sayfa ziyareti'); }
        $old=$row?json_decode($row['cart_json'],true):[];
        foreach (self::cart_changes($old ?: [],$snapshot) as $event) { VST_Live_Shopping_Store::event($id,$event['type'],$event['message']); }
        VST_Performance::safe('observe',$id,$old?:[],$snapshot,$path,self::posted('view_token'),self::posted('referrer'),self::posted('source_hint'),true);
        return self::visit_result($id);
    }
    private static function visit_result($id) {
        $offer=VST_Live_Shopping_Store::pending($id);
        $payload=null;
        if ($offer) {
            $coupon=new WC_Coupon($offer['coupon_code']);
            // A deleted/expired coupon is not advertised to the visitor.
            if ($coupon->get_id() && $coupon->get_status()==='publish' && (!$coupon->get_date_expires() || $coupon->get_date_expires()->getTimestamp()>time())) {
                $payload=array_intersect_key($offer,array_flip(['id','title','message','coupon_code','expires_at']));
                $payload['design']=VST_Live_Shopping_Design::sanitize(json_decode($offer['design_json'] ?? '',true));
                $payload['discount_label']=VST_Live_Shopping_Design::discount_label($coupon);
            }
        }
        return ['offer'=>$payload,'checkout_url'=>wc_get_checkout_url()];
    }
    private static function offer_action($id,$op) {
        global $wpdb; $offer=VST_Live_Shopping_Store::offer(self::posted('offer_id'));
        if (!self::offer_available($offer,$id)) { throw new RuntimeException('Teklif bulunamadı, geri çekildi veya süresi doldu.'); }
        $data=[];
        if ($op==='viewed') { if ($offer['status']==='queued') { $data=['status'=>'viewed','viewed_at'=>time()]; } }
        elseif ($op==='dismiss') { $data=['status'=>'dismissed']; }
        else {
            $cart=self::cart();
            if (!$cart || $cart->is_empty()) { throw new RuntimeException('Kupon için sepetinize ürün ekleyin.'); }
            // WooCommerce validates dates, usage limits, email restrictions, products, minimum amounts.
            $coupon=new WC_Coupon($offer['coupon_code']);
            $valid=(new WC_Discounts($cart))->is_coupon_valid($coupon);
            if (is_wp_error($valid)) { throw new RuntimeException(self::text($valid->get_error_message(),300)); }
            $notices=wc_get_notices();
            try {
                if (!$cart->has_discount($offer['coupon_code']) && !$cart->apply_coupon($offer['coupon_code'])) { throw new RuntimeException('Kupon bu sepete uygulanamadı.'); }
                $cart->calculate_totals();
                $cart->set_session();
                WC()->session->save_data();
                $snapshot=self::snapshot();
                VST_Live_Shopping_Store::save($id,['cart_json'=>wp_json_encode($snapshot),'cart_total'=>$snapshot['total'],'currency'=>$snapshot['currency']],true);
            } finally { wc_set_notices($notices); }
            $data=['status'=>'applied','applied_at'=>time()];
        }
        if ($data) {
            if ($wpdb->update(VST_Live_Shopping_Store::table('offers'),$data,['id'=>$offer['id'],'session_id'=>$id])===false) { throw new RuntimeException('Teklif durumu kaydedilemedi; sayfayı yenileyin.'); }
            VST_Performance::safe('offer_metric',$id,$offer['coupon_code'],$data['status']);
            VST_Live_Shopping_Store::event($id,'offer_'.$data['status'],'Teklif: '.$offer['title'].' · '.(['viewed'=>'Görüldü','dismissed'=>'Reddedildi','applied'=>'Uygulandı'][$data['status']] ?? $data['status']));
        }
        return ['checkout_url'=>wc_get_checkout_url(),'message'=>$op==='apply'?'İndirim sepetinize uygulandı.':'Kaydedildi.'];
    }
    public static function admin_ajax() {
        nocache_headers();
        if (!current_user_can('manage_woocommerce') && !current_user_can('manage_options')) { self::error('Bu ekran için yetkiniz yok.',403); }
        if (!check_ajax_referer('vst_live_admin','nonce',false)) { self::error('Oturum süresi doldu; sayfayı yenileyin.',403); }
        if (($_SERVER['REQUEST_METHOD'] ?? '')!=='POST') { self::error('Geçersiz istek.',405); }
        try {
            $op=self::posted('op');
            if ($op==='performance') { $args=[];foreach(['tab','from','to','include_admin','search','sort','direction','page'] as $key){$args[$key]=self::posted($key);} $result=VST_Performance_Report::get($args); }
            elseif ($op==='list') { $result=VST_Live_Shopping_Store::listing(array_map([self::class,'posted'],array_combine(['view','search','status','page','sort','direction'],['view','search','status','page','sort','direction']))); }
            elseif ($op==='detail') { $result=VST_Live_Shopping_Store::detail(self::posted('id')); }
            elseif ($op==='coupon_list') { $result=VST_Live_Shopping_Coupons::listing(self::posted('search'),self::posted('page','1')); }
            elseif ($op==='coupon_create') {
                $data=[]; foreach (['code','discount_type','amount','minutes','usage_limit','minimum_amount','request_id'] as $key) { $data[$key]=self::posted($key); }
                $result=VST_Live_Shopping_Coupons::create($data);
            }
            elseif ($op==='coupon_preview') {
                if (!class_exists('WC_Coupon')) { throw new RuntimeException('WooCommerce etkin değil.'); }
                $coupon=new WC_Coupon(wc_format_coupon_code(self::text(self::posted('coupon_code'),200)));
                $expiry=$coupon->get_date_expires();
                if (!$coupon->get_id() || $coupon->get_status()!=='publish' || ($expiry && $expiry->getTimestamp()<=time()) || ($coupon->get_usage_limit() && $coupon->get_usage_count()>=$coupon->get_usage_limit())) { throw new RuntimeException('Kupon bulunamadı, kullanım limiti doldu veya süresi geçmiş.'); }
                $result=['discount_label'=>VST_Live_Shopping_Design::discount_label($coupon)];
            }
            elseif ($op==='save_settings') {
                update_option('vst_live_settings',['enabled'=>self::posted('enabled')==='1','consent_required'=>self::posted('consent_required')==='1','retention_days'=>max(1,min(30,(int)self::posted('retention_days','7'))),'design'=>isset($_POST['design'])?VST_Live_Shopping_Design::sanitize(json_decode(self::posted('design'),true)):self::settings()['design']],false);
                $result=['settings'=>self::settings()];
            } elseif ($op==='offer') {
                $id=self::posted('id'); $result=VST_Live_Shopping_Store::locked($id,function() use($id){ return self::create_offer($id); });
            } elseif ($op==='revoke') {
                $offer=VST_Live_Shopping_Store::offer(self::posted('offer_id')); if (!$offer) { throw new RuntimeException('Teklif bulunamadı.'); }
                $result=VST_Live_Shopping_Store::locked($offer['session_id'],function() use($offer){
                    global $wpdb; $wpdb->query($wpdb->prepare('UPDATE '.VST_Live_Shopping_Store::table('offers')." SET status='revoked' WHERE id=%s AND status IN ('queued','viewed')",$offer['id'])); return ['revoked'=>true];
                });
            } else { throw new RuntimeException('Geçersiz işlem.'); }
            wp_send_json_success($result);
        } catch (Throwable $e) { self::error($e instanceof RuntimeException ? $e->getMessage() : 'İşlem tamamlanamadı. WooCommerce ve veritabanı kurulumunu kontrol edin.'); }
    }
    private static function create_offer($id) {
        global $wpdb;
        if (!self::settings()['enabled'] || !class_exists('WC_Coupon')) { throw new RuntimeException('Teklif göndermek için canlı takip ve WooCommerce açık olmalıdır.'); }
        $row=VST_Live_Shopping_Store::get($id);
        if (!$row || VST_Live_Shopping_Store::status($row)!=='active') { throw new RuntimeException('Yalnız aktif, ürün içeren sepetlere teklif gönderilebilir.'); }
        if (VST_Live_Shopping_Store::pending($id)) { throw new RuntimeException('Bu oturumun bekleyen teklifi var. Önce geri çekin veya süresinin dolmasını bekleyin.'); }
        $title=self::text(self::posted('title'),120); $message=self::text(self::posted('message'),600); $code=wc_format_coupon_code(self::text(self::posted('coupon_code'),200));
        if (!$title || !$message || !$code) { throw new RuntimeException('Başlık, mesaj ve kupon kodunu doldurun.'); }
        $coupon=new WC_Coupon($code);
        $expiry=$coupon->get_date_expires();
        if (!$coupon->get_id() || $coupon->get_status()!=='publish' || ($expiry && $expiry->getTimestamp()<=time()) || ($coupon->get_usage_limit() && $coupon->get_usage_count()>=$coupon->get_usage_limit())) { throw new RuntimeException('Kupon bulunamadı, kullanım limiti doldu veya süresi geçmiş.'); }
        $offer=['id'=>wp_generate_uuid4(),'session_id'=>$id,'title'=>$title,'message'=>$message,'coupon_code'=>$code,'design_json'=>wp_json_encode(isset($_POST['design'])?VST_Live_Shopping_Design::sanitize(json_decode(self::posted('design'),true)):self::settings()['design']),'status'=>'queued','created_at'=>time(),'expires_at'=>time()+max(1,min(60,(int)self::posted('minutes','15')))*60,'created_by'=>get_current_user_id()];
        if ($wpdb->insert(VST_Live_Shopping_Store::table('offers'),$offer)===false) { throw new RuntimeException('Teklif kaydedilemedi.'); }
        VST_Performance::safe('offer_metric',$id,$code,'sent');
        VST_Live_Shopping_Store::event($id,'offer_sent','Kuponlu teklif gönderildi: '.$title);
        return ['id'=>$offer['id']];
    }
    public static function classic_order($order_id,$posted,$order) { self::order($order ?: wc_get_order($order_id)); }
    public static function order($order) {
        if (!self::settings()['enabled'] || self::consent_denied() || !$order || !is_a($order,'WC_Order')) { return; }
        $id=self::identity(); if (!$id) { return; }
        // Analytics can never prevent checkout/order placement.
        try {
            VST_Live_Shopping_Store::locked($id,function() use($id,$order){
                global $wpdb; $row=VST_Live_Shopping_Store::get($id);
                if (!$row || !empty($row['order_id'])) { return; }
                if ((int)$row['user_id'] && (int)$row['user_id']!==(int)$order->get_customer_id()) { return; }
                VST_Performance::safe('bind_order',$order,$id);
                $items=[];
                foreach ($order->get_items() as $item_id=>$item) {
                    $product=$item->get_product();
                    $items[]=['key'=>'order-'.$item_id,'name'=>self::text($item->get_name(),200),'sku'=>$product?self::text($product->get_sku(),100):'','quantity'=>(float)$item->get_quantity(),'total'=>(float)$item->get_total()+(float)$item->get_total_tax(),'url'=>$product?get_permalink($product->get_parent_id() ?: $product->get_id()):''];
                }
                $snapshot=['items'=>$items,'coupons'=>$order->get_coupon_codes(),'total'=>(float)$order->get_total(),'currency'=>$order->get_currency()];
                VST_Live_Shopping_Store::save($id,['user_id'=>$order->get_customer_id(),'order_id'=>$order->get_id(),'last_seen'=>time(),'cart_json'=>wp_json_encode($snapshot),'cart_count'=>array_sum(array_column($items,'quantity')),'cart_total'=>$snapshot['total'],'currency'=>$snapshot['currency']],true);
                $wpdb->query($wpdb->prepare('UPDATE '.VST_Live_Shopping_Store::table('offers')." SET status='expired' WHERE session_id=%s AND status IN ('queued','viewed')",$id));
                VST_Live_Shopping_Store::event($id,'order','Sipariş #'.$order->get_order_number().' oluşturuldu. Ödeme durumu sipariş ekranındadır.');
            });
        } catch (Throwable $e) { /* Takip hatası siparişi etkilemez. */ }
    }
    public static function privacy_erasers($items) { $items['vst-live']=['eraser_friendly_name'=>'Velocity canlı alışveriş','callback'=>[self::class,'erase_personal']]; return $items; }
    public static function privacy_exporters($items) { $items['vst-live']=['exporter_friendly_name'=>'Velocity canlı alışveriş','callback'=>[self::class,'export_personal']]; return $items; }
    private static function personal_where($email) {
        global $wpdb;
        $user=get_user_by('email',$email);
        $clauses=[$user?$wpdb->prepare('user_id=%d',$user->ID):'1=0'];
        if (function_exists('wc_get_orders')) {
            $ids=wc_get_orders(['billing_email'=>$email,'date_created'=>'>='.(time()-31*DAY_IN_SECONDS),'limit'=>-1,'return'=>'ids']);
            if ($ids) { $clauses[]='order_id IN ('.implode(',',array_map('absint',$ids)).')'; }
        }
        return '('.implode(' OR ',$clauses).')';
    }
    public static function erase_personal($email,$page=1) {
        global $wpdb; $where=self::personal_where($email); $ids=$wpdb->get_col('SELECT id FROM '.VST_Live_Shopping_Store::table('sessions')." WHERE $where LIMIT 50");
        foreach ($ids as $id) { VST_Live_Shopping_Store::locked($id,function() use($id){ VST_Live_Shopping_Store::forget($id); }); }
        return ['items_removed'=>!empty($ids),'items_retained'=>false,'messages'=>[],'done'=>count($ids)<50];
    }
    public static function export_personal($email,$page=1) {
        global $wpdb; $where=self::personal_where($email); $rows=$wpdb->get_results($wpdb->prepare('SELECT * FROM '.VST_Live_Shopping_Store::table('sessions')." WHERE $where ORDER BY id LIMIT 50 OFFSET %d",(max(1,(int)$page)-1)*50),ARRAY_A); $data=[];
        foreach ($rows as $row) { $data[]=['group_id'=>'vst-live','group_label'=>'Velocity canlı alışveriş','item_id'=>'vst-live-'.$row['id'],'data'=>[['name'=>'Oturum bilgileri','value'=>wp_json_encode(VST_Live_Shopping_Store::detail($row['id']),JSON_UNESCAPED_UNICODE)]]]; }
        return ['data'=>$data,'done'=>count($rows)<50];
    }
}
