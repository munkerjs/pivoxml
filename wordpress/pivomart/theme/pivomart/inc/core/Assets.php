<?php
/**
 * Varlık paketleme: sayfada kullanılacak bileşenler head'den ÖNCE bilinir (düzen veridir),
 * base + bileşen CSS/JS'leri tek dosyada birleştirilir: sayfa başına 1 CSS + 1 JS.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Assets {

	/** @var string[] Bu istekte kullanılacak bileşenler. */
	private static $ids = array();

	public static function key( array $ids, string $ver ): string {
		$ids = array_values( array_unique( $ids ) );
		sort( $ids );
		return substr( sha1( implode( ',', $ids ) . '|' . $ver ), 0, 16 );
	}

	public static function concat( array $files ): string {
		$out = array();
		foreach ( $files as $f ) {
			if ( is_readable( $f ) ) {
				$out[] = rtrim( (string) file_get_contents( $f ) );
			}
		}
		return implode( "\n", $out );
	}

	public static function add( array $ids ): void {
		foreach ( $ids as $id ) {
			if ( is_string( $id ) && ! in_array( $id, self::$ids, true ) ) {
				self::$ids[] = $id;
			}
		}
	}

	/** Bu istekte kullanılacak bileşenler (yapısal + şablona göre + yuva düzenleri). */
	public static function for_request(): array {
		$ids = array( 'announcement-bar', 'header', 'mobile-chrome', 'footer', 'cart-drawer', 'cookie-notice' );
		if ( function_exists( 'WC' ) ) {
			$ids[] = 'account-drawer'; // Giriş/üye ol çekmecesi + Hesabım sayfasındaki formların stili/betiği.
			$ids[] = 'wishlist-drawer';
		}
		if ( is_404() ) {
			$ids[] = 'product-showcase';
			$ids[] = 'product-card';
		}
		if ( function_exists( 'is_product' ) && is_product() ) {
			$ids[] = 'product-body';
			$ids[] = 'product-card';
		}
		if ( function_exists( 'is_woocommerce' ) && ( is_shop() || is_product_taxonomy() || ( is_search() && 'product' === get_query_var( 'post_type' ) ) ) ) {
			$ids[] = 'archive-body';
			$ids[] = 'product-card';
		}
		$ids = array_merge( $ids, self::$ids );
		return array_values( array_unique( (array) apply_filters( 'pm_request_components', $ids ) ) );
	}

	private static function paths( array $ids, string $ext ): array {
		$files = array( PM_DIR . '/assets/dist/base.' . $ext );
		foreach ( $ids as $id ) {
			$c = Registry::get( $id );
			if ( $c && ! empty( $c['assets'][ 'css' === $ext ? 'css' : 'js' ] ) ) {
				$files[] = PM_DIR . '/assets/dist/c/' . $id . '.' . $ext;
			}
		}
		// Alt tema (ör. PivoAffiliate) kendi dosyalarını aynı pakete ekler — "sayfa başına tek CSS + tek JS" korunur.
		return function_exists( 'apply_filters' ) ? (array) apply_filters( 'pm_asset_files', $files, $ext, $ids ) : $files;
	}

	/** Dosya yolu → adres (paket yazılamazsa tek tek yüklemede; alt tema dosyaları alt tema dizinindedir). */
	private static function url_of( string $f ): string {
		$child = function_exists( 'get_stylesheet_directory' ) ? get_stylesheet_directory() : '';
		if ( '' !== $child && PM_DIR !== $child && 0 === strpos( $f, $child . '/' ) ) {
			return get_stylesheet_directory_uri() . substr( $f, strlen( $child ) );
		}
		return str_replace( PM_DIR, PM_URI, $f );
	}

	/** Paket dosyasını (yoksa) yazar ve URL'sini döner; yazılamazsa null. */
	private static function bundle( array $ids, string $ext ): ?string {
		$up = wp_upload_dir( null, false );
		if ( ! empty( $up['error'] ) ) {
			return null;
		}
		$files = self::paths( $ids, $ext );
		$mt    = 0;
		foreach ( $files as $f ) {
			$mt = max( $mt, (int) @filemtime( $f ) );
		}
		$name = self::key( $files, PM_VERSION . '-' . $mt ) . '.' . $ext; // Ad, pakete giren dosyalardan: bileşen geçerliliği değişse de bayat paket kullanılmaz.
		$dir  = $up['basedir'] . '/pivomart/cache';
		$path = $dir . '/' . $name;
		if ( ! is_file( $path ) ) {
			if ( ! wp_mkdir_p( $dir ) ) {
				return null;
			}
			$tmp = $path . '.' . wp_generate_password( 6, false ) . '.tmp';
			if ( false === file_put_contents( $tmp, self::concat( $files ), LOCK_EX ) || ! rename( $tmp, $path ) ) {
				@unlink( $tmp );
				return null;
			}
		}
		return $up['baseurl'] . '/pivomart/cache/' . $name;
	}

	public static function enqueue(): void {
		$ids = self::for_request();
		$css = self::bundle( $ids, 'css' );
		$js  = self::bundle( $ids, 'js' );
		if ( $css ) {
			wp_enqueue_style( 'pivomart', $css, array(), null );
		} else {
			foreach ( self::paths( $ids, 'css' ) as $i => $f ) {
				wp_enqueue_style( 'pivomart-' . $i, self::url_of( $f ), array(), PM_VERSION );
			}
		}
		wp_add_inline_style( $css ? 'pivomart' : 'pivomart-0', self::font_face() . Tokens::css( (array) Settings::get( 'tokens', array() ), Settings::defaults()['tokens'] ) );
		if ( $js ) {
			wp_enqueue_script( 'pivomart', $js, array(), null, array( 'in_footer' => true, 'strategy' => 'defer' ) );
		} else {
			foreach ( self::paths( $ids, 'js' ) as $i => $f ) {
				wp_enqueue_script( 'pivomart-' . $i, self::url_of( $f ), array(), PM_VERSION, array( 'in_footer' => true, 'strategy' => 'defer' ) );
			}
		}
		wp_localize_script( $js ? 'pivomart' : 'pivomart-0', 'PMCFG', self::js_config() );
	}

	private static function js_config(): array {
		return (array) apply_filters(
			'pm_js_config',
			array(
				'home'    => home_url( '/' ),
				'icons'   => Icons::url(),
				'wcAjax'  => class_exists( '\WC_AJAX' ) ? \WC_AJAX::get_endpoint( '%%endpoint%%' ) : '',
				'cartUrl' => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : '',
				'store'   => esc_url_raw( rest_url( 'wc/store/v1/' ) ),
				'i18n'    => array(
					// Metinler: Pivomart → Metinler (inc/texts/site.php, js_*). PM.cfg.i18n.* eski çağıranlar için.
					'added'   => \pm_txt( 'js_added' ),
					'error'   => \pm_txt( 'js_error' ),
					'loading' => \pm_txt( 'js_loading' ),
					'more'    => \pm_txt( 'js_more' ),
				),
			)
		);
	}

	/** Kendi sunucumuzdan Inter (değişken, 100–900). Türkçe ş/ğ/İ latin-ext alt kümesindedir. */
	public static function font_face(): string {
		if ( 'Inter' !== Settings::get( 'tokens.font' ) ) {
			return '';
		}
		$base   = PM_URI . '/assets/fonts/inter-';
		$ranges = array(
			'latin'     => 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
			'latin-ext' => 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
		);
		$css = '';
		foreach ( $ranges as $sub => $range ) {
			$css .= '@font-face{font-family:"Inter";font-style:normal;font-weight:100 900;font-display:swap;src:url(' . esc_url( $base . $sub . '-wght-normal.woff2' ) . ') format("woff2");unicode-range:' . $range . '}';
		}
		return $css;
	}

	/** Font ön yüklemesi (yalnız Latin; Türkçe karakterler latin-ext'te ve unicode-range ile ayrıca gelir). */
	public static function preload(): void {
		if ( 'Inter' === Settings::get( 'tokens.font' ) ) {
			foreach ( array( 'latin', 'latin-ext' ) as $sub ) {
				printf( '<link rel="preload" href="%s" as="font" type="font/woff2" crossorigin>' . "\n", esc_url( PM_URI . '/assets/fonts/inter-' . $sub . '-wght-normal.woff2' ) );
			}
		}
	}
}
