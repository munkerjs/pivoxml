<?php
/**
 * Footer verisi.
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$cols = array();
foreach ( array( 'footer_1', 'footer_2', 'footer_3' ) as $loc ) {
	$links = pm_menu_links( $loc, 'pm-ftr__links' );
	if ( $links ) {
		$cols[] = array( 'title' => pm_menu_title( $loc ), 'html' => $links );
	}
}
$payments = array_filter( array_map( 'trim', explode( ',', (string) $props['payments'] ) ) );
Render::variant(
	$component,
	$variant,
	array(
		'p'        => $props,
		'cols'     => $cols,
		'payments' => $payments,
		'f'        => Facts::all(),
		'legal'    => pm_menu_links( 'legal', 'pm-ftr__legal' ),
	)
);
