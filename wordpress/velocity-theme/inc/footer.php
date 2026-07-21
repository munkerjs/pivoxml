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
	return '<h4 class="vt-footer-h">' . esc_html( $t ) . '</h4>';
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
	$out   = '<div class="vt-footer-col">' . vt_f_h( __( 'POPULAR PRODUCTS', 'velocity-theme' ) );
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
	return $out . ( $items ? vt_f_links( $items ) : '<p class="vt-footer-muted">—</p>' ) . '</div>';
}

function vt_f_categories() {
	$out   = '<div class="vt-footer-col">' . vt_f_h( __( 'CATEGORIES', 'velocity-theme' ) );
	$items = array();
	if ( taxonomy_exists( 'product_cat' ) ) {
		$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false, 'number' => 6, 'parent' => 0 ) );
		if ( ! is_wp_error( $terms ) ) {
			foreach ( $terms as $t ) {
				$items[ $t->name ] = get_term_link( $t );
			}
		}
	}
	return $out . ( $items ? vt_f_links( $items ) : '<p class="vt-footer-muted">—</p>' ) . '</div>';
}

function vt_f_quick() {
	$acct  = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : '';
	$items = array(
		__( 'About Us', 'velocity-theme' )                  => vt_f_page( 'hakkimizda' ),
		__( 'Contact', 'velocity-theme' )                   => vt_f_page( 'iletisim' ),
		__( 'Order & Shipment Tracking', 'velocity-theme' ) => $acct,
		__( 'Help Center', 'velocity-theme' )               => vt_f_page( 'yardim' ) ?: vt_f_page( 'iletisim' ),
	);
	return '<div class="vt-footer-col">' . vt_f_h( __( 'QUICK LINKS', 'velocity-theme' ) ) . vt_f_links( $items ) . '</div>';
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
	return '<div class="vt-footer-col">' . vt_f_h( __( 'TERMS & POLICIES', 'velocity-theme' ) ) . vt_f_links( $items ) . '</div>';
}

function vt_f_contact( $c ) {
	$out = '<div class="vt-footer-col vt-footer-contact">' . vt_f_h( __( 'Contact Information', 'velocity-theme' ) );
	if ( ! empty( $c['address'] ) ) {
		$out .= '<p class="vt-ct">' . vt_icon( 'pin' ) . '<span>' . esc_html( $c['address'] ) . '</span></p>';
	}
	foreach ( (array) $c['phones'] as $ph ) {
		$ph = trim( (string) $ph );
		if ( '' === $ph ) {
			continue;
		}
		$out .= '<p class="vt-ct">' . vt_icon( 'phone' ) . '<a href="tel:' . esc_attr( preg_replace( '/\s+/', '', $ph ) ) . '">' . esc_html( $ph ) . '</a></p>';
	}
	if ( ! empty( $c['email'] ) ) {
		$out .= '<p class="vt-ct">' . vt_icon( 'mail' ) . '<a href="mailto:' . esc_attr( $c['email'] ) . '">' . esc_html( $c['email'] ) . '</a></p>';
	}
	if ( ! empty( $c['hours'] ) ) {
		$out .= '<p class="vt-ct">' . vt_icon( 'clock' ) . '<span>' . esc_html( $c['hours'] ) . '</span></p>';
	}
	return $out . '</div>';
}

function vt_f_payments( $list ) {
	$labels = array( 'paytr' => 'PayTR', 'mastercard' => 'mastercard', 'visa' => 'VISA', 'amex' => 'AMEX', 'troy' => 'troy' );
	$out    = '';
	foreach ( (array) $list as $k ) {
		$k = sanitize_key( $k );
		if ( isset( $labels[ $k ] ) ) {
			$out .= '<span class="vt-pay vt-pay--' . esc_attr( $k ) . '">' . esc_html( $labels[ $k ] ) . '</span>';
		}
	}
	return $out;
}
