<?php
/**
 * Footer render — çok sütunlu (Popüler Ürünler / Kategoriler / Hızlı Erişim / Sözleşmeler / İletişim)
 * + alt bar (telif + logo + ödeme rozetleri).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function vt_footer() {
	// Theme Builder (opt-in): eklenti bir footer ŞABLONU atadıysa onu bas, varsayılanı atla. Atanmazsa
	// filtre '' döner → varsayılan footer (güvenli geri-düşüş, hiçbir şey değişmez).
	$vt_custom_footer = apply_filters( 'velocity_custom_footer', '' );
	if ( is_string( $vt_custom_footer ) && '' !== trim( $vt_custom_footer ) ) {
		echo $vt_custom_footer; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Elementor şablon çıktısı (site kendi içeriği)
		return;
	}
	$c = vt_footer_conf();

	echo '<footer class="vt-footer">';
	echo '<div class="vt-footer-cols"><div class="vt-wrap">';
	echo vt_f_products();   // phpcs:ignore WordPress.Security.EscapeOutput
	echo vt_f_categories(); // phpcs:ignore WordPress.Security.EscapeOutput
	echo vt_f_quick();      // phpcs:ignore WordPress.Security.EscapeOutput
	echo vt_f_policies();   // phpcs:ignore WordPress.Security.EscapeOutput
	echo vt_f_contact( $c ); // phpcs:ignore WordPress.Security.EscapeOutput
	echo '</div></div>';

	echo '<div class="vt-footer-bar"><div class="vt-wrap">';
	echo '<div class="vt-footer-copy">' . esc_html( $c['copyright'] ) . '</div>';
	echo '<div class="vt-footer-logo">';
	if ( has_custom_logo() ) {
		echo wp_kses_post( wp_get_attachment_image( get_theme_mod( 'custom_logo' ), 'medium' ) );
	} else {
		echo '<span>' . esc_html( get_bloginfo( 'name' ) ) . '</span>';
	}
	echo '</div>';
	echo '<div class="vt-footer-pay">' . vt_f_payments( $c['payments'] ) . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	echo '</div></div>';
	echo '</footer>';
}

function vt_f_h( $t ) {
	// Accordion başlığı: mobilde başlığa basınca gövde açılır (theme.js); masaüstünde gövde daima açık.
	return '<h4 class="vt-footer-h"><button type="button" class="vt-footer-toggle" aria-expanded="false"><span>' . esc_html( $t ) . '</span>' . vt_icon( 'chevron' ) . '</button></h4>'; // phpcs:ignore WordPress.Security.EscapeOutput
}
/** Bir footer sütunu: <nav> + accordion başlık + gövde sarmalayıcı (mobilde açılır/kapanır). */
function vt_f_col( $title, $body, $extra = '' ) {
	return '<nav class="vt-footer-col' . ( $extra ? ' ' . $extra : '' ) . '" aria-label="' . esc_attr( $title ) . '">' . vt_f_h( $title ) . '<div class="vt-footer-body">' . $body . '</div></nav>';
}
function vt_f_links( $items ) {
	$out = '<ul class="vt-footer-links">';
	foreach ( $items as $label => $url ) {
		if ( '' === $url ) {
			continue;
		}
		$out .= '<li><a href="' . esc_url( $url ) . '">' . esc_html( $label ) . '</a></li>';
	}
	return $out . '</ul>';
}
function vt_f_page( $slug ) {
	$p = get_page_by_path( $slug, OBJECT, 'page' );
	return $p ? get_permalink( $p ) : '';
}

function vt_f_products() {
	$items = array();
	// Popülerlik sıralaması total_sales meta sorgusudur ve footer HER sayfada render edilir
	// (sepet/ödeme dahil) → 15 dakikalık önbellek. Liste tazeliği burada kritik değil.
	if ( function_exists( 'wc_get_products' ) ) {
		$cached = get_transient( 'vt_footer_popular' );
		if ( is_array( $cached ) ) {
			$items = $cached;
		} else {
			foreach ( wc_get_products( array( 'limit' => 6, 'orderby' => 'popularity', 'order' => 'DESC', 'status' => 'publish' ) ) as $p ) {
				$items[ $p->get_name() ] = $p->get_permalink();
			}
			set_transient( 'vt_footer_popular', $items, 15 * MINUTE_IN_SECONDS );
		}
	}
	$body = $items ? vt_f_links( $items ) : '<p class="vt-footer-muted">—</p>';
	return vt_f_col( __( 'POPULAR PRODUCTS', 'velocity-theme' ), $body );
}

function vt_f_categories() {
	$items = array();
	if ( taxonomy_exists( 'product_cat' ) ) {
		$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false, 'number' => 6, 'parent' => 0 ) );
		if ( ! is_wp_error( $terms ) ) {
			foreach ( $terms as $t ) {
				$items[ $t->name ] = get_term_link( $t );
			}
		}
	}
	$body = $items ? vt_f_links( $items ) : '<p class="vt-footer-muted">—</p>';
	return vt_f_col( __( 'CATEGORIES', 'velocity-theme' ), $body );
}

