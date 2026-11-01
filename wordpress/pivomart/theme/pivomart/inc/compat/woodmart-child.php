<?php
/**
 * Woodmart alt temasından (woodmart-child/functions.php) kalan kısa kodların karşılıkları. Sözleşme ve bilgi
 * sayfalarındaki metinler değiştirilmeden çalışsın; değerler Pivomart Mağaza bilgilerinden (tek kaynak) gelir.
 * Aynı adlı kısa kod başka yerde tanımlıysa ona dokunulmaz.
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

add_action(
	'init',
	static function () {
		$add = static function ( string $tag, callable $fn ) {
			if ( ! shortcode_exists( $tag ) ) {
				add_shortcode( $tag, $fn );
			}
		};
		// [magaza_detay alan="adi|telefon|eposta|adres"]
		$add(
			'magaza_detay',
			static function ( $atts ) {
				$a   = shortcode_atts( array( 'alan' => 'adi' ), $atts, 'magaza_detay' );
				$map = array( 'adi' => 'unvan', 'telefon' => 'telefon', 'eposta' => 'eposta', 'adres' => 'adres' );
				$k   = $map[ sanitize_key( $a['alan'] ) ] ?? '';
				$v   = $k ? Facts::get( $k ) : null;
				if ( 'unvan' === $k && ! $v ) {
					$v = get_bloginfo( 'name' );
				}
				return null === $v ? '' : esc_html( (string) $v );
			}
		);
		// [magaza_banka_hesaplari] → banka hesapları bileşeni (WooCommerce BACS hesapları).
		$add( 'magaza_banka_hesaplari', static fn() => Render::component( array( 'id' => 'bank', 'c' => 'bank-accounts', 'v' => 'default', 'p' => array( 'text' => '', 'note' => '' ) ) ) );
		$add( 'site_url', static fn() => esc_url( home_url( '/' ) ) );
		$add( 'site_adi', static fn() => esc_html( get_bloginfo( 'name' ) ) );
		// [tarih format="tam|gun|ay|yil|saat"]
		$add(
			'tarih',
			static function ( $atts ) {
				$a  = shortcode_atts( array( 'format' => 'tam' ), $atts, 'tarih' );
				$t  = current_time( 'timestamp' );
				$ay = array( 1 => 'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık' );
				switch ( $a['format'] ) {
					case 'gun':
						return gmdate( 'd', $t );
					case 'ay':
						return $ay[ (int) gmdate( 'n', $t ) ];
					case 'yil':
						return gmdate( 'Y', $t );
					case 'saat':
						return gmdate( 'H:i', $t );
					default:
						return gmdate( 'd', $t ) . ' ' . $ay[ (int) gmdate( 'n', $t ) ] . ' ' . gmdate( 'Y', $t );
				}
			}
		);
	},
	20
);
