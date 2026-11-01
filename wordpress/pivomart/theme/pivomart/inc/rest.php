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
					$rows = 'rows' === $r->get_param( 'format' ); // Favoriler çekmecesi: kart HTML'i yerine düz veri.
					$data = array();
					wc_set_loop_prop( 'name', (string) ( $r->get_param( 'list' ) ? sanitize_key( $r->get_param( 'list' ) ) : 'pm_rest' ) );
					foreach ( $ids as $id ) {
						$p = wc_get_product( $id );
						if ( ! $p || 'publish' !== $p->get_status() || ! $p->is_visible() || post_password_required( $p->get_id() ) ) {
							continue;
						}
						$out[] = $id;
						if ( $rows ) {
							$img  = wp_get_attachment_image_src( (int) $p->get_image_id(), PM_IMG );
							$args = apply_filters( 'woocommerce_loop_add_to_cart_args', array( 'quantity' => 1 ), $p );
							$data[] = array(
								'id'    => $id,
								'name'  => wp_strip_all_tags( $p->get_name() ),
								'url'   => $p->get_permalink(),
								'img'   => $img ? $img[0] : '',
								'price' => wp_strip_all_tags( html_entity_decode( (string) $p->get_price_html() ) ),
								'stock' => $p->is_in_stock(),
								'ajax'  => $p->is_type( 'simple' ) && $p->is_purchasable() && $p->is_in_stock(),
								'qty'   => max( 1, (int) ( $args['quantity'] ?? 1 ) ),
							);
							continue;
						}
						$html .= Render::structural( 'product-card', array( 'product' => $p ) );
					}
					$res = rest_ensure_response( $rows ? array( 'ids' => $out, 'items' => $data ) : array( 'ids' => $out, 'html' => $html ) );
					$res->header( 'Cache-Control', 'public, max-age=300' );
					return $res;
				},
			)
		);
		register_rest_route(
			'pivomart/v1',
			'/quick-view/(?P<id>\\d+)',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => static function ( WP_REST_Request $r ) {
					$p = wc_get_product( (int) $r['id'] );
					if ( ! $p || 'publish' !== $p->get_status() || ! $p->is_visible() || post_password_required( $p->get_id() ) ) {
						return new WP_Error( 'pm_404', 'Ürün bulunamadı.', array( 'status' => 404 ) );
					}
					$img   = wp_get_attachment_image_src( (int) $p->get_image_id(), 'woocommerce_single' );
					$brand = pm_display_brand( $p );
					$res   = rest_ensure_response(
						array(
							'id'        => $p->get_id(),
							'name'      => wp_strip_all_tags( $p->get_name() ),
							'url'       => $p->get_permalink(),
							'img'       => $img ? $img[0] : wc_placeholder_img_src( 'woocommerce_single' ),
							'brand'     => $brand ? $brand['name'] : '',
							'sku'       => (string) $p->get_sku(),
							'price'     => wp_strip_all_tags( html_entity_decode( $p->get_price_html() ) ),
							'excerpt'   => wp_trim_words( wp_strip_all_tags( $p->get_short_description() ? $p->get_short_description() : $p->get_description() ), 40 ),
							'in_stock'  => $p->is_in_stock(),
							'ajax'      => $p->is_type( 'simple' ) && $p->is_purchasable() && $p->is_in_stock(),
							'badges'    => pm_card_data( $p )['badges'],
						)
					);
					$res->header( 'Cache-Control', 'public, max-age=300' );
					return $res;
				},
			)
		);
	}
);
