<?php
/**
 * Alt şerit: telif (ünvan), yasal bağlantılar, ödeme yöntemleri.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-ftr__bottom">
	<div class="pm-container pm-ftr__bottom-in">
		<p class="pm-ftr__copy"><?php echo pm_footer_copyright(); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?></p>
		<?php echo $legal; // phpcs:ignore WordPress.Security.EscapeOutput -- pm_menu_links kaçışlı. ?>
		<?php if ( '' !== pm_footer_payimg() ) : ?>
			<div class="pm-fbot__payimg"><?php echo pm_footer_payimg(); // phpcs:ignore WordPress.Security.EscapeOutput ?></div>
		<?php elseif ( $payments ) : ?>
			<ul class="pm-ftr__pay" aria-label="<?php echo esc_attr( pm_txt( 'ftr_pay_aria' ) ); ?>">
				<?php foreach ( $payments as $pm_pay ) : ?>
					<li><?php echo esc_html( $pm_pay ); ?></li>
				<?php endforeach; ?>
			</ul>
		<?php endif; ?>
	</div>
</div>
