<?php
/**
 * Yapılandırma köprüsü — Velocity SaaS eklentisinin yazdığı option'ları okur.
 * Eklenti yoksa makul varsayılanlarla çalışır (tema tek başına da ayakta).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Marka renkleri + tipografi (eklenti: vst_settings.brand_kit / vst_theme). */
function vt_brand() {
	static $cache = null;
	if ( null !== $cache ) {
		return $cache;
	}
	$s   = get_option( 'vst_settings', array() );
	$kit = ( is_array( $s ) && ! empty( $s['brand_kit'] ) && is_array( $s['brand_kit'] ) ) ? $s['brand_kit'] : array();
	$t   = get_option( 'vst_theme', array() );
	$t   = is_array( $t ) ? $t : array();

	$hex = static function ( $v, $fb ) {
		$v = is_string( $v ) ? trim( $v ) : '';
		if ( '' === $v ) {
			return $fb;
		}
		$v = ( '#' === $v[0] ) ? $v : '#' . $v;
		// Yalnız GEÇERLİ uzunluklar: #RGB, #RGBA, #RRGGBB, #RRGGBBAA. Önceki {3,8} aralığı #12345 gibi
		// geçersiz değerleri de kabul ediyordu → CSS değişkeni bozulup vurgu renkleri kayboluyordu.
		return preg_match( '/^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/', $v ) ? $v : $fb;
	};

	$font = static function ( ...$vals ) {
		foreach ( $vals as $v ) {
			if ( is_string( $v ) && preg_match( '/^[A-Za-z0-9 \-]{2,60}$/', trim( $v ) ) ) {
				return trim( $v );
			}
		}
		return 'Inter';
	};

	$cache = array(
		'accent'  => $hex( $kit['accent'] ?? '', '#e11d48' ),
		'primary' => $hex( $kit['primary'] ?? '', '#1f2937' ),
		'bg'      => $hex( $kit['bg'] ?? '', '#ffffff' ),
		'text'    => $hex( $kit['text'] ?? '', '#111827' ),
		// Font: mağaza kurucunun seçtiği (eklenti brand_kit) → eski vst_theme ayarı → varsayılan.
		'heading_font' => $font( $kit['heading_font'] ?? '', $t['heading_font'] ?? '', 'Poppins' ),
		'body_font'    => $font( $kit['body_font'] ?? '', $t['body_font'] ?? '', 'Inter' ),
	);
	return $cache;
}

/** Header yapılandırması (eklenti: vst_header). */
function vt_header_conf() {
	$c = get_option( 'vst_header', array() );
	$c = is_array( $c ) ? $c : array();
	return wp_parse_args( $c, array(
		'sticky'             => true,
		'show_wishlist'      => true,
		'show_compare'       => true,
		'cats_label'         => __( 'All Categories', 'velocity-theme' ),
		'search_placeholder' => __( 'Search products', 'velocity-theme' ),
		'topbar_text'        => '',
		'topbar_enabled'     => true,
	) );
}

/** Footer yapılandırması (eklenti: vst_footer). */
function vt_footer_conf() {
	$c = get_option( 'vst_footer', array() );
	$c = is_array( $c ) ? $c : array();
	$c = wp_parse_args( $c, array(
		'about'     => get_bloginfo( 'description' ),
		'address'   => get_option( 'woocommerce_store_address', '' ),
		'phones'    => array(),
		'email'     => get_option( 'admin_email' ),
		'hours'     => '',
		'copyright' => sprintf( '© %s – %s. %s', gmdate( 'Y' ), get_bloginfo( 'name' ), __( 'All Rights Reserved.', 'velocity-theme' ) ),
		'social'    => array(),
		'payments'  => array( 'paytr', 'mastercard', 'visa', 'amex', 'troy' ),
	) );
	// wp_parse_args yalnız EKSİK anahtarı doldurur; BOŞ string'i değil. SaaS adres/e-postayı boş da olsa
	// gönderdiği için footer boş kalıyordu → boşsa WooCommerce mağaza adresine / admin e-postasına düş.
	if ( empty( $c['address'] ) ) {
		$c['address'] = trim( get_option( 'woocommerce_store_address', '' ) . ' ' . get_option( 'woocommerce_store_city', '' ) );
	}
	if ( empty( $c['email'] ) ) {
		$c['email'] = get_option( 'admin_email' );
	}
	return $c;
}

/** Vitrin görünüm bayrağı (eklenti: vst_settings). Sepet/checkout SKU/açıklama/görsel/adet + sepet promo. */
function vt_display( $key, $default = true ) {
	$s = get_option( 'vst_settings', array() );
	return ( is_array( $s ) && isset( $s[ $key ] ) ) ? (bool) $s[ $key ] : $default;
}

