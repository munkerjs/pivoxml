<?php
/** Safe, structured popup designs; raw CSS/HTML/JS is never stored or rendered. */
if (!defined('ABSPATH')) { exit; }
class VST_Live_Shopping_Design {
    public static function presets() {
        $definitions=[
            'minimal'=>['Sade','#1f5fa7','#ffffff','#202b3c','#ffffff',18,'inherit'],
            'coupon'=>['İndirim kartı','#f36b21','#fffaf4','#29241f','#ffffff',24,'system'],
            'celebration'=>['Kutlama','#ff6a1a','#fff8ef','#362b22','#ffffff',24,'system'],
            'split'=>['Görselli','#e86624','#ffffff','#24282f','#ffffff',20,'system'],
            'midnight'=>['Gece','#e8bf77','#172332','#f5f1e9','#172332',20,'serif'],
            'ticket'=>['Kupon bileti','#e96b2c','#fff9f1','#332a23','#ffffff',12,'system'],
            'custom'=>['Özel tasarım','#f36b21','#fffaf4','#29241f','#ffffff',24,'system'],
        ];
        $out=[];
        foreach ($definitions as $key=>$v) { $out[$key]=['label'=>$v[0],'template'=>$key,'layout'=>$key==='custom'?'coupon':$key,'accent'=>$v[1],'background'=>$v[2],'text'=>$v[3],'button_text'=>$v[4],'radius'=>$v[5],'font'=>$v[6],'image_url'=>'','eyebrow'=>'SİZE ÖZEL','fine_print'=>'Kuponun kullanım koşulları geçerlidir.','apply_label'=>'Kuponu sepetime uygula','dismiss_label'=>'Şimdi değil']; }
        return $out;
    }
    public static function sanitize($input) {
        $input=is_array($input)?$input:[]; $presets=self::presets();
        $key=is_string($input['template'] ?? null) && isset($presets[$input['template']])?$input['template']:'minimal';
        $d=$presets[$key]; unset($d['label']);
        $layouts=['minimal','coupon','celebration','split','midnight','ticket'];
        if ($key==='custom' && in_array($input['layout'] ?? '',$layouts,true)) { $d['layout']=$input['layout']; }
        foreach (['accent','background','text','button_text'] as $field) {
            if (isset($input[$field]) && is_string($input[$field]) && preg_match('/^#[a-f0-9]{6}$/iD',$input[$field])) { $d[$field]=strtolower($input[$field]); }
        }
        if (isset($input['radius']) && is_numeric($input['radius'])) { $d['radius']=max(0,min(32,(int)$input['radius'])); }
        if (in_array($input['font'] ?? '',['inherit','system','serif'],true)) { $d['font']=$input['font']; }
        foreach (['eyebrow'=>80,'fine_print'=>400,'apply_label'=>60,'dismiss_label'=>60] as $field=>$limit) {
            if (isset($input[$field]) && is_scalar($input[$field])) { $d[$field]=VST_Live_Shopping::text($input[$field],$limit); }
        }
        if (!$d['apply_label']) { $d['apply_label']='Kuponu sepetime uygula'; }
        if (!$d['dismiss_label']) { $d['dismiss_label']='Şimdi değil'; }
        $url=is_string($input['image_url'] ?? null)?trim($input['image_url']):'';
        if (strlen($url)<=2000 && preg_match('#^https?://#i',$url)) {
            $parts=wp_parse_url($url);
            if ($parts && !empty($parts['host']) && empty($parts['user']) && empty($parts['pass'])) { $d['image_url']=esc_url_raw($url,['http','https']); }
        }
        return $d;
    }
    public static function discount_label($coupon) {
        $amount=(float)$coupon->get_amount();
        if ($amount>0 && $coupon->get_discount_type()==='percent') { return '%'.rtrim(rtrim(number_format($amount,2,',','.'),'0'),','); }
        if ($amount>0) { return html_entity_decode(get_woocommerce_currency_symbol(get_woocommerce_currency()),ENT_QUOTES,'UTF-8').wc_format_localized_price($amount); }
        return $coupon->get_free_shipping()?'Ücretsiz kargo':'Özel teklif';
    }
}
