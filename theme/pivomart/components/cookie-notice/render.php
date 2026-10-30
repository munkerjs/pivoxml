<?php
/**
 * Çerez izin şeridi / köşe kutusu — HTML'de gizli başlar; JS, daha önce seçim yapılmadıysa gösterir (önbellek dostu).
 * Ayarlar: Pivomart → Çerez yönetimi.
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

if ( empty( $props['enabled'] ) ) {
	return;
}
Render::variant(
	$component,
	$variant,
	array(
		'p'       => $props,
		'variant' => $variant,
		'url'     => $props['link']['url'] ? $props['link']['url'] : (string) get_privacy_policy_url(),
		'label'   => $props['link']['label'] ? $props['link']['label'] : pm_txt( 'cookie_link' ),
	)
);
