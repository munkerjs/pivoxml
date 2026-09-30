<?php
/** Sıralı günlük oturum hunisi. Kalıcı satır kimliksizdir; ziyaretçi kimliği içermez. */
if (!defined('ABSPATH')) { exit; }
class VST_Performance_Funnel {
    public static function install() {
        global $wpdb;$table=VST_Performance::table('funnel');$collate=$wpdb->get_charset_collate();
        dbDelta("CREATE TABLE $table (
            id varchar(36) NOT NULL,
            day date NOT NULL,
            source varchar(32) NOT NULL,
            is_admin tinyint NOT NULL DEFAULT 0,
            currency varchar(8) NOT NULL,
            stage tinyint NOT NULL DEFAULT 1,
            paid_orders int NOT NULL DEFAULT 0,
            PRIMARY KEY  (id),
            KEY day_admin (day,is_admin)
        ) $collate;");
        return $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s',$wpdb->esc_like($table)))===$table;
    }
    public static function advance($stage,$view,$add,$checkout) {
        if($stage===0 && $view)$stage=1;
        if($stage===1 && $add)$stage=2;
        if($stage===2 && $checkout)$stage=3;
        return $stage;
    }
    /** Mevcut oturum kilidi/transaction içinde çağrılır; değişmeyen heartbeat yazma yapmaz. */
    public static function observe(&$state,$view,$add,$checkout) {
        global $wpdb;$old=(int)($state['funnel_stage']??0);$next=self::advance($old,$view,$add,$checkout);
        if($next===$old)return;
        $table=VST_Performance::table('funnel');
        if(!$old){
            $state['funnel_id']=wp_generate_uuid4();
            $ok=$wpdb->insert($table,['id'=>$state['funnel_id'],'day'=>$state['day'],'source'=>$state['source'],'is_admin'=>$state['admin'],'currency'=>$state['currency'],'stage'=>$next]);
        }else $ok=$wpdb->update($table,['stage'=>$next],['id'=>$state['funnel_id']]);
        if($ok===false)throw new RuntimeException('Huni adımı kaydedilemedi.');
        $state['funnel_stage']=$next;
    }
    public static function is_checkout_path($path) {
        // order-received/order-pay uçları yeni ödeme sayfası ziyareti değildir.
        $checkout=wp_parse_url(wc_get_checkout_url(),PHP_URL_PATH);
        return $path!=='' && $path!=='/' && $checkout && untrailingslashit($path)===untrailingslashit($checkout);
    }
    public static function bind(&$state,$currency) {
        if(($state['day']??'')!==VST_Performance::day() || ($state['currency']??'')!==$currency || ($state['funnel_stage']??0)<2)return '';
        // Sunucu checkout hook'u, hızlı checkout'ta heartbeat gelmese de ödeme adımını kanıtlar.
        self::observe($state,false,false,true);
        return $state['funnel_id']??'';
    }
    public static function order_delta($id,$delta) {
        if(!$id || !$delta)return;
        global $wpdb;
        if($wpdb->query($wpdb->prepare('UPDATE '.VST_Performance::table('funnel').' SET paid_orders=paid_orders+%d WHERE id=%s',$delta,$id))===false)throw new RuntimeException('Huni siparişi kaydedilemedi.');
    }
    public static function steps($counts) {
        $labels=['Ürün görüntüledi','Sepete ekledi','Ödeme adımına geçti','Satışa dönüştü'];$out=[];
        foreach($labels as $i=>$label){$count=(int)$counts[$i];$previous=$i?(int)$counts[$i-1]:null;
            $out[]=['label'=>$label,'count'=>$count,'rate'=>$previous>0?100.0*$count/$previous:null,'lost'=>$i?max(0,$previous-$count):null,'overall'=>$counts[0]>0?100.0*$count/$counts[0]:null];
        }return $out;
    }
    public static function report($from,$to,$include_admin) {
        global $wpdb;$where=$wpdb->prepare('day BETWEEN %s AND %s',$from,$to);if(!$include_admin)$where.=' AND is_admin=0';
        $r=$wpdb->get_row('SELECT COUNT(*) viewed,COALESCE(SUM(stage>=2),0) cart,COALESCE(SUM(stage>=3),0) checkout,COALESCE(SUM(stage>=3 AND paid_orders>0),0) paid FROM '.VST_Performance::table('funnel')." WHERE $where",ARRAY_A);
        if($wpdb->last_error)throw new RuntimeException('Satın alma hunisi okunamadı.');
        return ['steps'=>self::steps(array_map('intval',array_values($r))),'started_at'=>(int)get_option('vst_funnel_started',time()),'started_label'=>wp_date('d.m.Y',(int)get_option('vst_funnel_started',time()),wp_timezone()),'notes'=>[
            'Aynı günlük oturumun sıralı yolu ölçülür: ürün görüntüleme → gerçek sepete ekleme → ödeme → satış. Tekrarlanan adımlar bir kez sayılır; farklı günler ayrı oturum olarak değerlendirilir.',
            'Doğrudan sepet veya ödeme sayfasından başlayanlar bu ürün hunisine dahil değildir. Ödeme ziyareti mevcut takip sinyalinden veya sunucu checkout işleminden belirlenir; engellenen/kaybolan sinyaller ölçülemeyebilir.',
            'Satış: işleniyor/tamamlandı durumunda en az bir geçerli siparişi bulunan oturum. İptal, başarısız ve tam iade dönüşümden çıkar; kısmi iade dönüşümü korur. Bu, banka tahsilatı raporu değildir.',
            'Satış, ürün görüntülenen kohortun gününe yazılır; ödeme daha sonra onaylanırsa geçmiş günün oranı güncellenir. Geçmiş ziyaretler geriye dönük oluşturulmaz.',
            'Kayıp, henüz sonraki adıma ulaşmamış oturum sayısıdır; kesin terk veya teknik hata anlamına gelmez.'
        ]];
    }
}
