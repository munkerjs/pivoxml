<?php
/**
 * Çerez bildirimi (alt şerit ya da köşe kutusu — aynı işaretleme, sınıfla ayrılır).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
$pm_pos   = in_array( $p['position'], array( 'left', 'right' ), true ) ? $p['position'] : 'center';
$pm_style = '--pm-ck-bg:' . $p['bg'] . ';--pm-ck-fg:' . $p['fg'];
?>
<div class="pm-cookie pm-cookie--<?php echo esc_attr( $variant ); ?> pm-cookie--<?php echo esc_attr( $pm_pos ); ?>" style="<?php echo esc_attr( $pm_style ); ?>" data-pm-c="cookie-notice" data-pm-eager hidden role="region" aria-label="<?php echo esc_attr( pm_txt( 'cookie_aria' ) ); ?>">
	<div class="pm-cookie__main">
		<?php if ( '' !== trim( (string) $p['title'] ) ) : ?><p class="pm-cookie__t"><?php echo esc_html( $p['title'] ); ?></p><?php endif; ?>
		<p class="pm-cookie__x"><?php echo nl2br( esc_html( $p['text'] ) ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php if ( $url && '' !== $label ) : ?> <a href="<?php echo esc_url( $url ); ?>"<?php echo ! empty( $p['link']['new_tab'] ) ? ' target="_blank" rel="noopener"' : ''; ?>><?php echo esc_html( $label ); ?></a><?php endif; ?></p>
	</div>
	<?php if ( ! empty( $p['prefs'] ) ) : ?>
		<div class="pm-cookie__prefs" hidden>
			<label class="pm-cookie__opt is-locked"><input type="checkbox" checked disabled><span><b><?php echo esc_html( pm_txt( 'cookie_necessary_t' ) ); ?></b><small><?php echo esc_html( pm_txt( 'cookie_necessary_d' ) ); ?></small></span></label>
			<label class="pm-cookie__opt"><input type="checkbox" data-pm-ck="analytics"><span><b><?php echo esc_html( pm_txt( 'cookie_analytics_t' ) ); ?></b><small><?php echo esc_html( $p['analytics'] ); ?></small></span></label>
			<label class="pm-cookie__opt"><input type="checkbox" data-pm-ck="marketing"><span><b><?php echo esc_html( pm_txt( 'cookie_marketing_t' ) ); ?></b><small><?php echo esc_html( $p['marketing'] ); ?></small></span></label>
		</div>
	<?php endif; ?>
	<div class="pm-cookie__b">
		<?php if ( ! empty( $p['prefs'] ) && '' !== pm_txt( 'cookie_prefs' ) ) : ?>
			<button type="button" class="pm-btn pm-btn--sm pm-cookie__ghost" data-pm-consent="prefs" aria-expanded="false"><?php echo esc_html( pm_txt( 'cookie_prefs' ) ); ?></button>
			<button type="button" class="pm-btn pm-btn--sm pm-cookie__ghost" data-pm-consent="save" hidden><?php echo esc_html( pm_txt( 'cookie_save' ) ); ?></button>
		<?php endif; ?>
		<button type="button" class="pm-btn pm-btn--sm pm-cookie__ghost" data-pm-consent="necessary"><?php echo esc_html( pm_txt( 'cookie_necessary' ) ); ?></button>
		<button type="button" class="pm-btn pm-btn--sm pm-btn--primary" data-pm-consent="all"><?php echo esc_html( pm_txt( 'cookie_accept' ) ); ?></button>
	</div>
</div>
