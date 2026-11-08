<?php
/**
 * Tema ayarları: şema + varsayılanlar + temizleme (SAF; birim testli). Ayarlar `pa_settings` seçeneğinde iç içe dizi
 * olarak durur; yollar noktalıdır ("tokens.primary"). Tek temizleme merkezi burasıdır: yönetim ekranı, eklentinin
 * `PUT /pivoaffiliate/settings` ucu ve Mağaza Kurucu paketi aynı fonksiyondan (pa_settings_apply) geçer.
 * Metin geçersiz kılmaları `texts.<anahtar>` yoludur (anahtar dil paketinde olmalı; boş = varsayılana dön).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Ana sayfa düzenleri (Mağaza Kurucu "Tasarım" adımı da bunları gösterir). */
function pa_home_layouts(): array {
	return array(
		'editorial' => 'Dergi: büyük öne çıkan inceleme + yan liste',
		'grid'      => 'Izgara: eşit kartlar',
		'compact'   => 'Sade: liste görünümü',
	);
}

/**
 * Ana sayfa bölümleri (anahtar → panel etiketi). `home.sections` görünen bölümleri SIRAYLA tutar ("hero,cats,…");
 * listede olmayan bölüm gizlidir. Mağaza Kurucu paketi de aynı anahtarları kullanabilir.
 */
function pa_home_sections(): array {
	return array(
		'hero'     => 'Hero (büyük görsel ya da ürün vitrini + yan kutular)',
		'cats'     => 'Kategori şeridi',
		'featured' => 'Öne çıkan incelemeler',
		'tabs'     => 'Sekmeli ürün listesi (en yeni / öne çıkan / kategoriler)',
		'banners'  => 'Banner kutuları',
		'latest'   => 'Son incelemeler',
		'brands'   => 'Marka şeridi',
		'posts'    => 'Blog yazıları',
		'content'  => 'Statik ana sayfa içeriği',
		'trust'    => 'Bilgi şeridi (özgün inceleme, açık bildirim …)',
	);
}

/**
 * Sıra alanı: "a,b,c" ya da dizi → bilinen, tekil anahtarlar (sıra korunur) virgülle. Bilinmeyen anahtar atlanır;
 * dizi/metin dışı girdi geçersizdir. Boş liste geçerli (hepsi gizli).
 */
function pa_sanitize_order( array $f, $v ): array {
	if ( is_string( $v ) ) {
		$v = explode( ',', $v );
	}
	if ( ! is_array( $v ) ) {
		return array( false, null );
	}
	$known = array_map( 'strval', array_keys( $f['options'] ?? array() ) );
	$out   = array();
	foreach ( $v as $k ) {
		$k = is_scalar( $k ) ? strtolower( trim( (string) $k ) ) : '';
		if ( in_array( $k, $known, true ) && ! in_array( $k, $out, true ) ) {
			$out[] = $k;
		}
	}
	return array( true, implode( ',', $out ) );
}

/** Görünen ana sayfa bölümleri (sıralı). */
function pa_home_section_list( $value ): array {
	list( , $clean ) = pa_sanitize_order( array( 'options' => pa_home_sections() ), is_string( $value ) || is_array( $value ) ? $value : '' );
	return '' === (string) $clean ? array() : explode( ',', (string) $clean );
}

/** Ürün sayfası bölümleri (anahtar → panel etiketi); `product.sections` sıra + görünürlük. */
function pa_product_sections(): array {
	return array(
		'highlights' => 'Kullanıcılar ne diyor (yorum özeti)',
		'pros-cons'  => 'Artılar / eksiler',
		'review'     => 'Detaylı inceleme',
		'compare'    => 'Karşılaştırma tablosu',
		'specs'      => 'Teknik özellikler',
		'videos'     => 'Videolar',
		'offers'     => 'Nereden alınır (çok platform)',
		'faq'        => 'Sık sorulan sorular',
	);
}

/**
 * Reklam alanları (anahtar → panel etiketi). Kod alanı yolu `ads.slot_<anahtar>`. Alan boşsa o noktada hiçbir şey basılmaz.
 */
function pa_ad_slots(): array {
	return array(
		'header'          => 'Header altı (tüm sayfalar)',
		'home_top'        => 'Ana sayfa: giriş vitrininin altı',
		'home_middle'     => 'Ana sayfa: bölümler arası (kaçıncı bölümden sonra: aşağıda)',
		'home_bottom'     => 'Ana sayfa: son bölümden sonra',
		'list_top'        => 'Kategori / arama: liste üstü',
		'list_infeed'     => 'Kategori / arama: kartların arasında (her N kartta)',
		'list_bottom'     => 'Kategori / arama: sayfalamanın altı',
		'product_top'     => 'İnceleme sayfası: üst bölümün (görseller + karar) altı',
		'product_content' => 'İnceleme sayfası: detaylı inceleme metninin içi (N. paragraftan sonra)',
		'product_bottom'  => 'İnceleme sayfası: benzer ürünlerden önce',
		'post_top'        => 'Blog yazısı: başlığın altı',
		'post_content'    => 'Blog yazısı: metnin içi (N. paragraftan sonra, isteğe bağlı tekrarlı)',
		'post_bottom'     => 'Blog yazısı: yazının sonu',
		'sidebar'         => 'Kenar çubuğu (blog + inceleme sayfası; yapışkan)',
		'footer'          => 'Footer üstü (tüm sayfalar)',
	);
}

/**
 * Ayar şeması: bölüm → { title, description?, kind?, fields }. Alan: path, type (text|textarea|code|color|number|toggle|select|
 * order|stamp), label, (help|placeholder|options|min|max|max_len|pattern|lang). `kind`: texts (metin geçersiz kılmaları),
 * cache (panelde "Önbelleği temizle" → `cache.flush` damgası), backup (panelde dışa/içe aktarma; alanı yok).
 */
