<?php
/**
 * Düzen yuvaları: pm_layout yazı türü (post_content = düzen JSON'u, meta _pm_slot). Revizyonlar açık → geçmiş/geri alma.
 * Yuvalar: home, archive_top, archive_bottom, product_bottom, page:<ID>, campaign:<slug>.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Slots {

	const TYPE = 'pm_layout';

	public static function register(): void {
		register_post_type(
			self::TYPE,
			array(
				'label'        => 'Pivomart düzenleri',
				'public'       => false,
				'show_ui'      => false,
				'supports'     => array( 'title', 'revisions' ),
				'can_export'   => true,
				'rewrite'      => false,
				'capabilities' => pm_cpt_caps( 'edit_theme_options' ),
				'map_meta_cap' => true,
			)
		);
	}

	public static function valid_slot( string $slot ): bool {
		return (bool) preg_match( '/^(home|footer|archive_top|archive_bottom|product_bottom|page:\d+|campaign:[a-z0-9-]{1,40})$/', $slot );
	}

	/** Yuvanın düzen yazısı (yayımlanmış). */
	public static function post( string $slot ): ?\WP_Post {
		$q = get_posts(
			array(
				'post_type'      => self::TYPE,
				'post_status'    => 'publish',
				'posts_per_page' => 1,
				'meta_key'       => '_pm_slot', // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value'     => $slot, // phpcs:ignore WordPress.DB.SlowDBQuery
				'no_found_rows'  => true,
			)
		);
		return $q ? $q[0] : null;
	}

	/** Doğrulanmış düzen (yoksa null). İstek içi bellek. */
	public static function get( string $slot ): ?array {
		static $mem = array();
		if ( array_key_exists( $slot, $mem ) ) {
			return $mem[ $slot ];
		}
		$p = self::post( $slot );
		if ( ! $p ) {
			return $mem[ $slot ] = null;
		}
		$raw = json_decode( (string) $p->post_content, true );
		return $mem[ $slot ] = Layout::validate( is_array( $raw ) ? $raw : array(), array( Registry::class, 'has_variant' ) );
	}

	/** Kaydet (çağıran yetki + nonce kontrolünü yapmış olmalı). */
	public static function save( string $slot, array $layout, string $title = '' ): int {
		if ( ! self::valid_slot( $slot ) ) {
			return 0;
		}
		$clean = Layout::validate( $layout, array( Registry::class, 'has_variant' ) );
		// Bileşen alanları kayıtta da temizlenir (yalnız çizimde değil): içe aktarılan/elle yazılan JSON'daki zararlı
		// HTML yönetim ekranındaki düzenleyiciye ulaşmasın.
		foreach ( $clean['sections'] as &$sec ) {
			foreach ( $sec['items'] as &$it ) {
				$c       = Registry::get( $it['c'] );
				$it['p'] = $c ? Schema::sanitize( $c['fields'], $it['p'], Schema::wp_ctx() ) : array();
			}
			unset( $it );
		}
		unset( $sec );
		$json  = wp_json_encode( $clean, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
		$p     = self::post( $slot );
		$data  = array(
			'post_type'    => self::TYPE,
			'post_status'  => 'publish',
			'post_title'   => $title ? $title : $slot,
			'post_content' => wp_slash( (string) $json ),
		);
		if ( $p ) {
			$data['ID'] = $p->ID;
			$id         = wp_update_post( $data );
		} else {
			$id = wp_insert_post( $data );
			if ( $id && ! is_wp_error( $id ) ) {
				update_post_meta( $id, '_pm_slot', $slot );
			}
		}
		Cache::bump( 'settings' );
		do_action( 'litespeed_purge_all' );
		return is_wp_error( $id ) ? 0 : (int) $id;
	}

	/** Bu istekte render edilecek yuvalar. */
	public static function for_request(): array {
		$slots = array( 'footer' ); // Footer düzeni her sayfada (varsa).
		if ( is_front_page() ) {
			$slots[] = 'home';
		}
		if ( is_page() ) {
			$slots[] = 'page:' . get_queried_object_id();
		}
		return $slots;
	}

	public static function render( string $slot ): string {
		$l = self::get( $slot );
		return $l ? Render::layout( $l ) : '';
	}

	public static function hooks(): void {
		add_action( 'init', array( self::class, 'register' ) );
		// Varlık paketi: yuvalardaki bileşenler head'den ÖNCE bilinir.
		add_filter(
			'pm_request_components',
			static function ( array $ids ) {
				foreach ( self::for_request() as $slot ) {
					$l = self::get( $slot );
					if ( $l ) {
						$ids = array_merge( $ids, Layout::components( $l ) );
						if ( in_array( 'product-showcase', $ids, true ) ) {
							$ids[] = 'product-card';
						}
					}
				}
				return $ids;
			}
		);
	}
}
