<?php
/**
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$items = array();
foreach ( $props['items'] as $it ) {
	$t = Facts::text( (string) $it['text'] );
	if ( $t ) {
		$items[] = array( 'icon' => $it['icon'], 'text' => $t );
	}
}
if ( ! $items ) {
	return;
}
Render::variant( $component, $variant, array( 'items' => $items, 'speed' => (int) $props['speed'], 'variant' => $variant ) );
