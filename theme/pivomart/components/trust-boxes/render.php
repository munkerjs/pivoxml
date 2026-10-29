<?php
/**
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$items = array();
foreach ( $props['items'] as $it ) {
	$t = Facts::text( (string) $it['title'] );
	if ( $t ) {
		$items[] = array( 'icon' => $it['icon'], 'title' => $t, 'text' => (string) Facts::text( (string) $it['text'] ) );
	}
}
if ( ! $items ) {
	return;
}
Render::variant( $component, $variant, array( 'items' => $items, 'variant' => $variant ) );