function pa_settings_schema(): array {
	$o = static function ( array $pairs ): array {
		$out = array();
		foreach ( $pairs as $v => $l ) {
			$out[] = array( 'value' => (string) $v, 'label' => $l );
		}
		return $out;
	};
	$layouts = $o( pa_home_layouts() );
	$ads     = array();
	foreach ( pa_ad_slots() as $k => $l ) {
		$ads[] = array( 'path' => 'ads.slot_' . $k, 'type' => 'code', 'lang' => 'html', 'label' => $l, 'max_len' => 8000, 'placeholder' => '<ins class="adsbygoogle" …></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script>' );
	}
	return array(
		'general'     => array(
			'title'  => 'Genel',
			'fields' => array(
				array( 'path' => 'lang', 'type' => 'select', 'label' => 'Tema dili', 'options' => $o( array( 'auto' => 'WordPress dili', 'tr' => 'Türkçe', 'en' => 'English' ) ) ),
				array( 'path' => 'disclosure.amazon', 'type' => 'toggle', 'label' => 'Footer\'da Amazon Ortaklık cümlesi (Amazon ürünü yayınlıyorsanız zorunlu)' ),
			),
		),
		'store'       => array(
			'title'       => 'Mağaza bilgileri',
			'description' => 'Footer\'daki iletişim sütununda ve arama motorlarına verilen kuruluş bilgisinde (Organization) kullanılır. Boş alan gösterilmez.',
			'fields'      => array(
				array( 'path' => 'store.name', 'type' => 'text', 'label' => 'Yayıncı / işletme adı (boş = site adı)', 'max_len' => 120 ),
				array( 'path' => 'store.email', 'type' => 'text', 'label' => 'İletişim e-postası', 'max_len' => 120, 'pattern' => '^[^@\s]+@[^@\s]+\.[^@\s]+$' ),
				array( 'path' => 'store.phone', 'type' => 'text', 'label' => 'Telefon', 'max_len' => 40 ),
				array( 'path' => 'store.address', 'type' => 'textarea', 'label' => 'Adres', 'max_len' => 300 ),
				array( 'path' => 'store.logo', 'type' => 'text', 'label' => 'Logo adresi (https; boş = WordPress\'teki site logosu)', 'max_len' => 500, 'pattern' => '^https://' ),
			),
		),
		'design'      => array(
			'title'       => 'Marka renkleri',
			'description' => 'Renkler sitenin her yerinde belirteç (CSS değişkeni) olarak kullanılır.',
			'fields'      => array(
				array( 'path' => 'tokens.accent', 'type' => 'color', 'label' => 'Marka rengi (kategori çubuğu, düğmeler, bağlantılar)' ),
				array( 'path' => 'tokens.primary', 'type' => 'color', 'label' => 'İkincil renk (vurgular)' ),
				array( 'path' => 'tokens.dark', 'type' => 'color', 'label' => 'Koyu renk (arama düğmesi, rozetler, sayı hapı)' ),
				array( 'path' => 'tokens.text', 'type' => 'color', 'label' => 'Metin rengi' ),
				array( 'path' => 'tokens.surface', 'type' => 'color', 'label' => 'Açık zemin (bant ve kutu arka planları)' ),
				array( 'path' => 'tokens.navbar', 'type' => 'select', 'label' => 'Kategori çubuğunun rengi', 'options' => $o( array( 'accent' => 'Marka rengi', 'primary' => 'İkincil renk', 'dark' => 'Koyu renk' ) ) ),
				array( 'path' => 'tokens.radius', 'type' => 'number', 'label' => 'Köşe yuvarlaklığı (px)', 'min' => 0, 'max' => 24 ),
				array( 'path' => 'tokens.font', 'type' => 'select', 'label' => 'Yazı tipi', 'options' => $o( array( 'inter' => 'Inter (yerel dosya)', 'system' => 'Sistem yazı tipi (en hızlı)' ) ) ),
				array( 'path' => 'tokens.tints', 'type' => 'toggle', 'label' => 'Vitrin kutularında pastel zeminler (kapalı = açık gri)' ),
			),
		),
		'header'      => array(
			'title'  => 'Header',
			'fields' => array(
				array( 'path' => 'header.topbar', 'type' => 'text', 'label' => 'Üst çubuk metni (boş = popüler kategoriler; vaat/indirim yazmayın)', 'max_len' => 160 ),
				array( 'path' => 'header.topbar_on', 'type' => 'toggle', 'label' => 'Üst çubuğu göster (masaüstü)' ),
				array( 'path' => 'header.logo_height', 'type' => 'number', 'label' => 'Logo yüksekliği (px)', 'min' => 24, 'max' => 90 ),
				array( 'path' => 'header.icons', 'type' => 'toggle', 'label' => 'Sağda ikonlu Blog / Kategoriler bağlantıları' ),
				array( 'path' => 'header.all_cats', 'type' => 'toggle', 'label' => '"Tüm Kategoriler" açılır menüsü' ),
				array( 'path' => 'header.cats_depth', 'type' => 'number', 'label' => 'Kategori menüsünde üst kategori başına alt kategori sayısı', 'min' => 0, 'max' => 20 ),
				array( 'path' => 'header.blog_link', 'type' => 'toggle', 'label' => 'Blog bağlantıları' ),
				array( 'path' => 'header.sticky', 'type' => 'toggle', 'label' => 'Kaydırırken header üstte sabit kalsın' ),
			),
		),
		'footer'      => array(
			'title'  => 'Footer',
			'fields' => array(
				array( 'path' => 'footer.about', 'type' => 'textarea', 'label' => 'Tanıtım metni (boş = site sloganı)' ),
				array( 'path' => 'footer.cta', 'type' => 'toggle', 'label' => 'Üstte arama şeridi ("Aradığınız ürünü bulun")' ),
				array( 'path' => 'footer.categories', 'type' => 'toggle', 'label' => 'Kategoriler sütunu' ),
				array( 'path' => 'footer.contact', 'type' => 'toggle', 'label' => 'İletişim sütunu (Mağaza bilgilerinden)' ),
				array( 'path' => 'footer.copyright', 'type' => 'text', 'label' => 'Telif satırı (boş = dil paketindeki metin; {yil} {site} kullanılabilir)', 'max_len' => 200 ),
				array( 'path' => 'footer.facebook', 'type' => 'text', 'label' => 'Facebook adresi', 'max_len' => 300, 'pattern' => '^https://' ),
				array( 'path' => 'footer.instagram', 'type' => 'text', 'label' => 'Instagram adresi', 'max_len' => 300, 'pattern' => '^https://' ),
				array( 'path' => 'footer.x', 'type' => 'text', 'label' => 'X (Twitter) adresi', 'max_len' => 300, 'pattern' => '^https://' ),
				array( 'path' => 'footer.youtube', 'type' => 'text', 'label' => 'YouTube adresi', 'max_len' => 300, 'pattern' => '^https://' ),
				array( 'path' => 'footer.pinterest', 'type' => 'text', 'label' => 'Pinterest adresi', 'max_len' => 300, 'pattern' => '^https://' ),
				array( 'path' => 'footer.tiktok', 'type' => 'text', 'label' => 'TikTok adresi', 'max_len' => 300, 'pattern' => '^https://' ),
			),
		),
		'home'        => array(
			'title'  => 'Ana sayfa',
			'fields' => array(
				array( 'path' => 'home.sections', 'type' => 'order', 'label' => 'Bölümler (sıra + görünürlük)', 'options' => pa_home_sections() ),
				array( 'path' => 'home.layout', 'type' => 'select', 'label' => 'Öne çıkan incelemeler düzeni', 'options' => $layouts ),
				array( 'path' => 'home.hero_title', 'type' => 'text', 'label' => 'Hero başlığı — sayfanın H1\'i (boş = site adı)' ),
				array( 'path' => 'home.hero_text', 'type' => 'textarea', 'label' => 'Hero metni (boş = site sloganı)' ),
				array( 'path' => 'home.hero_image', 'type' => 'text', 'label' => 'Hero görsel adresi (https; boş = öne çıkan ürünlerin kolajı)', 'max_len' => 500 ),
				array( 'path' => 'home.hero_button', 'type' => 'text', 'label' => 'Hero düğme metni (boş = dil paketindeki metin)', 'max_len' => 60 ),
				array( 'path' => 'home.hero_url', 'type' => 'text', 'label' => 'Hero düğme adresi (boş = ürünler sayfası)', 'max_len' => 500 ),
				array( 'path' => 'home.hero_slides', 'type' => 'number', 'label' => 'Vitrindeki ürün sayısı', 'min' => 1, 'max' => 8 ),
				array( 'path' => 'home.hero_autoplay', 'type' => 'toggle', 'label' => 'Vitrin kendiliğinden kaysın (yalnız ekrandayken)' ),
				array( 'path' => 'home.tabs', 'type' => 'number', 'label' => 'Sekmeli listede kategori sekmesi sayısı', 'min' => 0, 'max' => 6 ),
				array( 'path' => 'home.tab_items', 'type' => 'number', 'label' => 'Sekme başına ürün', 'min' => 4, 'max' => 12 ),
				array( 'path' => 'home.brands', 'type' => 'number', 'label' => 'Marka şeridinde marka sayısı', 'min' => 0, 'max' => 30 ),
				array( 'path' => 'home.featured', 'type' => 'number', 'label' => 'Öne çıkan inceleme sayısı', 'min' => 0, 'max' => 12 ),
				array( 'path' => 'home.categories', 'type' => 'number', 'label' => 'Kategori kutusu sayısı (0 = gizli)', 'min' => 0, 'max' => 24 ),
				array( 'path' => 'home.latest', 'type' => 'number', 'label' => 'Son incelemeler sayısı', 'min' => 0, 'max' => 48 ),
				array( 'path' => 'home.posts', 'type' => 'number', 'label' => 'Blog yazısı sayısı (0 = gizli)', 'min' => 0, 'max' => 12 ),
				array( 'path' => 'home.banner1_title', 'type' => 'text', 'label' => 'Banner 1 başlığı (boş = gizli)', 'max_len' => 120 ),
				array( 'path' => 'home.banner1_text', 'type' => 'text', 'label' => 'Banner 1 metni', 'max_len' => 200 ),
				array( 'path' => 'home.banner1_url', 'type' => 'text', 'label' => 'Banner 1 bağlantısı', 'max_len' => 500 ),
				array( 'path' => 'home.banner1_image', 'type' => 'text', 'label' => 'Banner 1 görsel adresi (https)', 'max_len' => 500 ),
				array( 'path' => 'home.banner2_title', 'type' => 'text', 'label' => 'Banner 2 başlığı (boş = gizli)', 'max_len' => 120 ),
				array( 'path' => 'home.banner2_text', 'type' => 'text', 'label' => 'Banner 2 metni', 'max_len' => 200 ),
				array( 'path' => 'home.banner2_url', 'type' => 'text', 'label' => 'Banner 2 bağlantısı', 'max_len' => 500 ),
				array( 'path' => 'home.banner2_image', 'type' => 'text', 'label' => 'Banner 2 görsel adresi (https)', 'max_len' => 500 ),
				array( 'path' => 'home.banner3_title', 'type' => 'text', 'label' => 'Banner 3 başlığı (boş = gizli)', 'max_len' => 120 ),
				array( 'path' => 'home.banner3_text', 'type' => 'text', 'label' => 'Banner 3 metni', 'max_len' => 200 ),
				array( 'path' => 'home.banner3_url', 'type' => 'text', 'label' => 'Banner 3 bağlantısı', 'max_len' => 500 ),
				array( 'path' => 'home.banner3_image', 'type' => 'text', 'label' => 'Banner 3 görsel adresi (https)', 'max_len' => 500 ),
			),
		),
		'cards'       => array(
			'title'       => 'Ürün kartı ve listeler',
			'description' => 'Ana sayfa, kategori, arama ve benzer ürün kartlarının görünümü ile liste sayfaları.',
			'fields'      => array(
				array( 'path' => 'cards.style', 'type' => 'select', 'label' => 'Kart stili', 'options' => $o( array( 'border' => 'Çerçeveli', 'shadow' => 'Gölgeli', 'flat' => 'Düz (zeminli)', 'minimal' => 'Sade (çerçevesiz)' ) ) ),
				array( 'path' => 'cards.ratio', 'type' => 'select', 'label' => 'Görsel oranı', 'options' => $o( array( '1-1' => 'Kare (1:1)', '4-3' => 'Yatay (4:3)', '3-4' => 'Dikey (3:4)' ) ) ),
				array( 'path' => 'cards.fit', 'type' => 'select', 'label' => 'Görsel yerleşimi', 'options' => $o( array( 'contain' => 'Sığdır (ürünün tamamı görünür)', 'cover' => 'Doldur (kenarlardan kırpılır)' ) ) ),
				array( 'path' => 'cards.media_bg', 'type' => 'select', 'label' => 'Görsel zemini', 'options' => $o( array( 'white' => 'Beyaz', 'gray' => 'Açık gri' ) ) ),
				array( 'path' => 'cards.hover', 'type' => 'select', 'label' => 'Üzerine gelince', 'options' => $o( array( 'lift' => 'Gölge', 'zoom' => 'Görsel yakınlaşır', 'none' => 'Efekt yok' ) ) ),
				array( 'path' => 'cards.button', 'type' => 'select', 'label' => '"İncelemeyi oku" düğmesi', 'options' => $o( array( 'outline' => 'Çerçeveli', 'solid' => 'Dolu', 'link' => 'Bağlantı', 'none' => 'Gizli (tüm kart tıklanır)' ) ) ),
				array( 'path' => 'cards.title_lines', 'type' => 'number', 'label' => 'Başlık en çok kaç satır', 'min' => 1, 'max' => 4 ),
				array( 'path' => 'cards.verdict', 'type' => 'toggle', 'label' => 'Kısa kararı göster' ),
				array( 'path' => 'cards.text_lines', 'type' => 'number', 'label' => 'Kısa karar en çok kaç satır', 'min' => 1, 'max' => 5 ),
				array( 'path' => 'cards.category', 'type' => 'toggle', 'label' => 'Kategori adını göster' ),
				array( 'path' => 'cards.brand', 'type' => 'toggle', 'label' => 'Markayı göster' ),
				array( 'path' => 'cards.platform', 'type' => 'toggle', 'label' => 'Platform rozeti (Amazon, Etsy …)' ),
				array( 'path' => 'cards.buy', 'type' => 'toggle', 'label' => 'Platform bağlantısı ("Amazon\'da gör")' ),
				array( 'path' => 'cards.cols', 'type' => 'select', 'label' => 'Masaüstünde sütun sayısı', 'options' => $o( array( '3' => '3', '4' => '4', '5' => '5' ) ) ),
				array( 'path' => 'cards.cols_mobile', 'type' => 'select', 'label' => 'Mobilde sütun sayısı', 'options' => $o( array( '1' => '1', '2' => '2' ) ) ),
				array( 'path' => 'archive.per_page', 'type' => 'number', 'label' => 'Liste sayfası başına inceleme', 'min' => 6, 'max' => 60 ),
				array( 'path' => 'archive.view', 'type' => 'select', 'label' => 'Varsayılan görünüm', 'options' => $o( array( 'grid' => 'Izgara', 'list' => 'Liste' ) ) ),
				array( 'path' => 'archive.sidebar', 'type' => 'toggle', 'label' => 'Süzgeç kenar çubuğu (alt kategori, marka, platform)' ),
				array( 'path' => 'archive.sidebar_side', 'type' => 'select', 'label' => 'Süzgeç tarafı', 'options' => $o( array( 'left' => 'Sol', 'right' => 'Sağ' ) ) ),
				array( 'path' => 'archive.band', 'type' => 'toggle', 'label' => 'Renkli başlık bandı (kategori adı + inceleme sayısı)' ),
				array( 'path' => 'archive.circles', 'type' => 'toggle', 'label' => 'Yuvarlak alt kategori şeridi' ),
				array( 'path' => 'archive.directory', 'type' => 'toggle', 'label' => 'Ürünler sayfasının başında tüm kategoriler dizini' ),
			),
		),
		'product'     => array(
			'title'  => 'Ürün sayfası',
			'fields' => array(
				array( 'path' => 'product.sections', 'type' => 'order', 'label' => 'Bölümler (sıra + görünürlük; verisi olmayan bölüm zaten görünmez)', 'options' => pa_product_sections() ),
				array( 'path' => 'product.gallery_side', 'type' => 'select', 'label' => 'Görseller hangi tarafta', 'options' => $o( array( 'left' => 'Sol', 'right' => 'Sağ' ) ) ),
				array( 'path' => 'product.breadcrumbs', 'type' => 'toggle', 'label' => 'Üstte konum yolu (Ana sayfa / Kategori / Ürün)' ),
				array( 'path' => 'product.best_for', 'type' => 'toggle', 'label' => '"Kimler için" çiplerini göster' ),
				array( 'path' => 'product.sidebar', 'type' => 'toggle', 'label' => 'Sağ kenar çubuğu ("Bu sayfada" + son incelemeler)' ),
				array( 'path' => 'product.compare', 'type' => 'toggle', 'label' => 'Benzer ürünlerle karşılaştırma tablosu' ),
				array( 'path' => 'product.related', 'type' => 'number', 'label' => 'Benzer ürün sayısı (0 = gizli)', 'min' => 0, 'max' => 12 ),
				array( 'path' => 'product.videos', 'type' => 'toggle', 'label' => 'Ürün videolarını göster' ),
				array( 'path' => 'product.video_autoplay', 'type' => 'toggle', 'label' => 'İlk video görünür olunca sessiz otomatik oynasın (hareket azaltma tercihinde oynamaz)' ),
				array( 'path' => 'product.updated', 'type' => 'toggle', 'label' => 'Son güncelleme tarihini göster' ),
				array( 'path' => 'product.sticky', 'type' => 'toggle', 'label' => 'Mobilde altta sabit platform çubuğu' ),
			),
		),
		'blog'        => array(
			'title'  => 'Blog',
			'fields' => array(
				array( 'path' => 'blog.sidebar', 'type' => 'toggle', 'label' => 'Yazılarda sağ kenar çubuğu' ),
				array( 'path' => 'blog.products', 'type' => 'toggle', 'label' => '"Bu yazıdaki ürünler" kutusu (yazıda geçen incelemeler: başta şerit + kenar çubuğunda liste)' ),
				array( 'path' => 'blog.toc', 'type' => 'toggle', 'label' => 'İçindekiler (3+ ara başlıkta)' ),
				array( 'path' => 'blog.reading_time', 'type' => 'toggle', 'label' => 'Okuma süresi' ),
				array( 'path' => 'blog.frame', 'type' => 'toggle', 'label' => 'Öne çıkan görsel çerçeveli (sekmeli köşe)' ),
				array( 'path' => 'blog.pin_button', 'type' => 'toggle', 'label' => 'Yazı sonunda “Pinterest\'e kaydet” düğmesi' ),
				array( 'path' => 'blog.related', 'type' => 'number', 'label' => '"İlginizi çekebilir" yazı sayısı (0 = gizli)', 'min' => 0, 'max' => 9 ),
			),
		),
		'ads'         => array(
			'title'       => 'Reklam (Google AdSense)',
			'description' => 'Yayıncı kimliğini girin; otomatik reklamları açın ve/veya aşağıdaki noktalara AdSense reklam birimi kodunu (tercihen duyarlı birim: data-ad-format="auto") yapıştırın. Google kurallarına göre kurgulandı: etiket yalnız "Reklamlar", reklamlar menü / düğme / ortaklık bağlantılarına bitişik değil, liste içi reklam ürün kartına benzemez (tam genişlik ayrı satır), sayfa başına reklam sınırlı (mobilde yoğunluk %30 altında), içeriği az sayfada reklam yok; pop-up, yenileme, büyük yapışkan reklam yok. Alanlara önceden yer ayrılır (düzen kaymaz), reklamlar ekrana yaklaşınca yüklenir.',
			'fields'      => array_merge(
				array(
					array( 'path' => 'ads.enabled', 'type' => 'toggle', 'label' => 'Reklamlar açık' ),
					array( 'path' => 'ads.client', 'type' => 'text', 'label' => 'AdSense yayıncı kimliği', 'placeholder' => 'ca-pub-1234567890123456', 'max_len' => 40, 'pattern' => '^ca-pub-[0-9]{10,20}$' ),
					array( 'path' => 'ads.auto', 'type' => 'toggle', 'label' => 'Otomatik reklamlar (Auto ads) — yerleşimi Google seçer' ),
					array( 'path' => 'ads.lazy', 'type' => 'toggle', 'label' => 'Gecikmeli yükleme: reklam betiği ilk etkileşimde / alan ekrana yaklaşınca (önerilir)' ),
					array( 'path' => 'ads.label', 'type' => 'toggle', 'label' => 'Alanların üstünde küçük "Reklam" etiketi' ),
					array( 'path' => 'ads.hide_admin', 'type' => 'toggle', 'label' => 'Yöneticiler (giriş yapmış) reklam görmesin — yanlışlıkla tıklamayı önler' ),
					array( 'path' => 'ads.on_home', 'type' => 'toggle', 'label' => 'Ana sayfada' ),
					array( 'path' => 'ads.on_list', 'type' => 'toggle', 'label' => 'Kategori / arama sayfalarında' ),
					array( 'path' => 'ads.on_product', 'type' => 'toggle', 'label' => 'İnceleme (ürün) sayfalarında' ),
					array( 'path' => 'ads.on_post', 'type' => 'toggle', 'label' => 'Blog yazılarında' ),
					array( 'path' => 'ads.on_page', 'type' => 'toggle', 'label' => 'Sayfalarda (Hakkımızda, yasal sayfalar …)' ),
					array( 'path' => 'ads.max', 'type' => 'number', 'label' => 'Sayfa başına en çok elle yerleştirilen reklam (otomatik reklamlar hariç)', 'min' => 1, 'max' => 10 ),
					array( 'path' => 'ads.reserve', 'type' => 'number', 'label' => 'Ayrılan yükseklik — masaüstü (px)', 'min' => 0, 'max' => 600 ),
					array( 'path' => 'ads.reserve_mobile', 'type' => 'number', 'label' => 'Ayrılan yükseklik — mobil (px)', 'min' => 0, 'max' => 600 ),
					array( 'path' => 'ads.home_after', 'type' => 'number', 'label' => 'Ana sayfa bölüm arası reklam: kaçıncı bölümden sonra', 'min' => 1, 'max' => 10 ),
					array( 'path' => 'ads.infeed_every', 'type' => 'number', 'label' => 'Listelerde kaç kartta bir reklam', 'min' => 4, 'max' => 24 ),
					array( 'path' => 'ads.paragraph', 'type' => 'number', 'label' => 'Metin içi reklam: kaçıncı paragraftan sonra', 'min' => 1, 'max' => 12 ),
					array( 'path' => 'ads.repeat', 'type' => 'number', 'label' => 'Metin içi reklam tekrarı: her kaç paragrafta bir (0 = tek)', 'min' => 0, 'max' => 20 ),
					array( 'path' => 'ads.min_words', 'type' => 'number', 'label' => 'Metin içi reklam için en az kelime (kısa yazıda metin içi reklam basılmaz)', 'min' => 0, 'max' => 3000 ),
					array( 'path' => 'ads.ads_txt', 'type' => 'textarea', 'label' => 'ads.txt içeriği (site kökünde /ads.txt olarak yayınlanır; sunucuda dosya varsa o geçerlidir)', 'max_len' => 4000, 'placeholder' => 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0' ),
				),
				$ads
			),
		),
		'measure'     => array(
			'title'       => 'Ölçüm',
			'description' => 'Kimlikleri girin; kodları tema doğru yere ekler. Boş alan eklenmez.',
			'fields'      => array(
				array( 'path' => 'measure.ga4', 'type' => 'text', 'label' => 'Google Analytics 4 ölçüm kimliği', 'placeholder' => 'G-XXXXXXXXXX', 'max_len' => 20, 'pattern' => '^G-[A-Z0-9]{4,16}$' ),
				array( 'path' => 'measure.gtm', 'type' => 'text', 'label' => 'Google Tag Manager kapsayıcı kimliği', 'placeholder' => 'GTM-XXXXXXX', 'max_len' => 20, 'pattern' => '^GTM-[A-Z0-9]{4,12}$' ),
				array( 'path' => 'measure.clarity', 'type' => 'text', 'label' => 'Microsoft Clarity proje kimliği', 'max_len' => 20, 'pattern' => '^[a-z0-9]{6,16}$' ),
				array( 'path' => 'measure.meta_pixel', 'type' => 'text', 'label' => 'Meta (Facebook) Pixel kimliği', 'max_len' => 24, 'pattern' => '^[0-9]{6,24}$' ),
				array( 'path' => 'measure.gsc', 'type' => 'text', 'label' => 'Google Search Console doğrulama kodu (meta etiketinin content değeri)', 'max_len' => 120, 'pattern' => '^[A-Za-z0-9_\-]{10,100}$' ),
				array( 'path' => 'measure.bing', 'type' => 'text', 'label' => 'Bing Webmaster doğrulama kodu', 'max_len' => 120, 'pattern' => '^[A-Za-z0-9_\-]{10,100}$' ),
				array( 'path' => 'measure.yandex', 'type' => 'text', 'label' => 'Yandex doğrulama kodu', 'max_len' => 120, 'pattern' => '^[A-Za-z0-9_\-]{8,100}$' ),
				array( 'path' => 'measure.pinterest', 'type' => 'text', 'label' => 'Pinterest doğrulama kodu', 'max_len' => 120, 'pattern' => '^[A-Za-z0-9_\-]{8,100}$' ),
				array( 'path' => 'measure.delay', 'type' => 'toggle', 'label' => 'Ölçüm kodlarını ilk etkileşimde ya da 4 sn sonra yükle (hız; ilk boyamayı geciktirmez)' ),
			),
		),
		'speed'       => array(
			'title'  => 'Hız',
			'fields' => array(
				array( 'path' => 'speed.prefetch', 'type' => 'select', 'label' => 'Sonraki sayfayı önceden yükle (Chrome / Edge)', 'options' => $o( array( 'moderate' => 'Bağlantının üzerine gelince (önerilir)', 'conservative' => 'Tıklama başlayınca', 'off' => 'Kapalı' ) ) ),
				array( 'path' => 'speed.embeds', 'type' => 'toggle', 'label' => 'WordPress gömme (oEmbed) betiklerini kaldır' ),
				array( 'path' => 'speed.wc_blocks', 'type' => 'toggle', 'label' => 'WooCommerce blok stillerini kaldır (bu sitede kullanılmaz)' ),
				array( 'path' => 'speed.preload_lcp', 'type' => 'toggle', 'label' => 'Sayfanın ilk büyük görselini öncelikli yükle' ),
				array( 'path' => 'speed.dns', 'type' => 'toggle', 'label' => 'Reklam/ölçüm sunucularına önceden bağlan (preconnect)' ),
			),
		),
		'code'        => array(
			'title'       => 'Özel kod',
			'description' => 'Yalnız güvendiğiniz kodu ekleyin; hatalı kod siteyi bozabilir.',
			'fields'      => array(
				array( 'path' => 'code.css', 'type' => 'code', 'lang' => 'css', 'label' => 'Özel CSS', 'max_len' => 30000 ),
				array( 'path' => 'code.head', 'type' => 'code', 'lang' => 'html', 'label' => '<head> içine (meta, doğrulama, betik)', 'max_len' => 20000 ),
				array( 'path' => 'code.body', 'type' => 'code', 'lang' => 'html', 'label' => '<body> açılışından hemen sonra', 'max_len' => 20000 ),
				array( 'path' => 'code.footer', 'type' => 'code', 'lang' => 'html', 'label' => '</body> öncesine (betikler)', 'max_len' => 20000 ),
			),
		),
		'maintenance' => array(
			'title'  => 'Bakım modu',
			'fields' => array(
				array( 'path' => 'maintenance.enabled', 'type' => 'toggle', 'label' => 'Bakım modu açık (ziyaretçiler bekleme sayfası görür)' ),
				array( 'path' => 'maintenance.title', 'type' => 'text', 'label' => 'Başlık (boş = dil paketindeki metin)' ),
				array( 'path' => 'maintenance.text', 'type' => 'textarea', 'label' => 'Metin (boş = dil paketindeki metin)' ),
			),
		),
		'cache'       => array(
			'title'       => 'Önbellek',
			'kind'        => 'cache',
			'description' => 'Tema kategori ağacı, kategori adresi ve vitrin sorgularını önbellekte tutar; ürün/kategori kaydında kendiliğinden yenilenir. "Önbelleği temizle" tema önbelleğini ve sayfa önbelleğini (LiteSpeed vb.) boşaltır.',
			'fields'      => array(
				array( 'path' => 'cache.ttl', 'type' => 'number', 'label' => 'Tema önbellek süresi (saat)', 'min' => 1, 'max' => 72 ),
				array( 'path' => 'cache.flush', 'type' => 'stamp', 'label' => 'Son temizleme' ),
			),
		),
		'texts'       => array(
			'title'       => 'Metinler',
			'kind'        => 'texts',
			'description' => 'Sitedeki her metni değiştirebilirsiniz. Boş bırakılan metin varsayılana döner. {süslü} yer tutucuları koruyun.',
			'fields'      => pa_text_fields(),
		),
		'backup'      => array(
			'title'       => 'Yedekle / Taşı',
			'kind'        => 'backup',
			'description' => 'Tüm tema ayarlarını dosya olarak indirin ya da başka bir siteden aldığınız dosyayı yükleyin.',
			'fields'      => array(),
		),
	);
}

/** Metinler bölümünün alanları: her dil paketi anahtarı → texts.<anahtar> (yer tutucu = şu anki varsayılan metin). */
function pa_text_fields(): array {
	$pack = function_exists( 'pa_texts_defaults' ) ? pa_texts_defaults() : pa_lang_pack( 'en' );
	$out  = array();
	foreach ( pa_text_keys() as $k ) {
		$out[] = array( 'path' => 'texts.' . $k, 'type' => 'text', 'label' => $k, 'placeholder' => (string) ( $pack[ $k ] ?? '' ), 'max_len' => 600 );
	}
	return $out;
}

/** Varsayılan ayarlar. */
function pa_settings_defaults(): array {
	$ads = array();
	foreach ( array_keys( pa_ad_slots() ) as $k ) {
		$ads[ 'slot_' . $k ] = '';
	}
	return array(
		'lang'        => 'auto',
		'footer'      => array(
			'about'      => '',
			'cta'        => true,
			'categories' => true,
			'contact'    => true,
			'copyright'  => '',
			'facebook'   => '',
			'instagram'  => '',
			'x'          => '',
			'youtube'    => '',
			'pinterest'  => '',
			'tiktok'     => '',
		),
		'disclosure'  => array( 'amazon' => true ),
		'store'       => array(
			'name'    => '',
			'email'   => '',
			'phone'   => '',
			'address' => '',
			'logo'    => '',
		),
		'tokens'      => array(
			'primary' => '#2c428b',
			'accent'  => '#df352e',
			'text'    => '#1d2433',
			'surface' => '#f5f6f8',
			'radius'  => 10,
			'font'    => 'inter',
			'dark'    => '#0f172a',
			'navbar'  => 'accent',
			'tints'   => true,
		),
		'cards'       => array(
			'style'       => 'border',
			'platform'    => true,
			'buy'         => true,
			'ratio'       => '1-1',
			'fit'         => 'contain',
			'media_bg'    => 'white',
			'hover'       => 'lift',
			'button'      => 'outline',
			'title_lines' => 2,
			'verdict'     => true,
			'text_lines'  => 2,
			'category'    => true,
			'brand'       => true,
			'cols'        => '4',
			'cols_mobile' => '2',
		),
		'header'      => array(
			'topbar'      => '',
			'topbar_on'   => true,
			'logo_height' => 44,
			'icons'       => true,
			'all_cats'    => true,
			'cats_depth'  => 8,
			'blog_link'   => true,
			'sticky'      => true,
		),
		'archive'     => array(
			'sidebar'      => true,
			'sidebar_side' => 'left',
			'view'         => 'grid',
			'directory'    => true,
			'per_page'     => 12,
			'band'         => true,
			'circles'      => true,
		),
		'home'        => array(
			'layout'        => 'editorial',
			'hero_title'    => '',
			'hero_text'     => '',
			'featured'      => 3,
			'categories'    => 8,
			'latest'        => 8,
			'posts'         => 3,
			'sections'      => implode( ',', array_keys( pa_home_sections() ) ),
			'hero_image'    => '',
			'hero_button'   => '',
			'hero_url'      => '',
			'hero_slides'   => 4,
			'hero_autoplay' => true,
			'tabs'          => 3,
			'tab_items'     => 8,
			'brands'        => 12,
			'banner1_title' => '',
			'banner1_text'  => '',
			'banner1_url'   => '',
			'banner1_image' => '',
			'banner2_title' => '',
			'banner2_text'  => '',
			'banner2_url'   => '',
			'banner2_image' => '',
			'banner3_title' => '',
			'banner3_text'  => '',
			'banner3_url'   => '',
			'banner3_image' => '',
		),
		'product'     => array(
			'sections'       => implode( ',', array_keys( pa_product_sections() ) ),
			'gallery_side'   => 'left',
			'breadcrumbs'    => true,
			'best_for'       => true,
			'sidebar'        => true,
			'compare'        => true,
			'related'        => 4,
			'videos'         => true,
			'video_autoplay' => true,
			'updated'        => true,
			'sticky'         => true,
		),
		'blog'        => array(
			'sidebar'      => true,
			'products'     => true,
			'toc'          => true,
			'reading_time' => true,
			'frame'        => true,
			'pin_button'   => true,
			'related'      => 3,
		),
		'ads'         => array_merge(
			array(
				'enabled'        => false,
				'client'         => '',
				'auto'           => false,
				'lazy'           => true,
				'label'          => true,
				'hide_admin'     => false,
				'on_home'        => true,
				'on_list'        => true,
				'on_product'     => true,
				'on_post'        => true,
				'on_page'        => false,
				'max'            => 5,
				'reserve'        => 280,
				'reserve_mobile' => 250,
				'home_after'     => 3,
				'infeed_every'   => 8,
				'paragraph'      => 3,
				'repeat'         => 6,
				'min_words'      => 350,
				'ads_txt'        => '',
			),
			$ads
		),
		'measure'     => array(
			'ga4'        => '',
			'gtm'        => '',
			'clarity'    => '',
			'meta_pixel' => '',
			'gsc'        => '',
			'bing'       => '',
			'yandex'     => '',
			'pinterest'  => '',
			'delay'      => true,
		),
		'speed'       => array(
			'prefetch'    => 'moderate',
			'embeds'      => true,
			'wc_blocks'   => true,
			'preload_lcp' => true,
			'dns'         => true,
		),
		'code'        => array(
			'css'    => '',
			'head'   => '',
			'body'   => '',
			'footer' => '',
		),
		'cache'       => array(
			'ttl'   => 12,
			'flush' => 0,
		),
		'maintenance' => array(
			'enabled' => false,
			'title'   => '',
			'text'    => '',
		),
		'texts'       => array(),
	);
}

/** Şemadaki tüm alanlar: path → alan. */
function pa_settings_fields(): array {
	$out = array();
	foreach ( pa_settings_schema() as $sec ) {
		if ( 'texts' === ( $sec['kind'] ?? '' ) ) {
			continue; // texts.* ayrı yoldan (pa_settings_apply) temizlenir
		}
		foreach ( $sec['fields'] as $f ) {
			$out[ $f['path'] ] = $f;
		}
	}
	return $out;
}

/** Noktalı yol okuma. */
function pa_get_path( array $a, string $path, $default = null ) {
	foreach ( explode( '.', $path ) as $k ) {
		if ( ! is_array( $a ) || ! array_key_exists( $k, $a ) ) {
			return $default;
		}
		$a = $a[ $k ];
	}
	return $a;
}

/** Noktalı yol yazma. */
function pa_set_path( array &$a, string $path, $value ): void {
	$keys = explode( '.', $path );
	$ref  = &$a;
	foreach ( $keys as $i => $k ) {
		if ( $i === count( $keys ) - 1 ) {
			$ref[ $k ] = $value;
			break;
		}
		if ( ! isset( $ref[ $k ] ) || ! is_array( $ref[ $k ] ) ) {
			$ref[ $k ] = array();
		}
		$ref = &$ref[ $k ];
	}
}

/** Düz metin temizliği (etiketsiz, kontrol karakteri yok). Çok satırlıda satır sonları korunur. */
function pa_plain( $v, int $max, bool $multiline = false ): string {
	if ( ! is_scalar( $v ) ) {
		return '';
	}
	$s = strip_tags( (string) $v );
	$s = preg_replace( $multiline ? '/[\x00-\x09\x0B-\x1F\x7F]/u' : '/[\x00-\x1F\x7F]/u', $multiline ? '' : ' ', $s ) ?? '';
	$s = $multiline ? preg_replace( "/\r\n?/", "\n", $s ) : preg_replace( '/\s+/u', ' ', $s );
	$s = trim( (string) $s );
	return function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $max ) : substr( $s, 0, $max );
}

