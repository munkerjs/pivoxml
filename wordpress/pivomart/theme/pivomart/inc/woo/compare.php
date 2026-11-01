<?php
/**
 * Ürün karşılaştırma (Pivomart → Mağaza modu → Ürün karşılaştırma; varsayılan kapalı).
 * Favoriler gibi tarayıcıda tutulur (localStorage pm_cmp); sağdan açılan listede "Tümünü karşılaştır" → /karsilastir/?ids=…
 * sayfasında teknik özellik tablosu (fiyat, marka, stok, puan, kategori, öznitelikler, ağırlık/ölçü, kısa açıklama).
 * Adres paylaşılabilir (kimlikler adreste); sayfa arama motoruna kapalı (noindex).
 *
 * @package Pivomart
 */

use Pivomart\Render;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

function pm_compare_on(): bool {
	return (bool) Settings::get( 'compare.enabled', false );
}

function pm_compare_max(): int {
	return max( 2, min( 6, (int) Settings::get( 'compare.max', 4 ) ) );
}

function pm_compare_slug(): string {
	$s = sanitize_title( (string) Settings::get( 'compare.slug', 'karsilastir' ) );
	return '' !== $s ? $s : 'karsilastir';
}

function pm_compare_url( array $ids = array() ): string {
	$url = home_url( '/' . pm_compare_slug() . '/' );
	return $ids ? add_query_arg( 'ids', implode( ',', array_map( 'absint', $ids ) ), $url ) : $url;
}

add_filter( 'query_vars', static fn( $v ) => array_merge( $v, array( 'pm_compare' ) ) );
function pm_compare_rewrite(): void {
	if ( pm_compare_on() ) {
		add_rewrite_rule( '^' . preg_quote( pm_compare_slug(), '/' ) . '/?$', 'index.php?pm_compare=1', 'top' );
	}
}
add_action( 'init', 'pm_compare_rewrite' );
add_action( 'pm_settings_saved', static fn() => add_action( 'shutdown', static function () { pm_compare_rewrite(); flush_rewrite_rules(); } ), 5 );
// Kendini onarma: ayar açık ama kural yazılmamışsa bir kez yenile.
add_action(
	'init',
	static function () {
		if ( ! pm_compare_on() || get_option( 'stylesheet' ) !== get_stylesheet() ) {
			return;
		}
		$rules = (array) get_option( 'rewrite_rules', array() );
		if ( ! isset( $rules[ '^' . preg_quote( pm_compare_slug(), '/' ) . '/?$' ] ) ) {
			add_action( 'shutdown', 'flush_rewrite_rules' );
		}
	},
	100
);

function pm_is_compare_page(): bool {
	return pm_compare_on() && '1' === (string) get_query_var( 'pm_compare' );
}

add_filter(
	'template_include',
	static function ( $t ) {
		return pm_is_compare_page() ? PM_DIR . '/compare.php' : $t;
	},
	99
);
add_filter( 'wp_robots', static fn( array $r ) => pm_is_compare_page() ? array_merge( $r, array( 'noindex' => true, 'follow' => true ) ) : $r );
add_filter( 'document_title_parts', static fn( array $t ) => pm_is_compare_page() ? array_merge( $t, array( 'title' => pm_txt( 'cmp_page_title' ) ) ) : $t );
add_filter( 'pm_request_components', static fn( array $ids ) => pm_compare_on() ? array_merge( $ids, array( 'compare' ) ) : $ids );