/** Sepet altı "Bu Fırsatı Kaçırma" promo başlığı (ayarlanabilir; boşsa varsayılan). */
function vt_cart_promo_heading() {
	$s = get_option( 'vst_settings', array() );
	$h = ( is_array( $s ) && isset( $s['cart_promo_heading'] ) ) ? trim( (string) $s['cart_promo_heading'] ) : '';
	return '' !== $h ? $h : __( 'Bu Fırsatı Kaçırma!', 'velocity-theme' );
}

/** Arka plana göre okunur metin rengi (WCAG luminance) — buton/başlık kontrastı. */
function vt_contrast( $hex ) {
	$h = ltrim( (string) $hex, '#' );
	if ( 3 === strlen( $h ) ) {
		$h = $h[0] . $h[0] . $h[1] . $h[1] . $h[2] . $h[2];
	}
	if ( strlen( $h ) < 6 ) {
		return '#ffffff';
	}
	$lin = static function ( $c ) {
		$c = $c / 255;
		return $c <= 0.03928 ? $c / 12.92 : pow( ( $c + 0.055 ) / 1.055, 2.4 );
	};
	$r = $lin( hexdec( substr( $h, 0, 2 ) ) );
	$g = $lin( hexdec( substr( $h, 2, 2 ) ) );
	$b = $lin( hexdec( substr( $h, 4, 2 ) ) );
	$l = 0.2126 * $r + 0.7152 * $g + 0.0722 * $b;
	return $l > 0.42 ? '#111827' : '#ffffff';
}

/** Basit inline SVG ikon seti (font bağımlılığı yok). */
function vt_icon( $name ) {
	$svg = array(
		'whatsapp'  => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.7 15L2 22l5.2-1.4A10 10 0 1 0 12 2zm5.6 14.2c-.2.7-1.2 1.3-1.9 1.4-.5.1-1.1.1-1.8-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5.1-4.5-.1-.2-1.2-1.5-1.2-2.9s.7-2 1-2.3c.2-.3.5-.4.7-.4h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.7 1.2 1.6 2 1.1.9 2 1.2 2.3 1.4.3.1.4.1.6-.1l.9-1c.2-.2.4-.2.6-.1l2 .9c.2.1.4.2.4.3.1.2.1.7-.1 1.5z"/></svg>',
		'x'         => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M18.2 2H21l-6.6 7.6L22 22h-6.2l-4.8-6.3L5.4 22H2.6l7-8L2 2h6.3l4.4 5.8L18.2 2zm-1 18h1.6L7.9 3.7H6.2L17.2 20z"/></svg>',
		'facebook'  => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M13.5 22v-8h2.7l.4-3.1h-3.1V8.9c0-.9.3-1.5 1.6-1.5h1.6V4.6c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.4H7.8V14h2.7v8h3z"/></svg>',
		'twitter'   => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M18.2 2H21l-6.6 7.6L22 22h-6.2l-4.8-6.3L5.4 22H2.6l7-8L2 2h6.3l4.4 5.8L18.2 2zm-1 18h1.6L7.9 3.7H6.2L17.2 20z"/></svg>',
		'instagram' => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1.1" fill="currentColor" stroke="none"/></svg>',
		'youtube'   => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M23 12s0-3.2-.4-4.7a2.5 2.5 0 0 0-1.7-1.8C19.3 5 12 5 12 5s-7.3 0-8.9.5A2.5 2.5 0 0 0 1.4 7.3C1 8.8 1 12 1 12s0 3.2.4 4.7a2.5 2.5 0 0 0 1.7 1.8C4.7 19 12 19 12 19s7.3 0 8.9-.5a2.5 2.5 0 0 0 1.7-1.8C23 15.2 23 12 23 12zM9.8 15.2V8.8l5.6 3.2-5.6 3.2z"/></svg>',
		'tiktok'    => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M16 3c.3 2 1.6 3.6 3.6 3.9v2.7c-1.4 0-2.7-.4-3.8-1.1v5.9a5.7 5.7 0 1 1-5.7-5.7c.3 0 .6 0 .9.1v2.9a2.8 2.8 0 1 0 2 2.7V3H16z"/></svg>',
		'mail'      => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
		'link'      => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/></svg>',
		'sparkles'  => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2l1.8 4.9L19 8.7l-4.9 1.8L12 15.4l-1.8-4.9L5.3 8.7l4.9-1.8L12 2zm6.5 11l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9.9-2.4zM5.5 14l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8L3 16.5l1.8-.7.7-1.8z"/></svg>',
		'truck'     => '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg>',
		'box'       => '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>',
		'refresh'   => '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>',
		'shield'    => '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="m9 12 2 2 4-4"/></svg>',
		'card'      => '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg>',
		'headset'   => '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 13v-1a8 8 0 0 1 16 0v1"/><path d="M4 13h3v6H5a1 1 0 0 1-1-1v-5zm16 0h-3v6h2a1 1 0 0 0 1-1v-5z"/></svg>',
		'search'    => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4-4"/></svg>',
		'user'      => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
		'heart'     => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-4.5-9.5-9C1 9 2.5 5.5 6 5.5c2 0 3.2 1.2 4 2.3.8-1.1 2-2.3 4-2.3 3.5 0 5 3.5 3.5 6.5C19 16.5 12 21 12 21z"/></svg>',
		'compare'   => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h11l-3-3M20 17H9l3 3"/></svg>',
		'cart'      => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="20" r="1.6"/><circle cx="18" cy="20" r="1.6"/><path d="M2 3h3l2.5 12.5a2 2 0 0 0 2 1.5h7.5a2 2 0 0 0 2-1.5L22 7H6"/></svg>',
		'menu'      => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
			'filter'    => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 5h18M6 12h12M10 19h4"/></svg>',
		'chevron'   => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>',
		'chevron-r' => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 6 6 6-6 6"/></svg>',
		'close'     => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>',
		'pin'       => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
		'phone'     => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.6a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.5-1.2a2 2 0 0 1 2.1-.4c.8.3 1.7.6 2.6.7a2 2 0 0 1 1.7 2z"/></svg>',
		'mail'      => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
		'clock'     => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
	);
	return isset( $svg[ $name ] ) ? $svg[ $name ] : '';
}

