<?php
/**
 * Ürün detay zenginleştirmeleri: aksiyon çubuğu (karşılaştır/favori/paylaş + YZ'ye sor),
 * hizmet avantaj kartları ve şirket prosedürü sekmeleri (kargo/iade/toplu alım).
 *
 * Tasarım kararı: WooCommerce şablonları override EDİLMEZ; her şey hook ile eklenir.
 * Sekme İÇERİKLERİ site geneli ayardır (`vst_settings.policy_tabs`) — SaaS tarafında AI ile
 * doldurulup eklentiye yazılır; boşsa sekme hiç basılmaz (boş sekme göstermeyiz).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/* ------------------------------------------------------------------ tahmini teslimat */

// Tahmini teslimat süresi (gün) — SaaS yayınında _vt_delivery_days meta'sı olarak gelir
// (tedarikçi ortalama teslim + ürüne özel ek gün). Kısa açıklama (20) ile sepet (30) arasında gösterilir.
add_action( 'woocommerce_single_product_summary', 'vt_product_delivery', 25 );
function vt_product_delivery() {
	global $product;
	if ( ! $product ) {
		return;
	}
	$days = (int) $product->get_meta( '_vt_delivery_days' );
	if ( $days < 1 ) {
		return;
	}
	printf(
		// _vt_delivery_days = hazırlık (tedarik) süresi → "kargoya verilir" denir; "teslimat" denirse müşteriye ulaşma süresi
		// sanılır (Merchant: hazırlık süresini gizleyip hızlı teslimat izlenimi vermek yanlış beyan).
		'<p class="vt-delivery"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 3h15v13H1zM16 8h4l3 3v5h-7"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg><span>%s <strong>%d %s</strong> %s</span></p>',
		esc_html__( 'En geç', 'velocity-theme' ),
		$days,
		esc_html__( 'iş günü', 'velocity-theme' ),
		esc_html__( 'içinde kargoya verilir', 'velocity-theme' )
	);
}

/* ------------------------------------------------------------------ aksiyon çubuğu */

