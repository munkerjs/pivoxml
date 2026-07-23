<?php
/**
 * Elementor layout meta'sını REST'e açar (show_in_rest).
 *
 * Elementor sayfa düzenini `_elementor_data` gibi KORUMALI (alt çizgiyle başlayan) post meta'da
 * tutar; WordPress bunları çekirdek REST'te yazmaya kapatır. Velocity SaaS app-password ile
 * bu meta'ları yazıp Elementor sayfası ÜRETEBİLSİN diye burada register_post_meta ile REST'e
 * açıyoruz. Bazı sitelerde eklentiler bunu zaten yapıyor (spike'ta muadilonline'da çalıştı);
 * bu sınıf davranışı TÜM sitelerde GARANTİ eder. Yetki: ilgili gönderiye edit_post.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Elementor_Meta
 */
class VST_Elementor_Meta {

	/**
	 * REST'e açılacak Elementor meta anahtarları (hepsi string olarak saklanır).
	 * _elementor_data: layout JSON · _elementor_edit_mode: 'builder' (render tetikleyici)
	 * _elementor_template_type: 'wp-page' vb. · _elementor_version: şema sürümü.
	 *
	 * @var string[]
	 */
	const KEYS = array(
		'_elementor_edit_mode',
		'_elementor_template_type',
		'_elementor_version',
		'_elementor_data',
	);

	/** @var string[] Meta'nın açılacağı gönderi tipleri. */
	const POST_TYPES = array( 'page', 'post', 'product', 'vst_block' );

	public function hooks() {
		// Öncelik 20: Elementor kendi kayıtlarından SONRA çalış (üzerine yazma yarışını önle).
		add_action( 'init', array( $this, 'register' ), 20 );
	}

	public function register() {
		foreach ( self::POST_TYPES as $post_type ) {
			foreach ( self::KEYS as $key ) {
				register_post_meta(
					$post_type,
					$key,
					array(
						'show_in_rest'  => true,
						'single'        => true,
						'type'          => 'string',
						'auth_callback' => static function ( $allowed, $meta_key, $post_id ) {
							// _elementor_data ham layout HTML'i taşır ve korumalı meta'yı REST'e açtığımız için
							// Elementor'un kaydetme-anı HTML sanitizasyonu atlanır. unfiltered_html şartı olmadan
							// Shop Manager/Author gibi (edit_post'u olan ama unfiltered_html'i olmayan) roller
							// stored-XSS enjekte edebilirdi. SaaS @admin ile yazar; @admin unfiltered_html'e sahiptir.
							return current_user_can( 'edit_post', $post_id ) && current_user_can( 'unfiltered_html' );
						},
					)
				);
			}
		}
	}
}