/**
 * Ürün detayındaki hizmet/avantaj kartları (`vst_settings.services` — Velocity panelinden ya da SaaS'ten).
 * Biçim: [ {icon, title, text}, ... ]. Ayar yoksa HİÇBİR ŞEY basılmaz (uydurma vaat yok).
 */
function vt_services_conf() {
	$set = get_option( 'vst_settings', array() );
	$raw = ( is_array( $set ) && isset( $set['services'] ) && is_array( $set['services'] ) ) ? $set['services'] : array();
	if ( ! $raw ) {
		return array();
	}
	$allowed = array( 'truck', 'box', 'refresh', 'shield', 'card', 'headset', 'heart', 'cart' );
	$out     = array();
	foreach ( $raw as $it ) {
		if ( ! is_array( $it ) || empty( $it['title'] ) ) {
			continue;
		}
		$icon  = isset( $it['icon'] ) ? (string) $it['icon'] : 'truck';
		$out[] = array(
			'icon'  => in_array( $icon, $allowed, true ) ? $icon : 'truck',
			'title' => (string) $it['title'],
			'text'  => isset( $it['text'] ) ? (string) $it['text'] : '',
		);
	}
	return array_slice( $out, 0, 6 );
}

/**
 * Şirket prosedürü sekmeleri (`vst_settings.policy_tabs` — SaaS'te AI ile doldurulur).
 * Biçim: { shipping: {title, content}, returns: {...}, bulk: {...} }
 */
function vt_policy_tabs_conf() {
	$set = get_option( 'vst_settings', array() );
	$raw = ( is_array( $set ) && isset( $set['policy_tabs'] ) && is_array( $set['policy_tabs'] ) ) ? $set['policy_tabs'] : array();
	$keys = array(
		'shipping' => __( 'Shipping & Delivery', 'velocity-theme' ),
		'returns'  => __( 'Cancellation & Returns', 'velocity-theme' ),
		'bulk'     => __( 'Bulk Orders', 'velocity-theme' ),
	);
	$out = array();
	foreach ( $keys as $k => $default_title ) {
		$t = isset( $raw[ $k ] ) && is_array( $raw[ $k ] ) ? $raw[ $k ] : array();
		$out[ $k ] = array(
			'title'   => ! empty( $t['title'] ) ? (string) $t['title'] : $default_title,
			'content' => isset( $t['content'] ) ? (string) $t['content'] : '',
		);
	}
	return $out;
}

/**
 * Katalog sütun sayıları — eklenti ayarından (`vst_settings`): masaüstü/tablet/mobil ayrı ayrı.
 * Satıcı Velocity panelinden yönetir; ayar yoksa makul varsayılanlar.
 */
