<?php
/**
 * Bülten aboneliği kutusu. Gönderim: REST pivomart/v1/newsletter (inc/woo/newsletter.php).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

if ( ! function_exists( 'pm_nl_subscribe' ) ) {
	return;
}
$pm_uid  = 'pm-nl-' . substr( md5( (string) ( $item['id'] ?? '' ) . $props['source'] ), 0, 6 );
$pm_kl   = pm_txt( 'nl_kvkk_link' );
$pm_kvkk = '' !== $pm_kl && function_exists( 'pm_account_page_link' ) ? pm_account_page_link( 'kvkk_page', $pm_kl ) : '';
?>
<section class="pm-nl" aria-labelledby="<?php echo esc_attr( $pm_uid ); ?>-t">
	<div class="pm-nl__in">
		<div class="pm-nl__copy">
			<span class="pm-nl__ic" aria-hidden="true"><?php echo pm_icon( 'mail' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
			<div>
				<h2 class="pm-nl__t" id="<?php echo esc_attr( $pm_uid ); ?>-t"><?php echo esc_html( $props['title'] ); ?></h2>
				<?php if ( $props['text'] ) : ?><p class="pm-nl__d"><?php echo esc_html( $props['text'] ); ?></p><?php endif; ?>
			</div>
		</div>
		<form class="pm-nl__f" data-pm-nl="<?php echo esc_url( rest_url( 'pivomart/v1/newsletter' ) ); ?>" novalidate>
			<input type="hidden" name="source" value="<?php echo esc_attr( sanitize_key( $props['source'] ) ); ?>">
			<div class="pm-nl__row">
				<label class="pm-sr" for="<?php echo esc_attr( $pm_uid ); ?>-e"><?php echo esc_html( pm_txt( 'nl_email_label' ) ); ?></label>
				<input id="<?php echo esc_attr( $pm_uid ); ?>-e" type="email" name="email" required placeholder="<?php echo esc_attr( pm_txt( 'nl_email_ph' ) ); ?>" autocomplete="email" inputmode="email">
				<button type="submit" class="pm-btn pm-btn--primary"><?php echo esc_html( $props['button'] ); ?></button>
			</div>
			<label class="pm-nl__hp" aria-hidden="true">Web sitesi<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
			<label class="pm-nl__consent"><input type="checkbox" name="consent" value="1" required> <span><?php echo esc_html( pm_nl_consent() ); ?><?php echo $pm_kvkk ? ' ' . wp_kses_post( $pm_kvkk ) : ''; ?></span></label>
			<p class="pm-nl__msg" role="status" aria-live="polite"></p>
		</form>
	</div>
</section>
