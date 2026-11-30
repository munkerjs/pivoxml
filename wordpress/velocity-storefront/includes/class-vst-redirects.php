<?php
/**
 * Eski ürün adresi → yeni ürün (301). PivoXML ayrı renk ürünlerini tek varyasyonlu ürüne dönüştürünce (≥0.76.0)
 * eski ürünleri taslağa alır ve `_vst_redirect_to` = yeni ürün id yazar; eski link açılınca (404) ziyaretçi ve Google
 * yeni ürün sayfasına kalıcı yönlendirilir. Hedef yayında değilse yönlendirme yapılmaz.
 *
 * @package Velocity_Storefront
 */

defined( 'ABSPATH' ) || exit;

class VST_Redirects {
	const META = '_vst_redirect_to';

	public function __construct() {
		add_action( 'template_redirect', array( $this, 'maybe_redirect' ), 1 );
	}

	public function maybe_redirect() {
		if ( ! is_404() ) {
			return;
		}
		$id   = 0;
		$slug = get_query_var( 'product' );
		if ( ! $slug ) {
			$slug = get_query_var( 'name' );
		}
		if ( $slug ) {
			$post = get_page_by_path( sanitize_title( (string) $slug ), OBJECT, 'product' );
			if ( $post ) {
				$id = (int) $post->ID;
			}
		}
		if ( ! $id ) {
			$pid = absint( get_query_var( 'p' ) );
			if ( $pid && 'product' === get_post_type( $pid ) ) {
				$id = $pid;
			}
		}
		if ( ! $id ) {
			return;
		}
		$to = absint( get_post_meta( $id, self::META, true ) );
		if ( ! $to || $to === $id || 'publish' !== get_post_status( $to ) ) {
			return;
		}
		$url = get_permalink( $to );
		if ( ! $url ) {
			return;
		}
		wp_safe_redirect( $url, 301, 'Velocity' );
		exit;
	}
}
