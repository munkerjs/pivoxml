<?php
/**
 * Kategori vitrini — slider: CSS scroll-snap ile yatay kaydırma + küçük betik (script.js: oklar, noktalar, otomatik geçiş,
 * döngü, klavye). Betik yüklenmese de parmakla/tekerlekle kaydırılır; görünür öğe sayısı CSS değişkeniyle (kayma yok).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_cfg   = \Pivomart\CategoryShowcase::slider( $p );
$pm_look  = 'box' === ( $p['look'] ?? '' ) ? 'box' : 'circle';
$pm_label = '' !== (string) $p['title'] ? (string) $p['title'] : pm_txt( 'cmp_cs_label' );
$pm_style = sprintf( '--pm-cs-lg:%d;--pm-cs-md:%d;--pm-cs-sm:%d', $pm_cfg['lg'], $pm_cfg['md'], $pm_cfg['sm'] );
?>
<div class="pm-cats pm-cats--slider pm-cats--look-<?php echo esc_attr( $pm_look ); ?>" data-pm-c="category-showcase" style="<?php echo esc_attr( $pm_style ); ?>" role="region" aria-roledescription="<?php echo esc_attr( pm_txt( 'cmp_cs_role' ) ); ?>" aria-label="<?php echo esc_attr( $pm_label ); ?>"<?php echo $pm_cfg['auto'] ? ' data-autoplay="' . (int) $pm_cfg['auto'] . '"' : ''; ?><?php echo $pm_cfg['loop'] ? ' data-loop' : ''; ?>>
	<?php if ( $p['title'] ) : ?>
		<div class="pm-sec-head"><h2 class="pm-sec-head__t"><?php echo esc_html( $p['title'] ); ?></h2></div>
	<?php endif; ?>
	<div class="pm-rail pm-cats__vp">
		<ul class="pm-cats__list">
			<?php foreach ( $cats as $c ) : ?>
				<li>
					<a class="pm-cats__item" href="<?php echo esc_url( $c['url'] ); ?>">
						<span class="pm-cats__img"><?php echo $c['img'] ? wp_get_attachment_image( $c['img'], PM_IMG, false, array( 'loading' => 'lazy', 'alt' => '', 'sizes' => 'box' === $pm_look ? '200px' : '140px' ) ) : wc_placeholder_img( 'woocommerce_thumbnail' ); // phpcs:ignore ?></span>
						<span class="pm-cats__name"><?php echo esc_html( $c['name'] ); ?></span>
						<?php $pm_cnt = $p['show_count'] ? pm_txt( 'cmp_cat_count', array( 'sayi' => number_format_i18n( $c['count'] ) ) ) : ''; ?>
						<?php if ( '' !== $pm_cnt ) : ?>
							<small class="pm-cats__count"><?php echo esc_html( $pm_cnt ); ?></small>
						<?php endif; ?>
					</a>
				</li>
			<?php endforeach; ?>
		</ul>
		<?php if ( $pm_cfg['arrows'] ) : ?>
			<button type="button" class="pm-rail__nav pm-rail__prev pm-cats__prev" aria-label="<?php echo esc_attr( pm_txt( 'cmp_prev' ) ); ?>" disabled><?php echo pm_icon( 'chevron-left' ); // phpcs:ignore ?></button>
			<button type="button" class="pm-rail__nav pm-rail__next pm-cats__next" aria-label="<?php echo esc_attr( pm_txt( 'cmp_next' ) ); ?>"><?php echo pm_icon( 'chevron-right' ); // phpcs:ignore ?></button>
		<?php endif; ?>
	</div>
	<?php if ( $pm_cfg['dots'] || $pm_cfg['auto'] ) : ?>
		<div class="pm-cats__ctl">
			<?php if ( $pm_cfg['auto'] ) : ?>
				<button type="button" class="pm-cats__pause" hidden aria-label="<?php echo esc_attr( pm_txt( 'cmp_cs_pause' ) ); ?>" data-pause="<?php echo esc_attr( pm_txt( 'cmp_cs_pause' ) ); ?>" data-play="<?php echo esc_attr( pm_txt( 'cmp_cs_play' ) ); ?>"></button>
			<?php endif; ?>
			<?php if ( $pm_cfg['dots'] ) : ?>
				<div class="pm-cats__dots" role="group" aria-label="<?php echo esc_attr( pm_txt( 'cmp_cs_pages' ) ); ?>" data-dot="<?php echo esc_attr( pm_txt( 'cmp_cs_page', array( 'n' => '{n}' ) ) ); ?>"></div>
			<?php endif; ?>
		</div>
	<?php endif; ?>
</div>
