<?php
/**
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;
Render::variant(
	$component,
	$variant,
	array(
		'p'     => $props,
		'tel'   => (string) Facts::get( 'telefon' ),
		'wa'    => preg_replace( '/\D/', '', (string) Facts::get( 'whatsapp' ) ),
		'mail'  => (string) Facts::get( 'eposta' ),
		'hours' => (string) Facts::get( 'calisma_saatleri' ),
	)
);
