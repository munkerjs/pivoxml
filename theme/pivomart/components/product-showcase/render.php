<?php
/**
 * Ürün vitrini. Kartlar ortak product-card bileşeniyle basılır (döngü kancaları → liste izleme).
 *
 * @package Pivomart
 */

use Pivomart\Assets;
use Pivomart\Render;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

$groups = array();
if ( 'tabs' === $variant && $props['tabs'] ) {
	foreach ( $props['tabs'] as $i => $t ) {
		$ids = pm_source_ids( $t['source'] );
		if ( $ids ) {
			$groups[] = array( 'label' => $t['label'] ?: pm_txt( 'cmp_tab_n', array( 'n' => $i + 1 ) ), 'ids' => $ids, 'url' => pm_source_url( $t['source'] ) );
		}
	}
} else {
	$ids = pm_source_ids( $props['source'] );
	if ( '' === $props['title'] && in_array( $props['source']['type'], array( 'category', 'brand', 'tag' ), true ) && $props['more'] ) {
		$t = get_term( (int) $props['source']['term'] );
		$props['title'] = ( $t && ! is_wp_error( $t ) ) ? $t->name : '';
	}
	if ( $ids ) {
		$groups[] = array( 'label' => $props['title'], 'ids' => $ids, 'url' => pm_source_url( $props['source'] ) );
	}
}
if ( ! $groups ) {
	return;
}
$card = $props['card'] ?: (string) Settings::get( 'card.variant', 'shadow' );
Assets::add( array( 'product-card' ) );
Render::variant( $component, $variant, array( 'groups' => $groups, 'p' => $props, 'card' => $card, 'variant' => $variant, 'uid' => substr( md5( wp_json_encode( $props ) ), 0, 6 ) ) );
