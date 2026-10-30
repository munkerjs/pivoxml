<?php
/**
 * "Daha fazla yükle" + numaralı sayfalama (tarayıcı/robot için her zaman var).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_total   = (int) wc_get_loop_prop( 'total_pages' );
$pm_current = max( 1, (int) wc_get_loop_prop( 'current_page' ) );
if ( $pm_total <= 1 ) {
	return;
}
if ( 'load_more' === $pagination && $pm_current < $pm_total ) {
	$pm_next = remove_query_arg( 'pm_partial', get_pagenum_link( $pm_current + 1, false ) );
	$pm_shown = min( $pm_current * (int) wc_get_loop_prop( 'per_page' ), (int) wc_get_loop_prop( 'total' ) );
	?>
	<div class="pm-more">
		<p class="pm-more__info"><?php echo esc_html( pm_txt( 'cat_more_info', array( 'gosterilen' => number_format_i18n( $pm_shown ), 'toplam' => number_format_i18n( (int) wc_get_loop_prop( 'total' ) ) ) ) ); ?></p>
		<div class="pm-more__bar" aria-hidden="true"><span style="width:<?php echo (int) round( $pm_shown / max( 1, (int) wc_get_loop_prop( 'total' ) ) * 100 ); ?>%"></span></div>
		<a class="pm-btn pm-more__btn" href="<?php echo esc_url( $pm_next ); ?>" data-pm-more><?php echo esc_html( pm_txt( 'cat_more_btn' ) ); ?></a>
	</div>
	<?php
}
woocommerce_pagination();
