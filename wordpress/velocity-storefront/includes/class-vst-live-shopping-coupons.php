<?php
/** Mevcut Woo kuponlarını seçme ve sınırlı hızlı oluşturma. */
if (!defined('ABSPATH')) { exit; }
class VST_Live_Shopping_Coupons {
    public static function validate($data) {
        $code=wc_format_coupon_code(VST_Live_Shopping::text($data['code'] ?? '',100));
        $type=$data['discount_type'] ?? '';
        $raw=trim((string)($data['amount'] ?? ''));
        if (!preg_match('/^\d+(?:[.,]\d{1,2})?$/D',$raw)) { throw new RuntimeException('İndirim tutarını en fazla iki ondalıkla girin.'); }
        $amount=(float)wc_format_decimal(str_replace(',','.',$raw));
        if (!$code || !in_array($type,['percent','fixed_cart','fixed_product'],true) || $amount<=0 || $amount>1000000 || ($type==='percent' && $amount>100)) { throw new RuntimeException('Kupon kodunu, türünü ve tutarını kontrol edin. Yüzde 100’ü aşamaz.'); }
        $minutes=filter_var($data['minutes'] ?? '',FILTER_VALIDATE_INT);
        $limit=filter_var($data['usage_limit'] ?? '',FILTER_VALIDATE_INT);
        $min=trim((string)($data['minimum_amount'] ?? '0')); if ($min==='') { $min='0'; }
        if (!$minutes || $minutes<1 || $minutes>43200 || !$limit || $limit<1 || $limit>10000 || !preg_match('/^\d+(?:[.,]\d{1,2})?$/D',$min) || (float)wc_format_decimal(str_replace(',','.',$min))>100000000) { throw new RuntimeException('Süre 1–43200 dakika, kullanım limiti 1–10000, minimum sepet tutarı sıfır veya üzeri olmalıdır.'); }
        return ['code'=>$code,'discount_type'=>$type,'amount'=>$amount,'minutes'=>$minutes,'usage_limit'=>$limit,'minimum_amount'=>wc_format_decimal(str_replace(',','.',$min))];
    }
    private static function access($create=false) {
        if (!class_exists('WC_Coupon') || !wc_coupons_enabled()) { throw new RuntimeException('WooCommerce kuponları etkin değil.'); }
        if (!current_user_can('edit_shop_coupons') || ($create && !current_user_can('publish_shop_coupons'))) { throw new RuntimeException('Kupon yönetimi yetkiniz yok.'); }
    }
    public static function present($coupon) {
        $expiry=$coupon->get_date_expires();
        $available=$coupon->get_status()==='publish' && (!$expiry || $expiry->getTimestamp()>time()) && (!$coupon->get_usage_limit() || $coupon->get_usage_count()<$coupon->get_usage_limit());
        return ['code'=>$coupon->get_code(),'discount_label'=>VST_Live_Shopping_Design::discount_label($coupon),'available'=>$available,'expires_at'=>$expiry?$expiry->getTimestamp():null,'remaining'=>$coupon->get_usage_limit()?max(0,$coupon->get_usage_limit()-$coupon->get_usage_count()):null];
    }
    public static function listing($search,$page) {
        self::access();
        $page=max(1,min(10000,(int)$page));
        $query=new WP_Query(['post_type'=>'shop_coupon','post_status'=>'publish','s'=>VST_Live_Shopping::text($search,100),'posts_per_page'=>20,'paged'=>$page,'orderby'=>'date','order'=>'DESC','fields'=>'ids','update_post_meta_cache'=>false,'update_post_term_cache'=>false]);
        $rows=[];foreach ($query->posts as $id) { $rows[]=self::present(new WC_Coupon($id)); }
        return ['rows'=>$rows,'page'=>$page,'pages'=>(int)$query->max_num_pages];
    }
    public static function create($data) {
        self::access(true); $v=self::validate($data);
        $request=$data['request_id'] ?? '';
        if (!is_string($request) || !preg_match('/^[a-zA-Z0-9-]{16,80}$/D',$request)) { throw new RuntimeException('İstek kimliği geçersiz. Pencereyi yeniden açın.'); }
        return VST_Live_Shopping_Store::locked('coupon:'.$v['code'],function() use($v,$request){
            $existing=new WC_Coupon($v['code']);
            if ($existing->get_id()) {
                if ($existing->get_meta('_vst_create_request')===$request && (int)$existing->get_meta('_vst_create_user')===get_current_user_id()) { return self::present($existing); }
                throw new RuntimeException('Bu kupon kodu zaten var; listeden seçin veya başka kod girin.');
            }
            $coupon=new WC_Coupon(); $coupon->set_status('publish');
            $coupon->set_code($v['code']); $coupon->set_discount_type($v['discount_type']); $coupon->set_amount($v['amount']);
            $coupon->set_date_expires(time()+$v['minutes']*60); $coupon->set_usage_limit($v['usage_limit']); $coupon->set_usage_limit_per_user(1);
            $coupon->set_minimum_amount($v['minimum_amount']); $coupon->set_individual_use(true);
            $coupon->set_description('Velocity canlı alışveriş ekranından oluşturuldu.');
            $coupon->update_meta_data('_vst_create_request',$request); $coupon->update_meta_data('_vst_create_user',get_current_user_id());
            if (!$coupon->save()) { throw new RuntimeException('Kupon kaydedilemedi.'); }
            return self::present(new WC_Coupon($coupon->get_id()));
        });
    }
}