/** #rgb / #rrggbb → #rrggbb (küçük harf); geçersiz → null. */
function pa_color( $v ): ?string {
	if ( ! is_string( $v ) || ! preg_match( '/^#([0-9a-f]{3}|[0-9a-f]{6})$/i', trim( $v ), $m ) ) {
		return null;
	}
	$h = strtolower( $m[1] );
	if ( 3 === strlen( $h ) ) {
		$h = $h[0] . $h[0] . $h[1] . $h[1] . $h[2] . $h[2];
	}
	return '#' . $h;
}

/**
 * Tek alan temizliği → [ok, değer]. ok=false: dolu ama geçersiz girdi (renk/sayı/seçim) — çağıran tüm kaydı reddeder,
 * böylece bozuk bir değer mevcut ayarı sessizce silmez.
 */
function pa_sanitize_field( array $f, $v ): array {
	switch ( $f['type'] ) {
		case 'toggle':
			return array( true, is_bool( $v ) ? $v : in_array( strtolower( (string) ( is_scalar( $v ) ? $v : '' ) ), array( '1', 'true', 'on', 'yes' ), true ) );
		case 'color':
			$c = pa_color( $v );
			return null === $c ? array( false, null ) : array( true, $c );
		case 'number':
			if ( ! is_numeric( $v ) ) {
				return array( false, null );
			}
			return array( true, max( (int) ( $f['min'] ?? PHP_INT_MIN ), min( (int) ( $f['max'] ?? PHP_INT_MAX ), (int) $v ) ) );
		case 'select':
			$opts = array_map( static fn( $o ) => is_array( $o ) ? (string) $o['value'] : (string) $o, $f['options'] ?? array() );
			return in_array( (string) $v, $opts, true ) ? array( true, (string) $v ) : array( false, null );
		case 'order':
			return pa_sanitize_order( $f, $v );
		case 'textarea':
			return array( true, pa_plain( $v, (int) ( $f['max_len'] ?? 2000 ), true ) );
		case 'code':
			return pa_sanitize_code( $f, $v );
		case 'stamp':
			return is_numeric( $v ) ? array( true, max( 0, (int) $v ) ) : array( false, null );
		default:
			$t = pa_plain( $v, (int) ( $f['max_len'] ?? 300 ) );
			if ( '' !== $t && ! empty( $f['pattern'] ) && ! preg_match( '~' . $f['pattern'] . '~u', $t ) ) {
				return array( false, null );
			}
			return array( true, $t );
	}
}

