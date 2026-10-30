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
<div class="pm-cookie" data-pm-c="cookie-notice" data-pm-eager hidden role="region" aria-label="<?php echo esc_attr( pm_txt( 'cookie_aria' ) ); ?>">
	<p><?php echo esc_html( $props['text'] ); ?><?php $pm_cl = $props['link']['label'] ? $props['link']['label'] : pm_txt( 'cookie_link' ); ?><?php if ( $url && '' !== $pm_cl ) : ?> <a href="<?php echo esc_url( $url ); ?>"><?php echo esc_html( $pm_cl ); ?></a><?php endif; ?></p>
	<div class="pm-cookie__b">
		<button type="button" class="pm-btn pm-btn--sm" data-pm-consent="necessary"><?php echo esc_html( pm_txt( 'cookie_necessary' ) ); ?></button>
		<button type="button" class="pm-btn pm-btn--sm pm-btn--primary" data-pm-consent="all"><?php echo esc_html( pm_txt( 'cookie_accept' ) ); ?></button>
	</div>
</div>
