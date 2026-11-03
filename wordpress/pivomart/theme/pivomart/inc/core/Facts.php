<?php
/**
 * Mağaza bilgileri ("facts") — kargo eşiği/ücreti, iade süresi, işletme kimliği için TEK kaynak.
 * Kargo değerleri canlı olarak WooCommerce kargo yöntemlerinden okunur; hiçbir metne rakam elle yazılmaz.
 * Değer yoksa onu kullanan metin hiç gösterilmez (yanlış rakam yerine sessizlik).
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Facts {

	const MONEY = array( 'ucretsiz_kargo_esigi', 'kargo_ucreti', 'kalan_tutar' );

	/** @var array|null */
	private static $cache = null;

	/**
	 * "{anahtar}" yer tutucularını doldurur. Kullanılan bir yer tutucunun değeri null/boşsa null döner.
	 *
	 * @param callable $money fn(float): string
	 */
	public static function fill( string $tpl, array $facts, callable $money ): ?string {
		$missing = false;
		$out     = preg_replace_callback(
			'/\{([a-z_]+)\}/',
			static function ( $m ) use ( $facts, $money, &$missing ) {
				if ( ! array_key_exists( $m[1], $facts ) ) {
					return $m[0];
				}
				$v = $facts[ $m[1] ];
				if ( null === $v || '' === $v ) {
					$missing = true;
					return '';
				}
				return in_array( $m[1], self::MONEY, true ) ? $money( (float) $v ) : (string) $v;
			},
			$tpl
		);
		return $missing ? null : $out;
	}

	/**
	 * Zengin metin (HTML) içinde yer tutucu doldurma: her blok (<p>, <li>, <h2>-<h4>) ayrı doldurulur; bilgisi eksik blok
	 * atılır (düz metindeki "eksik satır gizlenir" kuralının HTML karşılığı). Değerler HTML kaçışlı yazılır. Blok dışındaki
	 * yer tutucu bilgisi yoksa silinir.
	 */
	public static function fill_html( string $html, array $facts, callable $money ): string {
		$esc   = array_map( static fn( $v ) => is_string( $v ) ? htmlspecialchars( $v, ENT_QUOTES, 'UTF-8' ) : $v, $facts );
		$money = static fn( float $f ) => htmlspecialchars( (string) $money( $f ), ENT_QUOTES, 'UTF-8' );
		$out   = (string) preg_replace_callback(
			'#<(p|li|h[2-4])(\b[^>]*)>(.*?)</\1>#is',
			static function ( $m ) use ( $esc, $money ) {
				$in = self::fill( $m[3], $esc, $money );
				return null === $in ? '' : '<' . $m[1] . $m[2] . '>' . $in . '</' . $m[1] . '>';
			},
			$html
		);
		$out = (string) preg_replace( '#<(ul|ol)\b[^>]*>\s*</\1>#i', '', $out ); // Tüm maddeleri atılan liste kalmasın.
		return (string) preg_replace_callback(
			'/\{([a-z_]+)\}/',
			static function ( $m ) use ( $esc, $money ) {
				$r = self::fill( $m[0], $esc, $money );
				return null === $r ? '' : $r;
			},
			$out
		);
	}

	/** Zengin metin mi (HTML etiketi içeriyor mu)? Eski düz metin ayarları satır satır işlenmeye devam eder. */
	public static function is_html( string $v ): bool {
		return (bool) preg_match( '/<(p|ul|ol|li|br|strong|b|em|a|h[2-4])\b/i', $v );
	}

	public static function progress( float $subtotal, ?float $min, bool $unlocked ): ?array {
		if ( null === $min || $min <= 0 ) {
			return null;
		}
		if ( $unlocked || $subtotal >= $min ) {
			return array( 'state' => 'free', 'remaining' => 0.0, 'percent' => 100 );
		}
		return array(
			'state'     => 'progress',
			'remaining' => round( $min - $subtotal, 2 ),
			'percent'   => (int) floor( max( 0, $subtotal ) / $min * 100 ),
		);
	}

	/**
	 * Kargo yöntemlerinden değerler (saf). $methods: [{id, enabled, settings}]
	 */
	public static function from_methods( array $methods ): array {
		$out = array( 'ucretsiz_kargo_esigi' => null, 'ucretsiz_kargo_indirim_sonrasi' => true, 'kargo_ucreti' => null, 'kargo_firmasi' => null, 'kargo_vergili' => false );
		foreach ( $methods as $m ) {
			if ( empty( $m['enabled'] ) ) {
				continue;
			}
			$s = (array) ( $m['settings'] ?? array() );
			if ( 'free_shipping' === $m['id'] && null === $out['ucretsiz_kargo_esigi'] && in_array( $s['requires'] ?? '', array( 'min_amount', 'either' ), true ) && is_numeric( $s['min_amount'] ?? null ) && (float) $s['min_amount'] > 0 ) {
				$out['ucretsiz_kargo_esigi']           = (float) $s['min_amount'];
				$out['ucretsiz_kargo_indirim_sonrasi'] = 'yes' !== ( $s['ignore_discounts'] ?? 'no' );
			}
			if ( 'flat_rate' === $m['id'] && null === $out['kargo_firmasi'] ) {
				$cost                 = trim( (string) ( $s['cost'] ?? '' ) );
				$out['kargo_ucreti']  = is_numeric( str_replace( ',', '.', $cost ) ) ? (float) str_replace( ',', '.', $cost ) : null;
				$out['kargo_firmasi'] = '' !== trim( (string) ( $s['title'] ?? '' ) ) ? trim( (string) $s['title'] ) : null;
				$out['kargo_vergili'] = 'taxable' === ( $s['tax_status'] ?? 'taxable' ); // Woo varsayılanı: vergilendirilir.
			}
		}
		return $out;
	}

	/** WordPress: tüm mağaza bilgileri (istek başına bir kez). */
	public static function all(): array {
		if ( null !== self::$cache ) {
			return self::$cache;
		}
		$methods = array();
		if ( class_exists( '\WC_Shipping_Zones' ) ) {
			$zone_id = (int) Settings::get( 'facts.zone_id', 0 );
			$zones   = \WC_Shipping_Zones::get_zones();
			$zone    = null;
			foreach ( $zones as $z ) {
				if ( ( $zone_id && (int) $z['id'] === $zone_id ) || ( ! $zone_id && ! empty( $z['shipping_methods'] ) ) ) {
					$zone = $z;
					break;
				}
			}
			foreach ( (array) ( $zone['shipping_methods'] ?? array() ) as $sm ) {
				$methods[] = array( 'id' => $sm->id, 'enabled' => 'yes' === $sm->enabled, 'settings' => (array) $sm->instance_settings );
			}
		}
		$f    = (array) Settings::get( 'facts', array() );
		$self = array();
		foreach ( array( 'kesim_saati', 'hazirlik_gunu', 'iade_suresi', 'iade_kargo', 'unvan', 'adres', 'telefon', 'eposta', 'mersis', 'vergi', 'whatsapp', 'calisma_saatleri', 'iade_firmalari' ) as $k ) {
			$v          = $f[ $k ] ?? null;
			$self[ $k ] = ( null === $v || '' === $v ) ? null : $v;
		}
		$ship = self::from_methods( $methods );
		// Kargo yöntemi "vergilendirilir" ve fiyatlar KDV dahil gösteriliyorsa ücret, müşterinin ödeyeceği KDV dahil tutar.
		if ( $ship['kargo_vergili'] && null !== $ship['kargo_ucreti'] && function_exists( 'wc_tax_enabled' ) && wc_tax_enabled() && 'incl' === get_option( 'woocommerce_tax_display_cart' ) && class_exists( '\WC_Tax' ) ) {
			$rates = array_filter( \WC_Tax::get_base_tax_rates( '' ), static fn( $r ) => 'yes' === ( $r['shipping'] ?? 'no' ) );
			$ship['kargo_ucreti'] = round( $ship['kargo_ucreti'] + array_sum( \WC_Tax::calc_tax( $ship['kargo_ucreti'], $rates, false ) ), 2 );
		}
		self::$cache = apply_filters( 'pm_facts', array_merge( $ship, $self ) );
		return self::$cache;
	}

	public static function get( string $key ) {
		return self::all()[ $key ] ?? null;
	}

	public static function money( float $v ): string {
		// Tam tutarlar kuruşsuz yazılır (2.500₺); kuruşlu tutarlar WooCommerce ondalık ayarıyla.
		$args = floor( $v ) === $v ? array( 'decimals' => 0 ) : array();
		return function_exists( 'wc_price' ) ? wp_strip_all_tags( html_entity_decode( wc_price( $v, $args ) ) ) : number_format( $v, floor( $v ) === $v ? 0 : 2, ',', '.' ) . ' ₺';
	}

	/** Tema metni → doldurulmuş düz metin ya da null. */
	public static function text( string $tpl, array $extra = array() ): ?string {
		return self::fill( $tpl, array_merge( self::all(), $extra ), array( self::class, 'money' ) );
	}

	/** Sepet ücretsiz kargo durumu (WooCommerce ile aynı tutar). */
	public static function cart_progress(): ?array {
		if ( ! function_exists( 'WC' ) || ! WC()->cart ) {
			return null;
		}
		$cart     = WC()->cart;
		$subtotal = (float) $cart->get_displayed_subtotal();
		if ( self::get( 'ucretsiz_kargo_indirim_sonrasi' ) ) {
			$subtotal -= (float) $cart->get_discount_total();
			if ( $cart->display_prices_including_tax() ) {
				$subtotal -= (float) $cart->get_discount_tax();
			}
		}
		$unlocked = (bool) apply_filters( 'vt_cart_free_shipping_unlocked', false );
		$unlocked = (bool) apply_filters( 'pm_cart_free_shipping_unlocked', $unlocked );
		return self::progress( max( 0.0, $subtotal ), self::get( 'ucretsiz_kargo_esigi' ), $unlocked );
	}

	public static function shortcode( $atts ): string {
		$key = is_array( $atts ) ? sanitize_key( $atts['anahtar'] ?? '' ) : '';
		$v   = '' !== $key ? self::get( $key ) : null;
		if ( null === $v || is_array( $v ) ) {
			return '';
		}
		return in_array( $key, self::MONEY, true ) ? esc_html( self::money( (float) $v ) ) : esc_html( (string) $v );
	}

	/** Kargo/vergi/mağaza bilgisi değişince her yerde güncellensin: parça önbelleği + LiteSpeed temizliği. */
	public static function hooks(): void {
		add_shortcode( 'pm_bilgi', array( self::class, 'shortcode' ) );
		$flush = static function () {
			Cache::bump( 'settings' );
			do_action( 'litespeed_purge_all' );
		};
		foreach ( array( 'woocommerce_shipping_zone_method_added', 'woocommerce_shipping_zone_method_deleted', 'woocommerce_shipping_zone_method_status_toggled', 'woocommerce_after_shipping_zone_object_save', 'woocommerce_delete_shipping_zone' ) as $h ) {
			add_action( $h, $flush );
		}
		add_action( 'updated_option', static function ( $name ) use ( $flush ) {
			if ( preg_match( '/^woocommerce_(free_shipping|flat_rate)_\d+_settings$/', $name ) || in_array( $name, array( 'woocommerce_calc_taxes', 'woocommerce_prices_include_tax', 'woocommerce_tax_display_shop', 'woocommerce_tax_display_cart', 'woocommerce_bacs_accounts', 'woocommerce_bacs_settings', Settings::OPTION ), true ) ) {
				$flush();
			}
		} );
	}
}
