<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-fbot">
	<p class="pm-fbot__copy"><?php echo pm_footer_copyright(); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?><?php $pm_mer = $mersis ? pm_txt( 'ftr_mersis', array( 'mersis' => $mersis ) ) : ''; echo '' !== $pm_mer ? ' · ' . esc_html( $pm_mer ) : ''; ?></p>
	<?php if ( $links ) : ?>
		<ul class="pm-fbot__links"><?php foreach ( $links as $l ) : ?><li><a href="<?php echo esc_url( $l['link']['url'] ); ?>"><?php echo esc_html( $l['label'] ); ?></a></li><?php endforeach; ?><?php if ( '' !== pm_txt( 'priv_footer_link' ) ) : ?><li><a href="#" data-pm-privacy role="button"><?php echo esc_html( pm_txt( 'priv_footer_link' ) ); ?></a></li><?php endif; ?></ul>
	<?php endif; ?>
	<?php if ( '' !== pm_footer_payimg() ) : ?>
		<div class="pm-fbot__payimg"><?php echo pm_footer_payimg(); // phpcs:ignore WordPress.Security.EscapeOutput ?></div>
	<?php elseif ( $payments ) : ?>
		<ul class="pm-fbot__pay" aria-label="<?php echo esc_attr( pm_txt( 'ftr_pay_aria' ) ); ?>"><?php foreach ( $payments as $pay ) : ?><li><?php echo esc_html( $pay ); ?></li><?php endforeach; ?></ul>
	<?php endif; ?>
</div>