function vt_f_quick() {
	$acct  = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : '';
	$items = array(
		__( 'About Us', 'velocity-theme' )                  => vt_f_page( 'hakkimizda' ),
		__( 'Contact', 'velocity-theme' )                   => vt_f_page( 'iletisim' ),
		__( 'Order & Shipment Tracking', 'velocity-theme' ) => $acct,
		__( 'Help Center', 'velocity-theme' )               => vt_f_page( 'yardim' ) ?: vt_f_page( 'iletisim' ),
	);
	return vt_f_col( __( 'QUICK LINKS', 'velocity-theme' ), vt_f_links( $items ) );
}

function vt_f_policies() {
	$giz   = vt_f_page( 'gizlilik-politikasi' );
	$items = array(
		__( 'Distance Sales Agreement', 'velocity-theme' )    => vt_f_page( 'mesafeli-satis-sozlesmesi' ),
		__( 'Cancellation & Refund Policy', 'velocity-theme' ) => vt_f_page( 'iade-ve-iptal-kosullari' ),
		__( 'Cookie Policy', 'velocity-theme' )               => vt_f_page( 'cerez-politikasi' ) ?: $giz,
		__( 'Privacy Policy', 'velocity-theme' )              => $giz,
		__( 'Payment & Delivery', 'velocity-theme' )          => vt_f_page( 'odeme-ve-teslimat' ) ?: vt_f_page( 'on-bilgilendirme' ),
		__( 'Personal Data Protection', 'velocity-theme' )    => $giz,
	);
	return vt_f_col( __( 'TERMS & POLICIES', 'velocity-theme' ), vt_f_links( $items ) );
}

function vt_f_contact( $c ) {
	$body = '';
	if ( ! empty( $c['address'] ) ) {
		$body .= '<p class="vt-ct">' . vt_icon( 'pin' ) . '<span>' . esc_html( $c['address'] ) . '</span></p>';
	}
	foreach ( (array) $c['phones'] as $ph ) {
		$ph = trim( (string) $ph );
		if ( '' === $ph ) {
			continue;
		}
		$body .= '<p class="vt-ct">' . vt_icon( 'phone' ) . '<a href="tel:' . esc_attr( preg_replace( '/\s+/', '', $ph ) ) . '">' . esc_html( $ph ) . '</a></p>';
	}
	if ( ! empty( $c['email'] ) ) {
		$body .= '<p class="vt-ct">' . vt_icon( 'mail' ) . '<a href="mailto:' . esc_attr( $c['email'] ) . '">' . esc_html( $c['email'] ) . '</a></p>';
	}
	if ( ! empty( $c['hours'] ) ) {
		$body .= '<p class="vt-ct">' . vt_icon( 'clock' ) . '<span>' . esc_html( $c['hours'] ) . '</span></p>';
	}
	return vt_f_col( __( 'Contact Information', 'velocity-theme' ), $body, 'vt-footer-contact' );
}

/**
 * Ödeme rozetleri — eklentinin `vst_settings.payment_badges` ayarını (görsel destekli) okur;
 * ayar yoksa eski string dizisi ($list) yedeğine düşer. media_id varsa görsel, yoksa metin rozet.
 * Tema eklentiden bağımsız çalışabildiği için ayar option'dan doğrudan okunur (sınıf bağımlılığı yok).
 */
function vt_f_payments( $list ) {
	$labels = array(
		'paytr'      => 'PayTR',
		'iyzico'     => 'iyzico',
		'mastercard' => 'mastercard',
		'visa'       => 'VISA',
		'amex'       => 'AMEX',
		'troy'       => 'troy',
		'paypal'     => 'PayPal',
		'stripe'     => 'Stripe',
	);
	$out = '';
	foreach ( vt_f_payment_badges( $list ) as $key => $media_id ) {
		$key = sanitize_key( $key );
		if ( ! isset( $labels[ $key ] ) ) {
			continue;
		}
		if ( $media_id > 0 && function_exists( 'wp_get_attachment_image' ) ) {
			$img = wp_get_attachment_image( $media_id, 'medium', false, array( 'class' => 'vt-pay-img', 'alt' => $labels[ $key ] ) );
			if ( $img ) {
				$out .= '<span class="vt-pay vt-pay--img vt-pay--' . esc_attr( $key ) . '">' . wp_kses_post( $img ) . '</span>';
				continue;
			}
		}
		$out .= '<span class="vt-pay vt-pay--' . esc_attr( $key ) . '">' . esc_html( $labels[ $key ] ) . '</span>';
	}
	return $out;
}

/**
 * Render edilecek rozetleri {key => media_id} olarak döndür.
 * `vst_settings.payment_badges` varsa yalnız açık olanları; yoksa eski string dizisini ($list) kullan.
 *
 * @param array $fallback Eski string anahtar dizisi.
 * @return array<string,int>
 */
function vt_f_payment_badges( $fallback ) {
	$settings = get_option( 'vst_settings', array() );
	if ( is_array( $settings ) && isset( $settings['payment_badges'] ) && is_array( $settings['payment_badges'] ) ) {
		$out = array();
		foreach ( $settings['payment_badges'] as $b ) {
			if ( is_array( $b ) && ! empty( $b['enabled'] ) && ! empty( $b['key'] ) ) {
				$out[ sanitize_key( $b['key'] ) ] = isset( $b['media_id'] ) ? (int) $b['media_id'] : 0;
			}
		}
		return $out;
	}
	// Yedek: eski string dizisi, görsel yok.
	$out = array();
	foreach ( (array) $fallback as $k ) {
		$k = sanitize_key( $k );
		if ( '' !== $k ) {
			$out[ $k ] = 0;
		}
	}
	return $out;
}