/**
 * Kod alanı (reklam birimi, özel CSS/HTML/JS): olduğu gibi saklanır — yalnız yönetici yazabilir (eklenti ucu manage_options,
 * yönetim ekranı unfiltered_html). Boş bayt atılır, satır sonları birleştirilir; CSS'te `</style` kapanışı etkisizleştirilir.
 */
function pa_sanitize_code( array $f, $v ): array {
	if ( ! is_scalar( $v ) && null !== $v ) {
		return array( false, null );
	}
	$s = str_replace( array( "\0", "\r\n", "\r" ), array( '', "\n", "\n" ), (string) $v );
	if ( 'css' === ( $f['lang'] ?? '' ) ) {
		$s = (string) preg_replace( '~</\s*style~i', '<\\/style', $s );
	}
	$max = (int) ( $f['max_len'] ?? 20000 );
	if ( strlen( $s ) > $max ) {
		return array( false, null );
	}
	return array( true, trim( $s ) === '' ? '' : $s );
}

/**
 * Değer kümesini mevcut ayarlara uygular (SAF). Dönüş: [settings, saved[], invalid[], unknown[]].
 * Çağıran invalid doluysa HİÇBİR şey yazmamalıdır.
 *
 * @param array    $current   Mevcut (kayıtlı) ayarlar.
 * @param array    $values    path → değer.
 * @param string[] $text_keys Geçerli metin anahtarları.
 */
