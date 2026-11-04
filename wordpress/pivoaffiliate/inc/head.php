<?php
/**
 * Ölçüm (GA4, GTM, Clarity, Meta Pixel, doğrulama meta etiketleri), özel kod (CSS / head / body / footer) ve hız ayarları
 * (1.4.0). Ölçüm `measure.delay` açıkken <script type="text/plain" data-pa-delay> olarak basılır; pa.js ilk etkileşimde ya da
 * 4 sn sonra çalıştırır (ilk boyamayı geciktirmez). Kimlikler şemada desenle doğrulanır; burada ayrıca kaçışlıdır.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Ölçüm betiği: gecikmeli ya da normal. $src doluysa harici, değilse satır içi. */
function pa_measure_script( string $inline = '', string $src = '' ): string {
	$delay = (bool) pa_opt( 'measure.delay', true );
	if ( '' !== $src ) {
		return $delay
			? '<script type="text/plain" data-pa-delay data-src="' . esc_url( $src ) . '"></script>'
			: '<script async src="' . esc_url( $src ) . '"></script>';
	}
	return '<script' . ( $delay ? ' type="text/plain" data-pa-delay' : '' ) . '>' . $inline . '</script>';
}

add_action(
	'wp_head',
	static function () {
		$m   = (array) pa_opt( 'measure', array() );
		$out = array();
		foreach ( array( 'gsc' => 'google-site-verification', 'bing' => 'msvalidate.01', 'yandex' => 'yandex-verification', 'pinterest' => 'p:domain_verify' ) as $k => $name ) {
			if ( ! empty( $m[ $k ] ) ) {
				$out[] = '<meta name="' . esc_attr( $name ) . '" content="' . esc_attr( (string) $m[ $k ] ) . '">';
			}
		}
		if ( pa_opt( 'speed.dns', true ) && ( ! empty( $m['ga4'] ) || ! empty( $m['gtm'] ) ) ) {
			$out[] = '<link rel="preconnect" href="https://www.googletagmanager.com">';
		}
		$ga4 = preg_match( '~^G-[A-Z0-9]{4,16}$~', (string) ( $m['ga4'] ?? '' ) ) ? (string) $m['ga4'] : '';
		if ( '' !== $ga4 ) {
			$out[] = pa_measure_script( '', 'https://www.googletagmanager.com/gtag/js?id=' . rawurlencode( $ga4 ) );
			$out[] = pa_measure_script( 'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());gtag("config",' . wp_json_encode( $ga4 ) . ');' );
		}
		$gtm = preg_match( '~^GTM-[A-Z0-9]{4,12}$~', (string) ( $m['gtm'] ?? '' ) ) ? (string) $m['gtm'] : '';
		if ( '' !== $gtm ) {
			$out[] = pa_measure_script( '(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({"gtm.start":new Date().getTime(),event:"gtm.js"});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!="dataLayer"?"&l="+l:"";j.async=true;j.src="https://www.googletagmanager.com/gtm.js?id="+i+dl;f.parentNode.insertBefore(j,f);})(window,document,"script","dataLayer",' . wp_json_encode( $gtm ) . ');' );
		}
		$clarity = preg_match( '~^[a-z0-9]{6,16}$~', (string) ( $m['clarity'] ?? '' ) ) ? (string) $m['clarity'] : '';
		if ( '' !== $clarity ) {
			$out[] = pa_measure_script( '(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",' . wp_json_encode( $clarity ) . ');' );
		}
		$px = preg_match( '~^[0-9]{6,24}$~', (string) ( $m['meta_pixel'] ?? '' ) ) ? (string) $m['meta_pixel'] : '';
		if ( '' !== $px ) {
			$out[] = pa_measure_script( '!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");fbq("init",' . wp_json_encode( $px ) . ');fbq("track","PageView");' );
		}
		if ( $out ) {
			echo implode( "\n", $out ) . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- yukarıda kaçışlı/doğrulanmış.
		}
		$head = (string) pa_opt( 'code.head', '' );
		if ( '' !== trim( $head ) ) {
			echo $head . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- yönetici özel kodu.
		}
	},
	20
);

add_action(
	'wp_body_open',
	static function () {
		$gtm = (string) pa_opt( 'measure.gtm', '' );
		if ( preg_match( '~^GTM-[A-Z0-9]{4,12}$~', $gtm ) ) {
			echo '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=' . esc_attr( rawurlencode( $gtm ) ) . '" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>' . "\n";
		}
		$body = (string) pa_opt( 'code.body', '' );
		if ( '' !== trim( $body ) ) {
			echo $body . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- yönetici özel kodu.
		}
	},
	5
);

add_action(
	'wp_footer',
	static function () {
		$foot = (string) pa_opt( 'code.footer', '' );
		if ( '' !== trim( $foot ) ) {
			echo $foot . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- yönetici özel kodu.
		}
	},
	99
);

// Özel CSS: tema stilinden ve belirteçlerden SONRA (üstüne yazabilsin).
add_action(
	'wp_enqueue_scripts',
	static function () {
		$css = (string) pa_opt( 'code.css', '' );
		if ( '' !== trim( $css ) ) {
			wp_add_inline_style( 'pa', $css );
		}
	},
	20
);

// Hız: sonraki sayfayı önceden yükleme (WordPress ≥6.8 Speculation Rules) — ortaklık/dış bağlantılar zaten kapsam dışı.
add_filter(
	'wp_speculation_rules_configuration',
	static function ( $config ) {
		$mode = (string) pa_opt( 'speed.prefetch', 'moderate' );
		if ( 'off' === $mode ) {
			return null;
		}
		return array( 'mode' => 'prefetch', 'eagerness' => 'conservative' === $mode ? 'conservative' : 'moderate' );
	}
);

// WordPress "sizes=auto" + contain-intrinsic-size 3000×1500 tembel görsellerin kutudan taşmasına yol açıyordu → kapalı.
add_filter( 'wp_img_tag_add_auto_sizes', '__return_false' );

add_action(
	'init',
	static function () {
		if ( pa_opt( 'speed.embeds', true ) ) {
			remove_action( 'wp_head', 'wp_oembed_add_discovery_links' );
			remove_action( 'wp_head', 'wp_oembed_add_host_js' );
		}
	}
);

add_action(
	'wp_enqueue_scripts',
	static function () {
		if ( pa_opt( 'speed.embeds', true ) ) {
			wp_deregister_script( 'wp-embed' );
		}
	},
	100
);

// WooCommerce blok stilleri (wc-blocks*.css) — bu sitede blok kullanılmıyorsa hiç basılmaz (tutamaç adları sürümle değişiyor).
add_filter(
	'style_loader_tag',
	static function ( $tag, $handle, $href ) {
		if ( pa_opt( 'speed.wc_blocks', true ) && ! is_admin() && ( str_contains( (string) $href, '/woocommerce/assets/client/blocks/' ) || str_starts_with( (string) $handle, 'wc-blocks' ) ) && ! pa_needs_block_styles() ) {
			return '';
		}
		return $tag;
	},
	10,
	3
);

/** İlk büyük görsel öznitelikleri (hero / ürün galerisi). */
function pa_lcp_attrs(): array {
	return pa_opt( 'speed.preload_lcp', true ) ? array( 'loading' => 'eager', 'fetchpriority' => 'high' ) : array( 'loading' => 'eager' );
}
