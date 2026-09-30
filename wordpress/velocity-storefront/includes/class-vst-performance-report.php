<?php
/** Yetkili AJAX yönlendiricisinden çağrılan, SQL alanları allowlist raporları. */
if (!defined('ABSPATH')) { exit; }
class VST_Performance_Report {
    public static function range($from,$to) {
        $today=VST_Performance::day();$from=$from?:$today;$to=$to?:$today;
        foreach([$from,$to] as $value){$d=DateTimeImmutable::createFromFormat('!Y-m-d',$value,wp_timezone());if(!$d || $d->format('Y-m-d')!==$value)throw new RuntimeException('Geçerli bir tarih aralığı seçin.');}
        $a=new DateTimeImmutable($from,wp_timezone());$b=new DateTimeImmutable($to,wp_timezone());
        if($from>$to || $a->diff($b)->days>365)throw new RuntimeException('Başlangıç bitişten sonra olamaz; en fazla 366 gün seçin.');
        return [$from,$to];
    }
    public static function get($args) {
        if(get_option('vst_performance_schema')!=='4')throw new RuntimeException('Rapor tabloları hazır değil. Sayfayı yenileyin.');
        global $wpdb;list($from,$to)=self::range($args['from']??'',$args['to']??'');
        if(($args['tab']??'')==='funnel')return VST_Performance_Funnel::report($from,$to,($args['include_admin']??'')==='1');
        $tab=in_array($args['tab']??'',['products','sources','coupons','opportunities'],true)?$args['tab']:'products';
        $kind=$tab==='sources'?'source':($tab==='coupons'?'coupon':'product');
        $where=$wpdb->prepare('d.day BETWEEN %s AND %s AND d.kind=%s',$from,$to,$kind);
        if(($args['include_admin']??'')!=='1')$where.=' AND d.is_admin=0';
        $search=VST_Live_Shopping::text($args['search']??'',100);
        $labels=['direct'=>'Doğrudan','google_organic'=>'Google · Organik','google_paid'=>'Google · Reklam','bing_paid'=>'Bing · Reklam','search_organic'=>'Arama · Organik','search_paid'=>'Arama · Reklam','social'=>'Sosyal medya','social_paid'=>'Sosyal medya · Reklam','email'=>'E-posta','referral'=>'Yönlendirme'];
        if($search!==''){
            $like='%'.$wpdb->esc_like($search).'%';
            if($kind==='product')$where.=$wpdb->prepare(" AND (d.dimension LIKE %s OR EXISTS(SELECT 1 FROM {$wpdb->posts} p WHERE p.ID=CAST(d.dimension AS UNSIGNED) AND p.post_title LIKE %s) OR EXISTS(SELECT 1 FROM {$wpdb->postmeta} pm WHERE pm.post_id=CAST(d.dimension AS UNSIGNED) AND pm.meta_key='_sku' AND pm.meta_value LIKE %s))",$like,$like,$like);
            elseif($kind==='source'){
                $keys=[];foreach($labels as $k=>$v){if(stripos($v,$search)!==false || stripos($k,$search)!==false)$keys[]=$k;}
                $where.=$keys?' AND d.dimension IN ('.implode(',',array_map(function($k)use($wpdb){return $wpdb->prepare('%s',$k);},$keys)).')':' AND 1=0';
            }else $where.=$wpdb->prepare(' AND d.dimension LIKE %s',$like);
        }
        $select=[];foreach(VST_Performance::METRICS as $m)$select[]="SUM(d.$m) AS $m";
        $sql='SELECT d.dimension AS `key`,d.currency,'.implode(',',$select).',COALESCE(100*SUM(d.cart_visitors)/NULLIF(SUM(d.visitors),0),0) AS cart_rate,COALESCE(100*SUM(d.orders)/NULLIF(SUM(d.carts),0),0) AS order_rate,COALESCE(100*SUM(d.abandoned_carts)/NULLIF(SUM(d.carts),0),0) AS abandon_rate FROM '.VST_Performance::table()." d WHERE $where GROUP BY d.dimension,d.currency";
        if($tab==='opportunities')$sql.=' HAVING (carts>=5 AND abandoned_carts/carts>=0.5) OR out_views>=5 OR (views>=20 AND visitors>0 AND cart_visitors/visitors<=0.05) OR (carts>=5 AND orders/carts<=0.2)';
        $total=(int)$wpdb->get_var("SELECT COUNT(*) FROM ($sql) report");$pages=max(1,(int)ceil($total/25));$page=max(1,min($pages,(int)($args['page']??1)));
        $sorts=['views','visitors','adds','carts','orders','revenue','cart_rate','order_rate','removed_qty','sent','viewed','applied','abandoned_carts','abandon_rate'];
        $sort=in_array($args['sort']??'',$sorts,true)?$args['sort']:($kind==='coupon'?'sent':'views');$dir=($args['direction']??'')==='asc'?'ASC':'DESC';
        $rows=$wpdb->get_results($sql." ORDER BY $sort $dir,`key` ASC,currency ASC LIMIT 25 OFFSET ".(($page-1)*25),ARRAY_A);
        if($wpdb->last_error)throw new RuntimeException('Rapor okunamadı. Veritabanı kurulumunu kontrol edin.');
        foreach($rows as &$r){
            foreach(array_merge(VST_Performance::METRICS,['cart_rate','order_rate','abandon_rate']) as $m)$r[$m]=(float)$r[$m];
            $r['label']=$kind==='source'?($labels[$r['key']]??$r['key']):$r['key'];
            if($kind==='product'){
                $p=wc_get_product((int)$r['key']);$r['product_id']=(int)$r['key'];$r['label']=$p?$p->get_name():'Silinmiş ürün #'.$r['key'];$r['sku']=$p?$p->get_sku():'';
                $r['url']=$p?get_permalink($p->get_id()):'';$r['image']=$p?wp_get_attachment_image_url($p->get_image_id(),'thumbnail'):'';
                $r['price']=$p?html_entity_decode(wp_strip_all_tags($p->get_price_html()),ENT_QUOTES,'UTF-8'):'';
                $r['stock']=$p?($p->is_in_stock()?($p->managing_stock()?(string)$p->get_stock_quantity():'Stokta'):'Stok yok'):'—';
                if($tab==='opportunities')$r=array_merge($r,VST_Performance::opportunity($r)?:['opportunity'=>'','reason'=>'']);
            }
        }unset($r);
        $sum=$wpdb->get_row("SELECT COALESCE(SUM(views),0) views,COALESCE(SUM(visitors),0) visitors,COALESCE(SUM(adds),0) adds,COALESCE(SUM(carts),0) carts,COALESCE(SUM(orders),0) orders,COALESCE(SUM(sent),0) sent,COALESCE(SUM(viewed),0) viewed,COALESCE(SUM(applied),0) applied FROM ($sql) report",ARRAY_A);
        $currencies=$wpdb->get_col("SELECT DISTINCT currency FROM ($sql) report");
        return ['rows'=>$rows,'total'=>$total,'page'=>$page,'pages'=>$pages,'from'=>$from,'to'=>$to,'started_at'=>(int)get_option('vst_performance_started',time()),'summary'=>array_map('floatval',$sum?:[]),'currencies'=>$currencies,'notes'=>[
            'Tekiller günlük oturum sayısıdır; tarih aralığında günlük tekiller toplanır. Ürün satırlarının toplamı tekil kişi sayısı değildir.',
            'Görüntüleme sayfası yenilenince artabilir; aynı oturumdaki günlük tekil ziyaret artmaz. Sepete ekleme oranı aynı günlük oturumda hem görüntüleme hem sepet kaydı olanların ziyaretçilere oranıdır. Doğrudan sepete eklemeler ayrıca sayılır.',
            'Siparişler yalnız işleniyor/tamamlandı durumunda sayılır. Net ürün geliri vergi ve kargo hariçtir; iptal ve iadeler düzeltilir. Para birimleri ayrı satırlardadır.',
            'Kaynak ilk temastır; reklam/UTM sınıflandırması tahminidir. Kupon raporu yalnız Velocity tekliflerini kapsar; bir siparişte birden fazla kupon varsa gelir satırları toplanmamalıdır.',
            'Terk sepeti 30 dakika hareketsizlik sonrası yaklaşık 5 dakikada bir WP-Cron ile belirlenir; geri dönüş/sipariş işareti kaldırır. Fırsat eşiği ≥5 sepet ve ≥%50 terk oranıdır. Diğer eşikler: ≥20 görüntüleme ve ≤%5 sepet oranı; ≥5 tekil sepet ve ≤%20 sipariş/sepet; ≥5 stoksuz görüntüleme. Sipariş/sepet oranı aynı oturum dönüşüm kohortu değildir.',
            'İzin vermeyen veya takip kodu engellenen ziyaretler ölçülmez. Siparişin oluşturulduğu güne yazılır; eski sipariş ve ziyaretler geriye dönük eklenmez.'
        ]];
    }
}
