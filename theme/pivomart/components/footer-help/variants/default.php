<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-fh">
	<p class="pm-fl__t pm-fh__t"><?php echo esc_html( $p['title'] ); ?></p>
	<?php if ( $tel ) : ?><a class="pm-fh__big" href="<?php echo esc_attr( 'tel:' . preg_replace( '/[^0-9+]/', '', $tel ) ); ?>"><?php echo pm_icon( 'headset' ); // phpcs:ignore ?><span><small><?php echo esc_html( pm_txt( 'ftr_help_call' ) ); ?></small><?php echo esc_html( $tel ); ?></span></a><?php endif; ?>
	<?php if ( $hours ) : ?><p class="pm-fh__hours"><?php echo pm_icon( 'clock' ); // phpcs:ignore ?><?php echo esc_html( $hours ); ?></p><?php endif; ?>
	<div class="pm-fh__btns">
		<?php if ( $wa ) : ?><a class="pm-fh__btn" href="<?php echo esc_url( 'https://wa.me/' . $wa ); ?>" target="_blank" rel="noopener"><?php echo pm_icon( 'brand-whatsapp' ); // phpcs:ignore ?><?php echo esc_html( pm_txt( 'ftr_help_wa' ) ); ?></a><?php endif; ?>
		<?php if ( $mail && is_email( $mail ) ) : ?><a class="pm-fh__btn" href="<?php echo esc_url( 'mailto:' . $mail, array( 'mailto' ) ); ?>"><?php echo pm_icon( 'mail' ); // phpcs:ignore ?><?php echo esc_html( pm_txt( 'ftr_help_mail' ) ); ?></a><?php endif; ?>
		<?php if ( ! empty( $p['track']['url'] ) ) : ?><a class="pm-fh__btn" href="<?php echo esc_url( $p['track']['url'] ); ?>"><?php echo pm_icon( 'package' ); // phpcs:ignore ?><?php echo esc_html( $p['track']['label'] ? $p['track']['label'] : pm_txt( 'ftr_help_track' ) ); ?></a><?php endif; ?>
	</div>
</div>