function vt_columns_conf() {
	$s = get_option( 'vst_settings', array() );
	$s = is_array( $s ) ? $s : array();
	$clamp = static function ( $v, $fb ) {
		$n = (int) $v;
		return ( $n >= 1 && $n <= 6 ) ? $n : $fb;
	};
	return array(
		'desktop' => $clamp( $s['columns_desktop'] ?? 0, 4 ),
		'tablet'  => $clamp( $s['columns_tablet'] ?? 0, 3 ),
		'mobile'  => $clamp( $s['columns_mobile'] ?? 0, 2 ),
	);
}

/** Katalog düzen oranı [sidebar_fr, content_fr] — eklenti ayarından (3-9 → [3,9]). */
function vt_catalog_ratio() {
	$s = get_option( 'vst_settings', array() );
	$v = ( is_array( $s ) && isset( $s['catalog_ratio'] ) ) ? (string) $s['catalog_ratio'] : '3-9';
	return '4-8' === $v ? array( 4, 8 ) : array( 3, 9 );
}

/** Ürün kartında adet +/- inputu göster (arşiv/kategori) — eklenti ayarından. */
function vt_card_qty_enabled() {
	$s = get_option( 'vst_settings', array() );
	return ! empty( $s['card_qty'] );
}

/**
 * Konteyner genişlikleri (px) — eklenti ayarından (`vst_settings.*_max_width`). Panelden değiştirilebilir.
 * content = içerik+footer (--vt-wrap), header = header/topbar (--vt-hdr-wrap). Varsayılan üçü de 1450
 * (header ile içerik hizalı gelir). 960–2200 arası kıstlanır; geçersizse varsayılan.
 */
function vt_widths_conf() {
	$s     = get_option( 'vst_settings', array() );
	$s     = is_array( $s ) ? $s : array();
	$clamp = static function ( $v, $fb ) {
		$n = (int) $v;
		return ( $n >= 960 && $n <= 2200 ) ? $n : $fb;
	};
	$content = $clamp( $s['content_max_width'] ?? 0, 1450 );
	return array(
		'content' => $content,
		// Header varsayılanı içerik genişliğine eşit (kullanıcı ayrıca girerse ezer).
		'header'  => $clamp( $s['header_max_width'] ?? 0, $content ),
	);
}

/**
 * Ürün kartı tasarım deseni → CSS değişken değerleri. Eklenti ayarından (vst_settings.card_design:
 * {preset, imageFit, align, button}); yoksa "çerçeveli" varsayılan (mevcut görünüm). Grid/carousel/kategori
 * her yere aynı uygulanır (theme.css --vt-card-* değişkenleri).
 */
function vt_card_conf() {
	$s = get_option( 'vst_settings', array() );
	$c = ( is_array( $s ) && isset( $s['card_design'] ) && is_array( $s['card_design'] ) ) ? $s['card_design'] : array();

	$preset = in_array( ( $c['preset'] ?? '' ), array( 'bordered', 'shadow', 'minimal', 'boxed' ), true ) ? $c['preset'] : 'bordered';
	$presets = array(
		'bordered' => array( 'bg' => '#fff',           'border' => '1px solid var(--vt-line)', 'shadow' => 'none',                       'radius' => '12px', 'pad' => '14px' ),
		'shadow'   => array( 'bg' => '#fff',           'border' => '0',                        'shadow' => '0 8px 24px rgba(0,0,0,.08)', 'radius' => '12px', 'pad' => '14px' ),
		'minimal'  => array( 'bg' => 'transparent',    'border' => '0',                        'shadow' => 'none',                       'radius' => '8px',  'pad' => '8px'  ),
		'boxed'    => array( 'bg' => 'var(--vt-soft)', 'border' => '0',                        'shadow' => 'none',                       'radius' => '12px', 'pad' => '14px' ),
	);
	$p = $presets[ $preset ];
	$p['img_fit'] = ( ( $c['imageFit'] ?? '' ) === 'cover' ) ? 'cover' : 'contain';
	$p['align']   = in_array( ( $c['align'] ?? '' ), array( 'center', 'right' ), true ) ? $c['align'] : 'left';
	$p['btn_op']  = ( ( $c['button'] ?? '' ) === 'hover' ) ? '0' : '1';
	// Sabit-genişlikli yıldız bloğu text-align ile hizalanmaz → merkez=iki yan auto, sağ=sol auto (sağa iter).
	$p['star_mi'] = ( 'center' === $p['align'] ) ? 'auto' : ( ( 'right' === $p['align'] ) ? 'auto 0' : '0' );
	return $p;
}
