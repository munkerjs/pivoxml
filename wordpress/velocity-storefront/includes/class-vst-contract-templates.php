<?php
/** Özel sözleşme şablonları. Herkese açık sayfalar yalnız bir kerelik geçişte okunur. */
if (!defined('ABSPATH'))exit;
class VST_Contract_Templates {
    const OPTION='vst_contract_templates';
    public static function all() {
        $saved=get_option(self::OPTION,null);
        if(is_array($saved))return $saved;
        $engine=new VST_Contracts();$templates=[];
        foreach($engine->docs() as $key=>$doc){
            $page=get_page_by_path($doc['slug']);$content='';$origin='Varsayılan şablon';
            if($page instanceof WP_Post){
                if(self::has_tokens($page->post_content)){$content=$page->post_content;$origin='Mevcut sayfadan ilk aktarım';}
                else foreach(wp_get_post_revisions($page->ID,['posts_per_page'=>50,'order'=>'DESC','orderby'=>'date ID']) as $revision){
                    if(self::has_tokens($revision->post_content)){$content=$revision->post_content;$origin='Sayfanın eski sürümünden ilk aktarım ('.$revision->post_date.')';break;}
                }
            }
            if($content==='')$content=$engine->default_doc($doc['slug']);
            $templates[$key]=['content'=>wp_kses_post($content),'origin'=>$origin,'updated_at'=>time(),'version'=>hash('sha256',wp_kses_post($content))];
        }
        // Yarışan ilk istekler daha önce kaydedilen özel şablonu ezmez.
        add_option(self::OPTION,$templates,'','no');
        return get_option(self::OPTION,$templates);
    }
    private static function has_tokens($content){return (bool)preg_match('/{{\s*[a-z][a-z0-9_]*\s*}}/',$content);}
    public static function get($slug){
        foreach((new VST_Contracts())->docs() as $key=>$doc)if($doc['slug']===$slug){$all=self::all();return $all[$key]['content']??(new VST_Contracts())->default_doc($slug);}
        return '';
    }
    public static function validate($content){
        if(!is_string($content) || strlen($content)>200000)throw new InvalidArgumentException('Şablon en fazla 200 KB olabilir.');
        $content=wp_kses_post($content);
        if(trim(wp_strip_all_tags($content))==='')throw new InvalidArgumentException('Sözleşme metni boş bırakılamaz.');
        preg_match_all('/{{\s*([^{}]+?)\s*}}/',$content,$matches);
        foreach($matches[1] as $key)if(!in_array(trim($key),self::keys(),true))throw new InvalidArgumentException('Tanımsız değişken: '.trim($key));
        return $content;
    }
    public static function keys(){return ['ara_toplam','bugunun_tarihi','fatura_adres_1','fatura_adres_2','fatura_adi','fatura_eposta','fatura_il','fatura_ilce','fatura_posta_kodu','fatura_sehir','fatura_sirket','fatura_soyadi','fatura_telefon','fatura_ulke','hezarfen_bireysel_tc','hezarfen_kurumsal_vergi_daire','hezarfen_kurumsal_vergi_no','indirim_toplami','kargo_ucreti','odeme_yontemi','satici_adres','satici_cagri_merkezi','satici_eposta','satici_iade_kargo','satici_mersis','satici_telefon','satici_unvan','satici_vergi_dairesi','satici_vergi_no','satici_web','siparis_no','siparis_saati','siparis_tarihi','site_adi','site_url','su_an','teslimat_adres_1','teslimat_adres_2','teslimat_adi','teslimat_il','teslimat_ilce','teslimat_posta_kodu','teslimat_sehir','teslimat_sirket','teslimat_soyadi','teslimat_ulke','toplam_tutar','toplam_vergi_tutar','urunler','urun_tablosu'];}
    public static function hooks(){
        add_action('admin_init',[self::class,'all']);
        add_action('admin_menu',function(){add_submenu_page('velocity','Sözleşmeler','Sözleşmeler','manage_woocommerce','velocity-contracts',[self::class,'screen']);},20);
        add_action('admin_post_vst_save_contracts',[self::class,'save']);
    }
    public static function save(){
        if(!current_user_can('manage_woocommerce'))wp_die('Bu işlem için yetkiniz yok.',403);
        check_admin_referer('vst_save_contracts');
        $all=self::all();
        if(!isset($_POST['revision']) || !hash_equals(hash('sha256',wp_json_encode($all)),sanitize_text_field(wp_unslash($_POST['revision']))))wp_die('Şablon başka bir pencerede değişmiş. Sayfayı yenileyip tekrar deneyin.');
        $input=isset($_POST['templates']) && is_array($_POST['templates'])?wp_unslash($_POST['templates']):[];
        try{
            foreach((new VST_Contracts())->docs() as $key=>$doc){$content=self::validate($input[$key]??'');$all[$key]=['content'=>$content,'origin'=>'Velocity editöründe kaydedildi','updated_at'=>time(),'version'=>hash('sha256',$content)];}
        }catch(InvalidArgumentException $e){wp_die(esc_html($e->getMessage()).' Tarayıcının geri düğmesiyle metninize dönün.');}
        update_option(self::OPTION,$all,false);
        wp_safe_redirect(admin_url('admin.php?page=velocity-contracts&saved=1'));exit;
    }
    public static function screen(){
        if(!current_user_can('manage_woocommerce'))return;
        $all=self::all();
        echo '<div class="wrap"><h1>Sözleşmeler</h1><p>Ödeme ekranı ve yeni siparişlerin e-posta ekleri bu özel şablonları kullanır. Herkese açık sayfaları değiştirmek bu metinleri etkilemez.</p>';
        if(isset($_GET['saved']))echo '<div class="notice notice-success"><p>Şablonlar kaydedildi. Önceki siparişlerin sözleşmeleri değişmedi.</p></div>';
        echo '<div class="notice notice-info"><p>İlk aktarım kaynağını ve firma bilgilerini kontrol edin. Şablonlar güncellemeden sonraki siparişlere uygulanır; eski siparişler için geçmişe dönük belge oluşturulmaz.</p></div>';
        echo '<form method="post" action="'.esc_url(admin_url('admin-post.php')).'"><input type="hidden" name="action" value="vst_save_contracts">';
        wp_nonce_field('vst_save_contracts');
        echo '<input type="hidden" name="revision" value="'.esc_attr(hash('sha256',wp_json_encode($all))).'">';
        foreach((new VST_Contracts())->docs() as $key=>$doc){
            echo '<h2>'.esc_html($doc['title']).'</h2><p>Kaynak: '.esc_html($all[$key]['origin']??'Özel şablon').'</p>';
            wp_editor($all[$key]['content']??'', 'vst_contract_'.$key,['textarea_name'=>'templates['.$key.']','textarea_rows'=>18,'media_buttons'=>false]);
        }
        echo '<details style="margin-top:20px"><summary>Kullanılabilir değişkenler</summary><p>Bu kodları metne ekleyebilirsiniz. Sipariş numarası sipariş oluştuktan sonra dolar. Firma değişkenleri Velocity mağaza ayarlarından alınır.</p><p>';
        foreach(self::keys() as $key)echo '<code style="display:inline-block;margin:4px">'.esc_html('{{'.$key.'}}').'</code> ';
        echo '</p></details>';submit_button('Şablonları kaydet');echo '</form></div>';
    }
}
