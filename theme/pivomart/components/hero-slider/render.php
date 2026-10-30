<?php
/**
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$slides = array_values( array_filter( $props['slides'], static fn( $s ) => $s['image'] || $s['title'] ) );
if ( ! $slides ) {
	return;
}
// "Oran: otomatik": tüm slaytlar ilk görselin oranında (farklı ölçüde yüklenen görsel boşluk/sıçrama yapmasın);
// mobil görseli varsa telefonda onun oranı.
$ar  = static function ( int $id ): string {
	$m = $id ? wp_get_attachment_metadata( $id ) : array();
	return ! empty( $m['width'] ) && ! empty( $m['height'] ) ? (int) $m['width'] . ' / ' . (int) $m['height'] : '';
};
$style = '';
if ( 'auto' === $props['ratio'] ) {
	$d     = $ar( (int) $slides[0]['image'] );
	$m     = $ar( (int) $slides[0]['image_mobile'] );
	$style = ( $d ? '--pm-hero-ar:' . $d . ';' : '' ) . ( $m ? '--pm-hero-ar-m:' . $m . ';' : '' );
}
Render::variant( $component, $variant, array( 'slides' => $slides, 'p' => $props, 'variant' => $variant, 'style' => $style ) );
