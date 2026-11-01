<?php
/**
 * Duyuru şeridi. Metin Facts ile doldurulur; değer yoksa şerit basılmaz (yanlış rakam yerine sessizlik).
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

if ( empty( $props['enabled'] ) ) {
	return;
}
$text = Facts::text( (string) $props['text'] );
if ( null === $text || '' === trim( $text ) ) {
	return;
}
Render::variant( $component, $variant, array( 'text' => $text, 'link' => $props['link'], 'personal' => ! empty( $props['personal'] ) && null !== Facts::get( 'ucretsiz_kargo_esigi' ), 'variant' => $variant ) );
