<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-fbot">
	<p class="pm-fbot__copy">© <?php echo esc_html( wp_date( 'Y' ) ); ?> <?php echo esc_html( $unvan ); ?><?php echo $mersis ? ' · MERSİS: ' . esc_html( $mersis ) : ''; ?></p>
	<?php if ( $links ) : ?>
		<ul class="pm-fbot__links"><?php foreach ( $links as $l ) : ?><li><a href="<?php echo esc_url( $l['link']['url'] ); ?>"><?php echo esc_html( $l['label'] ); ?></a></li><?php endforeach; ?></ul>
	<?php endif; ?>
	<?php if ( $payments ) : ?>
		<ul class="pm-fbot__pay" aria-label="Ödeme yöntemleri"><?php foreach ( $payments as $pay ) : ?><li><?php echo esc_html( $pay ); ?></li><?php endforeach; ?></ul>
	<?php endif; ?>
</div>
