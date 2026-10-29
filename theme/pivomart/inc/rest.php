<?php
/**
 * Okuma uçları (pivomart/v1): yalnız yayımlanmış ve katalogda görünür ürünler; HTML sunucuda kaçışlı üretilir.
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'pivomart/v1',
			'/products',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'args'                => array( 'ids' => array( 'type' => 'string', 'required' => true ) ),
				'callback'            => static function ( WP_REST_Request $r ) {
					$ids  = array_slice( array_values( array_unique( array_filter( array_map( 'absint', explode( ',', (string) $r->get_param( 'ids' ) ) ) ) ) ), 0, 24 );
					$html = '';
					$out  = array();
					wc_set_loop_prop( 'name', (string) ( $r->get_param( 'list' ) ? sanitize_key( $r->get_param( 'list' ) ) : 'pm_rest' ) );
					foreach ( $ids as $id ) {
						$p = wc_get_product( $id );
						if ( ! $p || 'publish' !== $p->get_status() || ! $p->is_visible() ) {
							continue;
						}
						$html .= Render::structural( 'product-card', array( 'product' => $p ) );
						$out[] = $id;
					}
					$res = rest_ensure_response( array( 'ids' => $out, 'html' => $html ) );
					$res->header( 'Cache-Control', 'public, max-age=300' );
					return $res;
				},
			)
		);
	}
);
