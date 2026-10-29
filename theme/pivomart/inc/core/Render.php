<?php
/**
 * Render hattı: öğe → props temizliği (Schema) → (önbellekli) components/<id>/render.php.
 * Bir bileşenin hatası sayfayı düşürmez: WP_DEBUG'da HTML yorumu, canlıda boş çıktı.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Render {

	/**
	 * @param array $item ['c' => id, 'v' => varyant, 'p' => props, 'id' => öğe kimliği]
	 * @param array $ctx  Çalışma zamanı bağlamı (ör. ['product' => WC_Product]) — önbellek anahtarına girmez,
	 *                    bu yüzden bağlam taşıyan bileşenler cache.ttl = 0 olmalıdır.
	 */
	public static function component( array $item, array $ctx = array() ): string {
		$c = Registry::get( (string) ( $item['c'] ?? '' ) );
		if ( ! $c ) {
			return self::fail( 'bilinmeyen bileşen: ' . ( $item['c'] ?? '' ) );
		}
		$variant = in_array( $item['v'] ?? '', $c['variant_ids'], true ) ? $item['v'] : $c['variant_ids'][0];
		$props   = Schema::sanitize( $c['fields'], is_array( $item['p'] ?? null ) ? $item['p'] : array(), Schema::wp_ctx() );
		Assets::add( array( $c['id'] ) );
		$run = static function () use ( $c, $variant, $props, $item, $ctx ) {
			return self::run( $c, $variant, $props, $item, $ctx );
		};
		if ( $c['cache']['ttl'] > 0 && ! $ctx ) {
			$key = 'c-' . md5( wp_json_encode( array( $c['id'], $variant, $props, $item['id'] ?? '' ) ) . Cache::vary_key( array_merge( array( 'settings' ), $c['cache']['vary'] ) ) . PM_VERSION );
			return Cache::fragment( $key, $c['cache']['ttl'], $run );
		}
		return $run();
	}

	private static function run( array $c, string $variant, array $props, array $item, array $ctx ): string {
		$file = $c['dir'] . '/render.php';
		if ( ! is_file( $file ) ) {
			return self::fail( $c['id'] . ': render.php yok' );
		}
		$level = ob_get_level();
		ob_start();
		try {
			( static function ( $__file, $props, $variant, $item, $ctx, $component ) {
				include $__file;
			} )( $file, $props, $variant, $item, $ctx, $c );
			return (string) ob_get_clean();
		} catch ( \Throwable $e ) {
			while ( ob_get_level() > $level ) {
				ob_end_clean();
			}
			return self::fail( $c['id'] . ': ' . $e->getMessage() . ' @' . basename( $e->getFile() ) . ':' . $e->getLine() );
		}
	}

	/** Bileşenin varyant şablonunu dahil eder (render.php içinden çağrılır). */
	public static function variant( array $component, string $variant, array $vars ): void {
		$file = $component['dir'] . '/variants/' . $variant . '.php';
		if ( ! is_file( $file ) ) {
			$file = $component['dir'] . '/variants/' . $component['variant_ids'][0] . '.php';
		}
		( static function ( $__file, $__vars ) {
			extract( $__vars, EXTR_SKIP ); // phpcs:ignore WordPress.PHP.DontExtract
			include $__file;
		} )( $file, $vars );
	}

	/** Ayarlardan seçilen yapısal bileşen (header, footer, kart…). */
	public static function structural( string $id, array $ctx = array() ): string {
		$key = array(
			'announcement-bar' => 'announcement',
			'mobile-chrome'    => 'mobile',
			'product-card'     => 'card',
			'archive-body'     => 'archive',
		)[ $id ] ?? $id;
		return self::component(
			array(
				'id' => $id,
				'c'  => $id,
				'v'  => (string) Settings::get( $key . '.variant', '' ),
				'p'  => (array) Settings::get( $key . '.props', array() ),
			),
			$ctx
		);
	}

	public static function layout( array $layout ): string {
		$html = '';
		foreach ( $layout['sections'] ?? array() as $s ) {
			$inner = '';
			foreach ( $s['items'] as $it ) {
				$inner .= '<div class="' . esc_attr( Layout::item_classes( $it ) ) . '" data-pm-item="' . esc_attr( $it['id'] ) . '">' . self::component( $it ) . '</div>';
			}
			$html .= '<section class="' . esc_attr( Layout::section_classes( $s ) ) . '" id="' . esc_attr( 'pm-' . $s['id'] ) . '"><div class="pm-grid">' . $inner . '</div></section>';
		}
		return $html;
	}

	private static function fail( string $msg ): string {
		if ( function_exists( 'error_log' ) && defined( 'WP_DEBUG' ) && WP_DEBUG ) {
			error_log( '[pivomart] ' . $msg ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions
			return '<!-- pivomart: ' . esc_html( $msg ) . ' -->';
		}
		return '';
	}
}
