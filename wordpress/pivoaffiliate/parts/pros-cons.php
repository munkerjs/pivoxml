<?php
/**
 * Artılar / eksiler (iki sütun; biri boşsa diğeri tam genişlik).
 *
 * @var array $d
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$pa_cols = array_filter( array( 'pros' => $d['pros'], 'cons' => $d['cons'] ) );
if ( ! $pa_cols ) {
	return;
}
?>
<section class="pa-sec2" id="pa-pros-cons">
	<div class="pa-pc<?php echo 1 === count( $pa_cols ) ? ' pa-pc--one' : ''; ?>">
		<?php foreach ( $pa_cols as $pa_kind => $pa_items ) : ?>
			<div class="pa-pc__col pa-pc__col--<?php echo esc_attr( $pa_kind ); ?>">
				<h2 class="pa-pc__t"><?php echo esc_html( pa_t( 'pa_' . $pa_kind ) ); ?></h2>
				<ul class="pa-pc__list">
					<?php foreach ( $pa_items as $pa_it ) : ?>
						<li><?php echo pa_icon( 'pros' === $pa_kind ? 'circle-check' : 'circle-x' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><?php echo esc_html( $pa_it ); ?></span></li>
					<?php endforeach; ?>
				</ul>
			</div>
		<?php endforeach; ?>
	</div>
</section>
