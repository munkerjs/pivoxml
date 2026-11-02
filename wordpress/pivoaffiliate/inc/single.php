<?php
/**
 * Ürün detayı: woocommerce/content-single-product.php harici üründe parts/<ad>.php bölümlerini sırayla basar.
 * Her bölüm boş veride hiçbir şey basmaz. SSS → FAQPage JSON-LD.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** parts/<ad>.php'yi $pa (ürün verisi) ve $product ile çalıştırır. */
function pa_part( string $name, array $pa ): void {
	global $product;
	$file = PA_DIR . '/parts/' . preg_replace( '/[^a-z\-]/', '', $name ) . '.php';
	if ( is_file( $file ) ) {
		include $file;
	}
}

/** Metin anahtarı (Pivomart pm_txt) — Pivomart yoksa anahtarın kendisi. */
function pa_t( string $key, array $vars = array() ): string {
	return function_exists( 'pm_txt' ) ? pm_txt( $key, $vars ) : $key;
}

/** Ana buton: kimlikli Amazon linki, yeni sekme, sponsored. */
function pa_buy_button( $product, string $text_key = 'pa_buy', string $class = '' ): string {
	$url = pa_buy_url( $product );
	if ( '' === $url ) {
		return '';
	}
	$text = pa_t( $text_key );
	return '<a class="pm-btn pm-btn--primary pa-buy ' . esc_attr( $class ) . '" href="' . esc_url( $url ) . '" data-pa-buy="' . esc_attr( $text_key ) . '"' . pa_link_attrs( $product ) . '>'
		. '<span>' . esc_html( '' !== $text ? $text : $product->single_add_to_cart_text() ) . '</span>'
		. ( function_exists( 'pm_icon' ) ? pm_icon( 'external-link' ) : '' ) . '</a>';
}

/** Uzun inceleme metnindeki H2'lerden içindekiler; başlıklara id verilmiş içeriği döndürür. */
function pa_review_with_toc( string $html ): array {
	$toc  = array();
	$used = array();
	$html = (string) preg_replace_callback(
		'#<h2([^>]*)>(.*?)</h2>#is',
		static function ( $m ) use ( &$toc, &$used ) {
			$text = trim( wp_strip_all_tags( $m[2] ) );
			if ( '' === $text ) {
				return $m[0];
			}
			if ( preg_match( '/\bid=["\']([^"\']+)["\']/', $m[1], $idm ) ) {
				$id = $idm[1];
			} else {
				$base = sanitize_title( $text ) ?: 'bolum';
				$id   = $base;
				for ( $i = 2; isset( $used[ $id ] ); $i++ ) {
					$id = $base . '-' . $i;
				}
				$m[1] .= ' id="' . esc_attr( $id ) . '"';
			}
			$used[ $id ] = true;
			$toc[]       = array( 'id' => $id, 'text' => $text );
			return '<h2' . $m[1] . '>' . $m[2] . '</h2>';
		},
		$html
	);
	return array( 'html' => $html, 'toc' => count( $toc ) >= 3 ? $toc : array() );
}

/** SSS → FAQPage yapısal verisi (yalnız sayfada görünen sorular). */
function pa_faq_jsonld( array $faq ): void {
	if ( ! $faq ) {
		return;
	}
	$data = array(
		'@context'   => 'https://schema.org',
		'@type'      => 'FAQPage',
		'mainEntity' => array_map(
			static fn( $f ) => array( '@type' => 'Question', 'name' => $f['q'], 'acceptedAnswer' => array( '@type' => 'Answer', 'text' => $f['a'] ) ),
			$faq
		),
	);
	echo '<script type="application/ld+json">' . wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG ) . '</script>'; // phpcs:ignore WordPress.Security.EscapeOutput
}

/** Ortaklık açıklaması (Amazon zorunlu): footer'da her sayfada. */
add_action(
	'wp_footer',
	static function () {
		$t = pa_t( 'pa_disclosure' );
		if ( '' !== $t && 'pa_disclosure' !== $t ) {
			echo '<p class="pa-disclosure pa-disclosure--site">' . esc_html( $t ) . '</p>';
		}
	},
	5
);