/** Adresteki kimlikler → yayımlanmış, görünür ürünler (en fazla N). */
function pm_compare_products(): array {
	$raw = isset( $_GET['ids'] ) ? (string) wp_unslash( $_GET['ids'] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification,WordPress.Security.ValidatedSanitizedInput
	$ids = array_slice( array_values( array_unique( array_filter( array_map( 'absint', explode( ',', $raw ) ) ) ) ), 0, pm_compare_max() );
	$out = array();
	foreach ( $ids as $id ) {
		$p = wc_get_product( $id );
		if ( $p && 'publish' === $p->get_status() && $p->is_visible() && ! post_password_required( $id ) ) {
			$out[] = $p;
		}
	}
	return $out;
}

/**
 * Tablo satırları: [etiket => [ürün kimliği => düz metin]]. Öznitelikler tüm ürünlerin birleşimi (bir üründe yoksa "—").
 *
 * @param WC_Product[] $products
 */
function pm_compare_rows( array $products ): array {
	$rows = array();
	$add  = static function ( string $label, int $id, string $v ) use ( &$rows ) {
		$rows[ $label ][ $id ] = '' !== trim( $v ) ? trim( $v ) : '—';
	};
	foreach ( $products as $p ) {
		$id = $p->get_id();
		$b  = pm_display_brand( $p );
		$add( pm_txt( 'cmp_brand' ), $id, $b ? $b['name'] : '' );
		$add( pm_txt( 'cmp_sku' ), $id, (string) $p->get_sku() );
		$add( pm_txt( 'cmp_stock' ), $id, $p->is_in_stock() ? pm_txt( 'cmp_in_stock' ) : pm_txt( 'cmp_out_stock' ) );
		if ( function_exists( 'wc_review_ratings_enabled' ) && wc_review_ratings_enabled() ) {
			$add( pm_txt( 'cmp_rating' ), $id, $p->get_review_count() ? sprintf( '%s / 5 (%d)', wc_format_localized_decimal( number_format( (float) $p->get_average_rating(), 1 ) ), $p->get_review_count() ) : '' );
		}
		$cats = wp_get_post_terms( $p->get_parent_id() ?: $id, 'product_cat', array( 'fields' => 'names' ) );
		$add( pm_txt( 'cmp_cat' ), $id, is_array( $cats ) ? implode( ', ', array_slice( $cats, -2 ) ) : '' );
		foreach ( $p->get_attributes() as $a ) {
			if ( ! $a instanceof WC_Product_Attribute || ! $a->get_visible() ) {
				continue;
			}
			$label = wc_attribute_label( $a->get_name() );
			$vals  = $a->is_taxonomy() ? wc_get_product_terms( $id, $a->get_name(), array( 'fields' => 'names' ) ) : $a->get_options();
			$add( $label, $id, implode( ', ', array_map( 'strval', (array) $vals ) ) );
		}
		if ( $p->has_weight() ) {
			$add( pm_txt( 'cmp_weight' ), $id, wc_format_weight( $p->get_weight() ) );
		}
		if ( $p->has_dimensions() ) {
			$add( pm_txt( 'cmp_dims' ), $id, wc_format_dimensions( $p->get_dimensions( false ) ) );
		}
		$add( pm_txt( 'cmp_desc' ), $id, wp_trim_words( wp_strip_all_tags( $p->get_short_description() ), 30, '…' ) );
	}
	// Eksik hücreler "—" (her satırda her ürün).
	foreach ( $rows as $label => $vals ) {
		foreach ( $products as $p ) {
			$rows[ $label ][ $p->get_id() ] = $vals[ $p->get_id() ] ?? '—';
		}
	}
	return $rows;
}

// Kart ve ürün sayfası düğmeleri.
function pm_compare_button( int $id, string $class, bool $label ): string {
	if ( ! pm_compare_on() ) {
		return '';
	}
	return '<button type="button" class="' . esc_attr( $class ) . '" data-pm-cmp="' . (int) $id . '" aria-pressed="false" aria-label="' . esc_attr( pm_txt( 'cmp_btn' ) ) . '">' . pm_icon( 'git-compare' ) . ( $label ? '<span>' . esc_html( pm_txt( 'cmp_btn' ) ) . '</span>' : '' ) . '</button>';
}

add_action(
	'pm_after_footer',
	static function () {
		if ( pm_compare_on() ) {
			echo Render::structural( 'compare' ); // phpcs:ignore WordPress.Security.EscapeOutput
		}
	},
	5
);
