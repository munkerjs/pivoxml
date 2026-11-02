<?php
/**
 * Artılar / eksiler (iki sütun; biri boşsa diğeri tam genişlik).
 *
 * @var array $pa
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $pa['pros'] && ! $pa['cons'] ) {
	return;
}
$cols = array_filter( array( 'pros' => $pa['pros'], 'cons' => $pa['cons'] ) );
?>
<section class="pa-sec pa-pc<?php echo 1 === count( $cols ) ? ' pa-pc--one' : ''; ?>">
	<?php foreach ( $cols as $kind => $items ) : ?>
		<div class="pa-pc__col pa-pc__col--<?php echo esc_attr( $kind ); ?>">
			<h2 class="pa-sec__t"><?php echo esc_html( pa_t( 'pa_' . $kind ) ); ?></h2>
			<ul class="pa-pc__list">
				<?php foreach ( $items as $it ) : ?>
					<li><?php echo function_exists( 'pm_icon' ) ? pm_icon( 'pros' === $kind ? 'circle-check' : 'alert-circle' ) : ''; // phpcs:ignore ?><span><?php echo esc_html( $it ); ?></span></li>
				<?php endforeach; ?>
			</ul>
		</div>
	<?php endforeach; ?>
</section>
