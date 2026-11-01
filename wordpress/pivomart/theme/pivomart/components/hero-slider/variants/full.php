<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-hero pm-hero--<?php echo esc_attr( $variant ); ?> pm-ratio-<?php echo esc_attr( $p['ratio'] ); ?>"<?php echo $style ? ' style="' . esc_attr( $style ) . '"' : ''; ?> data-pm-c="hero-slider" data-pm-eager data-autoplay="<?php echo $p['autoplay'] ? (int) $p['interval'] : 0; ?>">
	<div class="pm-hero__track">
		<?php foreach ( $slides as $i => $s ) : ?>
			<?php
			$pm_tag   = $s['link']['url'] ? 'a' : 'div';
			$pm_attrs = $s['link']['url'] ? ' href="' . esc_url( $s['link']['url'] ) . '"' . ( $s['link']['new_tab'] ? ' target="_blank" rel="noopener"' : '' ) : '';
			$pm_img   = array( 'class' => 'pm-hero__img', 'alt' => $s['title'] ?: '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '100vw', 'style' => pm_img_ratio_style( (int) $s['image'] ) );
			if ( 0 === $i ) {
				$pm_img = pm_img_priority( $pm_img, true ); // İlk slayt: sayfanın en önemli görseli.
			}
			?>
			<<?php echo $pm_tag; // phpcs:ignore ?> class="pm-hero__slide pm-bgc-<?php echo esc_attr( $s['bg'] ); ?>"<?php echo $pm_attrs; // phpcs:ignore WordPress.Security.EscapeOutput -- yukarıda kaçışlı. ?> aria-roledescription="<?php echo esc_attr( pm_txt( 'cmp_slide_role' ) ); ?>" aria-label="<?php echo esc_attr( sprintf( '%d / %d', $i + 1, count( $slides ) ) ); ?>">
				<?php if ( $s['image'] ) : ?>
					<picture>
						<?php if ( $s['image_mobile'] ) : ?>
							<source media="(max-width: 767px)" srcset="<?php echo esc_attr( (string) wp_get_attachment_image_srcset( $s['image_mobile'], 'large' ) ?: (string) wp_get_attachment_image_url( $s['image_mobile'], 'large' ) ); ?>">
						<?php endif; ?>
						<?php echo wp_get_attachment_image( $s['image'], 'full', false, $pm_img ); ?>
					</picture>
				<?php endif; ?>
				<?php if ( 'split' === $variant || $s['title'] ) : ?>
					<span class="pm-hero__txt">
						<?php if ( $s['title'] ) : ?><span class="pm-hero__t"><?php echo esc_html( $s['title'] ); ?></span><?php endif; ?>
						<?php if ( $s['text'] ) : ?><span class="pm-hero__d"><?php echo esc_html( $s['text'] ); ?></span><?php endif; ?>
						<?php if ( $s['button'] ) : ?><span class="pm-btn pm-btn--primary pm-hero__b"><?php echo esc_html( $s['button'] ); ?></span><?php endif; ?>
					</span>
				<?php endif; ?>
			</<?php echo $pm_tag; // phpcs:ignore ?>>
		<?php endforeach; ?>
	</div>
	<?php if ( count( $slides ) > 1 ) : ?>
		<button type="button" class="pm-hero__nav pm-hero__prev" aria-label="<?php echo esc_attr( pm_txt( 'cmp_prev' ) ); ?>"><?php echo pm_icon( 'chevron-left' ); // phpcs:ignore ?></button>
		<button type="button" class="pm-hero__nav pm-hero__next" aria-label="<?php echo esc_attr( pm_txt( 'cmp_next' ) ); ?>"><?php echo pm_icon( 'chevron-right' ); // phpcs:ignore ?></button>
		<div class="pm-hero__dots" role="tablist">
			<?php foreach ( $slides as $i => $s ) : ?>
				<button type="button" role="tab" aria-label="<?php echo esc_attr( pm_txt( 'cmp_slide_n', array( 'n' => $i + 1 ) ) ); ?>" aria-selected="<?php echo 0 === $i ? 'true' : 'false'; ?>" data-i="<?php echo (int) $i; ?>"></button>
			<?php endforeach; ?>
		</div>
	<?php endif; ?>
</div>
