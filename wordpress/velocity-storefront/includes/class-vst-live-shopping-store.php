<?php
/** Canlı alışveriş yerel veri deposu. Müşteri verileri SaaS'e aktarılmaz. */
if (!defined('ABSPATH')) { exit; }
class VST_Live_Shopping_Store {
    const SCHEMA = '2';
    public static function table($name) { global $wpdb; return $wpdb->prefix . 'vst_live_' . $name; }
    public static function install() {
        if (get_option('vst_live_schema') === self::SCHEMA) { return; }
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        $collate = $wpdb->get_charset_collate();
        $sessions = self::table('sessions'); $events = self::table('events'); $offers = self::table('offers');
        dbDelta("CREATE TABLE $sessions (
            id varchar(64) NOT NULL,
            user_id bigint(20) unsigned NOT NULL DEFAULT 0,
            started_at bigint(20) unsigned NOT NULL,
            last_seen bigint(20) unsigned NOT NULL,
            page_path varchar(500) NOT NULL DEFAULT '',
            page_title varchar(200) NOT NULL DEFAULT '',
            device varchar(20) NOT NULL DEFAULT '',
            referrer_host varchar(200) NOT NULL DEFAULT '',
            cart_json longtext NOT NULL,
            cart_count int unsigned NOT NULL DEFAULT 0,
            cart_total decimal(20,6) NOT NULL DEFAULT 0,
            currency varchar(8) NOT NULL DEFAULT '',
            order_id bigint(20) unsigned NOT NULL DEFAULT 0,
            event_count int unsigned NOT NULL DEFAULT 0,
            PRIMARY KEY  (id),
            KEY last_seen (last_seen),
            KEY user_id (user_id),
            KEY cart_count (cart_count)
        ) $collate;");
        dbDelta("CREATE TABLE $events (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            session_id varchar(64) NOT NULL,
            at bigint(20) unsigned NOT NULL,
            type varchar(24) NOT NULL,
            message varchar(700) NOT NULL,
            PRIMARY KEY  (id),
            KEY session_at (session_id,at),
            KEY at (at)
        ) $collate;");
        dbDelta("CREATE TABLE $offers (
            id varchar(36) NOT NULL,
            session_id varchar(64) NOT NULL,
            title varchar(120) NOT NULL,
            message varchar(600) NOT NULL,
            coupon_code varchar(200) NOT NULL,
            design_json longtext NULL,
            status varchar(20) NOT NULL DEFAULT 'queued',
            created_at bigint(20) unsigned NOT NULL,
            expires_at bigint(20) unsigned NOT NULL,
            viewed_at bigint(20) unsigned NOT NULL DEFAULT 0,
            applied_at bigint(20) unsigned NOT NULL DEFAULT 0,
            created_by bigint(20) unsigned NOT NULL,
            PRIMARY KEY  (id),
            KEY session_created (session_id,created_at),
            KEY expires_at (expires_at)
        ) $collate;");
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($sessions))) === $sessions &&
            $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($events))) === $events &&
            $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($offers))) === $offers &&
            $wpdb->get_var("SHOW COLUMNS FROM $offers LIKE 'design_json'") === 'design_json') {
            update_option('vst_live_schema', self::SCHEMA, false);
        }
    }
    public static function get($id) {
        global $wpdb; return $wpdb->get_row($wpdb->prepare('SELECT * FROM '.self::table('sessions').' WHERE id=%s', $id), ARRAY_A);
    }
    public static function save($id, $data, $exists) {
        global $wpdb;
        $result = $exists ? $wpdb->update(self::table('sessions'), $data, ['id'=>$id]) : $wpdb->insert(self::table('sessions'), array_merge($data,['id'=>$id]));
        if ($result === false) { throw new RuntimeException('Canlı takip kaydı yazılamadı.'); }
    }
    /** Bir oturumda en fazla 500 olay. Yoğun/geçersiz trafik sınırsız tablo büyütemez. */
    public static function event($id, $type, $message) {
        global $wpdb;
        $updated = $wpdb->query($wpdb->prepare('UPDATE '.self::table('sessions').' SET event_count=event_count+1 WHERE id=%s AND event_count<500', $id));
        if ($updated) { $wpdb->insert(self::table('events'), ['session_id'=>$id,'at'=>time(),'type'=>$type,'message'=>VST_Live_Shopping::text($message,700)]); }
    }
    public static function status($row, $now = null) {
        $now = $now ?? time();
        if (!empty($row['order_id'])) { return 'converted'; }
        $age = $now - (int)$row['last_seen'];
        if (empty($row['cart_count'])) { return $age <= 120 ? 'online' : 'offline'; }
        return $age <= 120 ? 'active' : ($age >= 1800 ? 'abandoned' : 'inactive');
    }
    public static function present($row) {
        $user = $row['user_id'] ? get_userdata((int)$row['user_id']) : null;
        $row['is_admin'] = $user && (user_can($user,'manage_options') || user_can($user,'manage_woocommerce'));
        $row['visitor'] = $user ? $user->display_name : 'Misafir · '.substr($row['id'],0,8);
        foreach (['started_at','last_seen','cart_count','order_id','event_count'] as $field) { $row[$field]=(int)$row[$field]; }
        $row['cart_total'] = (float)$row['cart_total'];
        $row['status'] = self::status($row);
        unset($row['cart_json'], $row['user_id'], $row['analytics_json']);
        return $row;
    }
    public static function listing($args) {
        global $wpdb;
        $table=self::table('sessions'); $now=time(); $where='1=1';
        $status=$args['status'] ?? ''; $view=$args['view'] ?? 'analysis';
        if ($view==='carts') { $where.=' AND (cart_count>0 OR order_id>0)'; }
        switch ($status) {
            case 'active': $where.=$wpdb->prepare(' AND order_id=0 AND cart_count>0 AND last_seen>=%d',$now-120); break;
            case 'online': $where.=$wpdb->prepare(' AND last_seen>=%d',$now-120); break;
            case 'offline': $where.=$wpdb->prepare(' AND last_seen<%d',$now-120); break;
            case 'inactive': $where.=$wpdb->prepare(' AND order_id=0 AND cart_count>0 AND last_seen<%d AND last_seen>%d',$now-120,$now-1800); break;
            case 'abandoned': $where.=$wpdb->prepare(' AND order_id=0 AND cart_count>0 AND last_seen<=%d',$now-1800); break;
            case 'converted': $where.=' AND order_id>0'; break;
        }
        $search=VST_Live_Shopping::text($args['search'] ?? '',100);
        if ($search!=='') {
            $like='%'.$wpdb->esc_like($search).'%';
            $where.=$wpdb->prepare(" AND (id LIKE %s OR page_path LIKE %s OR page_title LIKE %s OR user_id IN (SELECT ID FROM {$wpdb->users} WHERE display_name LIKE %s))",$like,$like,$like,$like);
        }
        $sort=in_array($args['sort'] ?? '',['last_seen','started_at','cart_total'],true)?$args['sort']:'last_seen';
        $dir=($args['direction'] ?? '')==='asc'?'ASC':'DESC';
        $total=(int)$wpdb->get_var("SELECT COUNT(*) FROM $table WHERE $where");
        $pages=max(1,(int)ceil($total/25)); $page=max(1,min($pages,(int)($args['page'] ?? 1)));
        $rows=$wpdb->get_results($wpdb->prepare("SELECT * FROM $table WHERE $where ORDER BY $sort $dir, id ASC LIMIT 25 OFFSET %d",($page-1)*25),ARRAY_A);
        $stats=$wpdb->get_row($wpdb->prepare("SELECT COALESCE(SUM(last_seen>=%d),0) online, COALESCE(SUM(cart_count>0 AND order_id=0 AND last_seen>=%d),0) carts, COALESCE(SUM(cart_count>0 AND order_id=0 AND last_seen<=%d),0) abandoned, COALESCE(SUM(order_id>0),0) converted FROM $table",$now-120,$now-120,$now-1800),ARRAY_A);
        return ['rows'=>array_map([self::class,'present'],$rows),'total'=>$total,'page'=>$page,'pages'=>$pages,'stats'=>array_map('intval',$stats),'settings'=>VST_Live_Shopping::settings()];
    }
    public static function detail($id) {
        global $wpdb; $row=self::get($id);
        if (!$row) { throw new RuntimeException('Oturum bulunamadı veya saklama süresi doldu.'); }
        $events=$wpdb->get_results($wpdb->prepare('SELECT at,type,message FROM '.self::table('events').' WHERE session_id=%s ORDER BY id ASC LIMIT 500',$id),ARRAY_A);
        $offers=$wpdb->get_results($wpdb->prepare('SELECT id,title,message,coupon_code,status,created_at,expires_at,design_json FROM '.self::table('offers').' WHERE session_id=%s ORDER BY created_at DESC LIMIT 100',$id),ARRAY_A);
        foreach($offers as &$offer) { $offer['design']=VST_Live_Shopping_Design::sanitize(json_decode($offer['design_json'] ?? '',true)); unset($offer['design_json']); if (in_array($offer['status'],['queued','viewed'],true) && (int)$offer['expires_at']<=time()) { $offer['status']='expired'; } } unset($offer);
        return ['session'=>self::present($row),'cart'=>json_decode($row['cart_json'],true) ?: ['items'=>[],'coupons'=>[],'total'=>0,'currency'=>$row['currency']],'events'=>$events,'offers'=>$offers];
    }
    public static function offer($id) { global $wpdb; return $wpdb->get_row($wpdb->prepare('SELECT * FROM '.self::table('offers').' WHERE id=%s',$id),ARRAY_A); }
    public static function pending($id) {
        global $wpdb; return $wpdb->get_row($wpdb->prepare('SELECT * FROM '.self::table('offers')." WHERE session_id=%s AND status IN ('queued','viewed') AND expires_at>%d ORDER BY created_at DESC LIMIT 1",$id,time()),ARRAY_A);
    }
    public static function forget($id) {
        global $wpdb;
        foreach (['events','offers'] as $name) { $wpdb->delete(self::table($name),['session_id'=>$id]); }
        $wpdb->delete(self::table('sessions'),['id'=>$id]);
    }
    public static function cleanup() {
        global $wpdb; $days=VST_Live_Shopping::settings()['retention_days']; $cutoff=time()-$days*DAY_IN_SECONDS;
        // Sessions are bounded by last activity. Associated rows are removed with the session.
        $s=self::table('sessions');
        $wpdb->query($wpdb->prepare('DELETE FROM '.self::table('events').' WHERE at<%d',$cutoff));
        $wpdb->query($wpdb->prepare('DELETE FROM '.self::table('offers').' WHERE created_at<%d',$cutoff));
        foreach (['events','offers'] as $name) { $t=self::table($name); $wpdb->query($wpdb->prepare("DELETE child FROM $t child LEFT JOIN $s parent ON parent.id=child.session_id WHERE parent.id IS NULL OR parent.last_seen<%d",$cutoff)); }
        $wpdb->query($wpdb->prepare("DELETE FROM $s WHERE last_seen<%d",$cutoff));
        $wpdb->query($wpdb->prepare('UPDATE '.self::table('offers')." SET status='expired' WHERE status IN ('queued','viewed') AND expires_at<=%d",time()));
    }
    /** Aynı oturum heartbeat / kupon / admin teklifi yarışlarını seri hale getirir. */
    public static function locked($id, $callback) {
        global $wpdb; $name='vst_live_'.substr(hash('sha256',self::table('sessions').$id),0,48);
        if ((int)$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 2)',$name))!==1) { throw new RuntimeException('Oturum güncelleniyor; lütfen tekrar deneyin.'); }
        try { return $callback(); } finally { $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)',$name)); }
    }
}