function pa_settings_apply( array $current, array $values, array $text_keys ): array {
	$fields  = pa_settings_fields();
	$saved   = array();
	$invalid = array();
	$unknown = array();
	foreach ( $values as $path => $v ) {
		$path = (string) $path;
		if ( str_starts_with( $path, 'texts.' ) ) {
			$key = substr( $path, 6 );
			if ( ! in_array( $key, $text_keys, true ) ) {
				$unknown[] = $path;
				continue;
			}
			$t = pa_plain( $v, 600 );
			if ( ! isset( $current['texts'] ) || ! is_array( $current['texts'] ) ) {
				$current['texts'] = array();
			}
			if ( '' === $t ) {
				unset( $current['texts'][ $key ] );
			} else {
				$current['texts'][ $key ] = $t;
			}
			$saved[] = $path;
			continue;
		}
		if ( ! isset( $fields[ $path ] ) ) {
			$unknown[] = $path;
			continue;
		}
		if ( 'number' === $fields[ $path ]['type'] && ( '' === $v || null === $v ) ) {
			$v = pa_get_path( pa_settings_defaults(), $path ); // boş sayı = varsayılana dön
		}
		list( $ok, $clean ) = pa_sanitize_field( $fields[ $path ], $v );
		if ( ! $ok ) {
			$invalid[] = $path;
			continue;
		}
		pa_set_path( $current, $path, $clean );
		$saved[] = $path;
	}
	return array( $current, $saved, $invalid, $unknown );
}

