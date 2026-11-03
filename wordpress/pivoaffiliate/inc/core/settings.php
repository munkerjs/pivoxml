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

/**
 * Ayar şeması: bölüm → alanlar. Alan: path, type (text|textarea|color|number|toggle|select|order), label, (options|min|max|max_len).
 */
function pa_settings_schema(): array {
	$layouts = array();
	foreach ( pa_home_layouts() as $k => $l ) {
		$layouts[] = array( 'value' => $k, 'label' => $l );
	}
	return array(
		'general'     => array(
			'title'  => 'Genel',
			'fields' => array(
				array( 'path' => 'lang', 'type' => 'select', 'label' => 'Tema dili', 'options' => array( array( 'value' => 'auto', 'label' => 'WordPress dili' ), array( 'value' => 'tr', 'label' => 'Türkçe' ), array( 'value' => 'en', 'label' => 'English' ) ) ),
				array( 'path' => 'footer.about', 'type' => 'textarea', 'label' => 'Footer tanıtım metni (boş = site sloganı)' ),
				array( 'path' => 'disclosure.amazon', 'type' => 'toggle', 'label' => 'Footer\'da Amazon Ortaklık cümlesi (Amazon ürünü yayınlıyorsanız zorunlu)' ),
			),
		),
		'design'      => array(
			'title'  => 'Tasarım',
			'fields' => array(
				array( 'path' => 'tokens.primary', 'type' => 'color', 'label' => 'Ana renk (başlık vurguları, bağlantılar)' ),
				array( 'path' => 'tokens.accent', 'type' => 'color', 'label' => 'Düğme rengi (satın al düğmesi)' ),
				array( 'path' => 'tokens.text', 'type' => 'color', 'label' => 'Metin rengi' ),
				array( 'path' => 'tokens.surface', 'type' => 'color', 'label' => 'İkincil zemin (kart/bölüm arka planı)' ),
				array( 'path' => 'tokens.radius', 'type' => 'number', 'label' => 'Köşe yuvarlaklığı (px)', 'min' => 0, 'max' => 24 ),
				array( 'path' => 'tokens.font', 'type' => 'select', 'label' => 'Yazı tipi', 'options' => array( array( 'value' => 'inter', 'label' => 'Inter (yerel dosya)' ), array( 'value' => 'system', 'label' => 'Sistem yazı tipi (en hızlı)' ) ) ),
				array( 'path' => 'tokens.dark', 'type' => 'color', 'label' => 'Koyu zemin (kategori çubuğu, footer)' ),
				array( 'path' => 'cards.style', 'type' => 'select', 'label' => 'Kart stili', 'options' => array( array( 'value' => 'shadow', 'label' => 'Gölgeli' ), array( 'value' => 'border', 'label' => 'Çerçeveli' ), array( 'value' => 'flat', 'label' => 'Düz (zeminli)' ) ) ),
				array( 'path' => 'cards.platform', 'type' => 'toggle', 'label' => 'Kartlarda platform rozeti (Amazon, Etsy …)' ),
				array( 'path' => 'cards.buy', 'type' => 'toggle', 'label' => 'Kartlarda platform bağlantısı düğmesi' ),
			),
		),
		'header'      => array(
			'title'  => 'Header',
			'fields' => array(
				array( 'path' => 'header.topbar', 'type' => 'text', 'label' => 'Üst duyuru çubuğu metni (boş = gizli; vaat/indirim yazmayın)', 'max_len' => 160 ),
				array( 'path' => 'header.all_cats', 'type' => 'toggle', 'label' => '"Tüm Kategoriler" açılır menüsü' ),
				array( 'path' => 'header.cats_depth', 'type' => 'number', 'label' => 'Kategori menüsünde üst kategori başına alt kategori sayısı', 'min' => 0, 'max' => 20 ),
				array( 'path' => 'header.blog_link', 'type' => 'toggle', 'label' => 'Sağ üstte Blog bağlantısı' ),
				array( 'path' => 'header.sticky', 'type' => 'toggle', 'label' => 'Kaydırırken header üstte sabit kalsın' ),
			),
		),
		'home'        => array(
			'title'  => 'Ana sayfa',
			'fields' => array(
				array( 'path' => 'home.sections', 'type' => 'order', 'label' => 'Bölümler (sıra + görünürlük)', 'options' => pa_home_sections() ),
				array( 'path' => 'home.layout', 'type' => 'select', 'label' => 'Öne çıkan incelemeler düzeni', 'options' => $layouts ),
				array( 'path' => 'home.hero_title', 'type' => 'text', 'label' => 'Hero başlığı — sayfanın H1\'i (boş = site adı)' ),
				array( 'path' => 'home.hero_text', 'type' => 'textarea', 'label' => 'Hero metni (boş = site sloganı)' ),
				array( 'path' => 'home.hero_image', 'type' => 'text', 'label' => 'Hero görsel adresi (https; boş = öne çıkan ürünlerden kaydırmalı vitrin)', 'max_len' => 500 ),
				array( 'path' => 'home.hero_button', 'type' => 'text', 'label' => 'Hero düğme metni (boş = dil paketindeki metin)', 'max_len' => 60 ),
				array( 'path' => 'home.hero_url', 'type' => 'text', 'label' => 'Hero düğme adresi (boş = ürünler sayfası)', 'max_len' => 500 ),
				array( 'path' => 'home.hero_slides', 'type' => 'number', 'label' => 'Vitrindeki ürün sayısı (görsel yokken)', 'min' => 1, 'max' => 6 ),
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
		'archive'     => array(
			'title'  => 'Listeler',
			'fields' => array(
				array( 'path' => 'archive.sidebar', 'type' => 'toggle', 'label' => 'Kategori/arama sayfalarında süzgeç kenar çubuğu (alt kategori, marka, platform)' ),
				array( 'path' => 'archive.view', 'type' => 'select', 'label' => 'Varsayılan görünüm', 'options' => array( array( 'value' => 'grid', 'label' => 'Izgara' ), array( 'value' => 'list', 'label' => 'Liste' ) ) ),
				array( 'path' => 'archive.directory', 'type' => 'toggle', 'label' => 'Ürünler sayfasının başında tüm kategoriler dizini' ),
			),
		),
		'product'     => array(
			'title'  => 'Ürün sayfası',
			'fields' => array(
				array( 'path' => 'product.compare', 'type' => 'toggle', 'label' => 'Benzer ürünlerle karşılaştırma tablosu' ),
				array( 'path' => 'product.related', 'type' => 'number', 'label' => 'Benzer ürün sayısı (0 = gizli)', 'min' => 0, 'max' => 12 ),
				array( 'path' => 'product.videos', 'type' => 'toggle', 'label' => 'Ürün videolarını göster' ),
				array( 'path' => 'product.video_autoplay', 'type' => 'toggle', 'label' => 'İlk video görünür olunca sessiz otomatik oynasın (hareket azaltma tercihinde oynamaz)' ),
				array( 'path' => 'product.updated', 'type' => 'toggle', 'label' => 'Son güncelleme tarihini göster' ),
				array( 'path' => 'product.sticky', 'type' => 'toggle', 'label' => 'Mobilde altta sabit satın al çubuğu' ),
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
	);
}

/** Varsayılan ayarlar. */
function pa_settings_defaults(): array {
	return array(
		'lang'        => 'auto',
		'footer'      => array( 'about' => '' ),
		'disclosure'  => array( 'amazon' => true ),
		'tokens'      => array(
			'primary' => '#2c428b',
			'accent'  => '#df352e',
			'text'    => '#1d2433',
			'surface' => '#f5f6f8',
			'radius'  => 10,
			'font'    => 'inter',
			'dark'    => '#0f172a',
		),
		'cards'       => array(
			'style'    => 'shadow',
			'platform' => true,
			'buy'      => true,
		),
		'header'      => array(
			'topbar'     => '',
			'all_cats'   => true,
			'cats_depth' => 8,
			'blog_link'  => true,
			'sticky'     => true,
		),
		'archive'     => array(
			'sidebar'   => true,
			'view'      => 'grid',
			'directory' => true,
		),
		'home'        => array(
			'layout'     => 'editorial',
			'hero_title' => '',
			'hero_text'  => '',
			'featured'   => 3,
			'categories' => 8,
			'latest'     => 8,
			'posts'      => 3,
			'sections'   => implode( ',', array_keys( pa_home_sections() ) ),
			'hero_image' => '',
			'hero_button' => '',
			'hero_url'   => '',
			'hero_slides' => 4,
			'tabs'       => 3,
			'tab_items'  => 8,
			'brands'     => 12,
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
			'compare' => true,
			'related' => 4,
			'videos'  => true,
			'video_autoplay' => true,
			'updated' => true,
			'sticky'  => true,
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
		default:
			return array( true, pa_plain( $v, (int) ( $f['max_len'] ?? 300 ) ) );
	}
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
