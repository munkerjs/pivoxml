<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-cats pm-cats--<?php echo esc_attr( $variant ); ?>">
	<?php if ( $p['title'] ) : ?>
		<div class="pm-sec-head"><h2 class="pm-sec-head__t"><?php echo esc_html( $p['title'] ); ?></h2></div>
	<?php endif; ?>
	<ul class="pm-cats__list">
		<?php foreach ( $cats as $c ) : ?>
			<li>
				<a class="pm-cats__item" href="<?php echo esc_url( $c['url'] ); ?>">
					<?php if ( 'chips' !== $variant ) : ?>
						<span class="pm-cats__img"><?php echo $c['img'] ? wp_get_attachment_image( $c['img'], PM_IMG, false, array( 'loading' => 'lazy', 'alt' => '', 'sizes' => '140px' ) ) : wc_placeholder_img( 'woocommerce_thumbnail' ); // phpcs:ignore ?></span>
					<?php endif; ?>
					<span class="pm-cats__name"><?php echo esc_html( $c['name'] ); ?></span>
					<?php $pm_cnt = $p['show_count'] ? pm_txt( 'cmp_cat_count', array( 'sayi' => number_format_i18n( $c['count'] ) ) ) : ''; ?>
					<?php if ( '' !== $pm_cnt ) : ?>
						<small class="pm-cats__count"><?php echo esc_html( $pm_cnt ); ?></small>
					<?php endif; ?>
				</a>
			</li>
		<?php endforeach; ?>
	</ul>
</div>