/** Kayıtlı ayar + varsayılan birleşimi (eksik anahtarlar varsayılandan). */
function pa_settings_merge( array $defaults, $stored ): array {
	if ( ! is_array( $stored ) ) {
		return $defaults;
	}
	foreach ( $stored as $k => $v ) {
		if ( is_array( $v ) && isset( $defaults[ $k ] ) && is_array( $defaults[ $k ] ) && 'texts' !== $k ) {
			$defaults[ $k ] = pa_settings_merge( $defaults[ $k ], $v );
		} else {
			$defaults[ $k ] = $v;
		}
	}
	return $defaults;
}

/** Tasarım belirteçleri → :root CSS değişkenleri (geçersiz değer varsayılana döner). */
function pa_tokens_css( array $t ): string {
	$d     = pa_settings_defaults()['tokens'];
	$col   = static fn( string $k ) => pa_color( $t[ $k ] ?? null ) ?? $d[ $k ];
	$rgb   = static fn( string $hex ) => hexdec( substr( $hex, 1, 2 ) ) . ' ' . hexdec( substr( $hex, 3, 2 ) ) . ' ' . hexdec( substr( $hex, 5, 2 ) );
	$vars  = array();
	foreach ( array( 'primary', 'accent', 'text', 'surface', 'dark' ) as $k ) {
		$hex                     = $col( $k );
		$vars[ 'pa-' . $k ]          = $hex;
		$vars[ 'pa-' . $k . '-rgb' ] = $rgb( $hex );
	}
	$r                 = is_numeric( $t['radius'] ?? null ) ? (int) $t['radius'] : (int) $d['radius'];
	$vars['pa-radius'] = max( 0, min( 24, $r ) ) . 'px';
	$stack             = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
	$vars['pa-font']   = ( 'system' === ( $t['font'] ?? '' ) ) ? $stack : '"Inter",' . $stack;
	$out               = array();
	foreach ( $vars as $k => $v ) {
		$out[] = '--' . $k . ':' . $v;
	}
	return ':root{' . implode( ';', $out ) . '}';
}