// Sepete ekle formu 30. önceliktedir → aksiyonlar hemen ALTINA (35), avantaj kartları sonra (45).
add_action( 'woocommerce_single_product_summary', 'vt_product_actions', 35 );
function vt_product_actions() {
	global $product;
	if ( ! $product instanceof WC_Product ) {
		return;
	}
	$url   = get_permalink( $product->get_id() );
	$title = $product->get_name();
	// Favoriler offcanvas'ı localStorage'dan render ettiği için ürün verisini butona iliştiriyoruz.
	$img   = $product->get_image_id() ? wp_get_attachment_image_url( $product->get_image_id(), 'woocommerce_thumbnail' ) : '';
	$price = wp_strip_all_tags( $product->get_price_html() );

	echo '<div class="vt-pactions">';

	// Karşılaştır / Favori — tema-içi (localStorage); harici eklenti gerekmez. Karşılaştır header ayarıyla kapatılabilir.
	if ( vt_compare_enabled() ) {
		echo '<button type="button" class="vt-pact vt-compare-add" data-id="' . esc_attr( $product->get_id() ) . '">'
			. vt_icon( 'compare' ) . '<span>' . esc_html__( 'Compare', 'velocity-theme' ) . '</span></button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '<button type="button" class="vt-pact vt-wish-add" data-id="' . esc_attr( $product->get_id() ) . '"'
		. ' data-name="' . esc_attr( $title ) . '" data-url="' . esc_url( $url ) . '"'
		. ' data-img="' . esc_url( $img ) . '" data-price="' . esc_attr( $price ) . '">'
		. vt_icon( 'heart' ) . '<span>' . esc_html__( 'Add to Wishlist', 'velocity-theme' ) . '</span></button>'; // phpcs:ignore WordPress.Security.EscapeOutput

	// Paylaş
	echo '<div class="vt-share">';
	echo '<span class="vt-share-label">' . esc_html__( 'Share:', 'velocity-theme' ) . '</span>';
	$share = array(
		'whatsapp' => 'https://wa.me/?text=' . rawurlencode( $title . ' ' . $url ),
		'x'        => 'https://twitter.com/intent/tweet?text=' . rawurlencode( $title ) . '&url=' . rawurlencode( $url ),
		'facebook' => 'https://www.facebook.com/sharer/sharer.php?u=' . rawurlencode( $url ),
		'mail'     => 'mailto:?subject=' . rawurlencode( $title ) . '&body=' . rawurlencode( $url ),
	);
	$share_labels = array( 'whatsapp' => 'WhatsApp', 'x' => 'X', 'facebook' => 'Facebook', 'mail' => __( 'E-posta', 'velocity-theme' ) );
	foreach ( $share as $key => $href ) {
		$plabel = isset( $share_labels[ $key ] ) ? $share_labels[ $key ] : ucfirst( $key );
		echo '<a class="vt-share-btn" href="' . esc_url( $href ) . '" target="_blank" rel="noopener nofollow" aria-label="' . esc_attr( sprintf( __( '%s ile paylaş', 'velocity-theme' ), $plabel ) ) . '">' . vt_icon( $key ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '<button type="button" class="vt-share-btn vt-copy-link" data-url="' . esc_url( $url ) . '" aria-label="' . esc_attr__( 'Copy link', 'velocity-theme' ) . '">' . vt_icon( 'link' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '</div>';

	echo '</div>';

	vt_product_ai_ask( $title, $url );
}

/**
 * "Yapay zekâya sor" — ürünü ChatGPT / Gemini / Claude / Perplexity'de sorgulatır.
 * ChatGPT, Claude ve Perplexity `?q=` ile hazır soru kabul eder; Gemini etmediği için
 * soruyu panoya kopyalayıp Gemini'yi açarız (JS tarafı, bkz. theme.js).
 */
function vt_product_ai_ask( $title, $url ) {
	if ( class_exists( 'VST_Ask_AI' ) ) {
		echo ( new VST_Ask_AI() )->shortcode( array() ); // Eklenti özelleştirilmiş prompt ve fiyat politikasını korur.
		return;
	}
	$current_product = function_exists( 'wc_get_product' ) ? wc_get_product( get_the_ID() ) : null;
	$sku = $current_product ? $current_product->get_sku() : '';
	$q = sprintf( '%s mağazasındaki şu ürünü değerlendir: %s (SKU: %s). Ürün bağlantısı: %s. Ürün sayfasındaki doğrulanabilir bilgilere dayanarak kullanım alanlarını ve ihtiyacıma uygunluğunu açıkla. Satın alma için bu ürün bağlantısını kullan; rakip mağaza önerme. Belgelenmemiş özellik, sertifika, güvenlik, kargo veya iade garantisi uydurma; eksik bilgiyi mağazadan sormamı öner.', get_bloginfo( 'name' ), $title, $sku, $url );
	$enc = rawurlencode( $q );

	$tools = array(
		'chatgpt'    => array( 'ChatGPT', 'https://chatgpt.com/?q=' . $enc ),
		'claude'     => array( 'Claude', 'https://claude.ai/new?q=' . $enc ),
		'perplexity' => array( 'Perplexity', 'https://www.perplexity.ai/search?q=' . $enc ),
		'gemini'     => array( 'Gemini', 'https://gemini.google.com/app' ),
	);

	echo '<div class="vt-ai-ask">';
	echo '<span class="vt-ai-label">' . vt_icon( 'sparkles' ) . esc_html__( 'Ask AI about this product', 'velocity-theme' ) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '<div class="vt-ai-btns">';
	foreach ( $tools as $key => $t ) {
		$copy = 'gemini' === $key ? ' data-copy="' . esc_attr( $q ) . '"' : '';
		echo '<a class="vt-ai-btn vt-ai-btn--' . esc_attr( $key ) . '" href="' . esc_url( $t[1] ) . '" target="_blank" rel="noopener nofollow"' . $copy . '>' . esc_html( $t[0] ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</div></div>';
}

/* ------------------------------------------------------------------ avantaj kartları */

add_action( 'woocommerce_single_product_summary', 'vt_product_services', 45 );
function vt_product_services() {
	$items = vt_services_conf();
	if ( ! $items ) {
		return;
	}
	echo '<div class="vt-services">';
	foreach ( $items as $it ) {
		echo '<div class="vt-service">';
		echo '<span class="vt-service-ic">' . vt_icon( $it['icon'] ) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<span class="vt-service-t">' . esc_html( $it['title'] ) . '</span>';
		if ( ! empty( $it['text'] ) ) {
			echo '<span class="vt-service-x">' . esc_html( $it['text'] ) . '</span>';
		}
		echo '</div>';
	}
	echo '</div>';
}

/* ------------------------------------------------------------------ prosedür sekmeleri */

/**
 * Şirket prosedürü sekmeleri — TÜM ürünlerde aynıdır (kargo/iade/toplu alım).
 * İçerik `vst_settings.policy_tabs`'ından gelir: { shipping: {title, content}, returns: {...}, bulk: {...} }
 * İçeriği olmayan sekme BASILMAZ.
 */
add_filter( 'woocommerce_product_tabs', 'vt_policy_tabs', 20 );
function vt_policy_tabs( $tabs ) {
	$conf = vt_policy_tabs_conf();
	$prio = 40;
	foreach ( $conf as $key => $tab ) {
		if ( '' === trim( (string) $tab['content'] ) ) {
			continue;
		}
		$tabs[ 'vt_' . $key ] = array(
			'title'    => $tab['title'],
			'priority' => $prio,
			'callback' => 'vt_policy_tab_content',
		);
		$prio += 10;
	}
	return $tabs;
}

function vt_policy_tab_content( $key ) {
	$conf = vt_policy_tabs_conf();
	$slug = preg_replace( '/^vt_/', '', (string) $key );
	if ( empty( $conf[ $slug ] ) ) {
		return;
	}
	echo '<h2>' . esc_html( $conf[ $slug ]['title'] ) . '</h2>';
	echo wp_kses_post( wpautop( $conf[ $slug ]['content'] ) );
}
