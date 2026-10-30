<?php
/**
 * Çerez bilgi şeridi — HTML'de gizli başlar; JS, daha önce kabul edilmediyse gösterir (önbellek dostu).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

if ( empty( $props['enabled'] ) ) {
	return;
}
$url = $props['link']['url'] ? $props['link']['url'] : (string) get_privacy_policy_url();
?>
<div class="pm-cookie" data-pm-c="cookie-notice" data-pm-eager hidden role="region" aria-label="Çerez bildirimi">
	<p><?php echo esc_html( $props['text'] ); ?><?php if ( $url ) : ?> <a href="<?php echo esc_url( $url ); ?>"><?php echo esc_html( $props['link']['label'] ? $props['link']['label'] : 'Çerez politikası' ); ?></a><?php endif; ?></p>
	<div class="pm-cookie__b">
		<button type="button" class="pm-btn pm-btn--sm" data-pm-consent="necessary">Yalnız gerekli</button>
		<button type="button" class="pm-btn pm-btn--sm pm-btn--primary" data-pm-consent="all">Kabul et</button>
	</div>
</div>
