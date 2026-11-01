<?php
/**
 * Masaüstünde açık sütun; telefonda başlığa dokununca açılır-kapanır.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-fl">
	<button type="button" class="pm-fl__t" aria-expanded="false"><?php echo esc_html( $p['title'] ); ?><?php echo pm_icon( 'chevron-down' ); // phpcs:ignore ?></button>
	<ul class="pm-fl__l">
		<?php foreach ( $links as $l ) : ?>
			<li><a href="<?php echo esc_url( $l['url'] ); ?>"><?php echo esc_html( $l['label'] ); ?></a></li>
		<?php endforeach; ?>
	</ul>
</div>
