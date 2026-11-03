<?php
/**
 * Ürün galerisi: kaydırma (scroll-snap), küçük resimler, yakınlaştırma, tam ekran. Rozetler CSS katmanı (görsel değişmez).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_n       = count( $ids );
$pm_gmax    = max( 0, min( 1200, (int) \Pivomart\Settings::get( 'product.gallery_max', 600 ) ) );
$pm_gpad    = max( 0, min( 15, (int) \Pivomart\Settings::get( 'product.gallery_pad', 5 ) ) );
$pm_upscale = (bool) \Pivomart\Settings::get( 'product.gallery_upscale', false );
$pm_videos  = isset( $videos ) && is_array( $videos ) ? $videos : array(); // alt temanın eski varyant çağrısında yok
?>
<div class="pm-gal pm-gal--<?php echo esc_attr( $pm_gv ); ?><?php echo $pm_videos ? ' pm-gal--has-video' : ''; ?>" data-pm-c="gallery" data-pm-eager style="--pm-gal-max:<?php echo $pm_gmax ? (int) $pm_gmax . 'px' : 'none'; ?>;--pm-gal-pad:<?php echo (int) $pm_gpad; ?>%">
	<div class="pm-gal__stage">
		<?php if ( $badges ) : ?>
			<div class="pm-gal__badges">
				<?php foreach ( $badges as $b ) : ?>
					<span class="pm-badge pm-badge--<?php echo esc_attr( $b['type'] ); ?>"><?php echo esc_html( $b['label'] ); ?></span>
				<?php endforeach; ?>
			</div>
		<?php endif; ?>
		<div class="pm-gal__track" tabindex="0" aria-label="<?php echo esc_attr( pm_txt( 'a11y_gallery' ) ); ?>">
			<?php if ( ! $ids ) : ?>
				<div class="pm-gal__slide"><?php echo wc_placeholder_img( 'woocommerce_single' ); // phpcs:ignore ?></div>
			<?php endif; ?>
			<?php foreach ( $ids as $i => $id ) : ?>
				<?php
				$pm_full = wp_get_attachment_image_src( $id, 'full' );
				// Görsel kendi gerçek genişliğinden büyük gösterilmez (küçük tedarikçi fotoğrafı pikselleşmesin).
				$pm_w = $pm_full ? (int) $pm_full[1] : 0;
				$pm_h = $pm_full ? (int) $pm_full[2] : 0;
				?>
				<figure class="pm-gal__slide" data-full="<?php echo esc_url( $pm_full ? $pm_full[0] : '' ); ?>" data-i="<?php echo (int) $i; ?>"<?php echo ! $pm_upscale && $pm_w > 0 && $pm_h > 0 && min( $pm_w, $pm_h ) < 900 ? ' style="--pm-img-w:' . (int) $pm_w . 'px;--pm-img-h:' . (int) $pm_h . 'px"' : ''; ?>>
					<?php
					echo wp_get_attachment_image(
						$id,
						'woocommerce_single',
						false,
						0 === $i ? pm_img_priority(
							array(
								'class' => 'pm-gal__img',
								'alt'   => $title,
								'sizes' => '(min-width:1024px) 600px, 100vw',
							),
							true
						) : array(
							'class'    => 'pm-gal__img',
							'alt'      => pm_txt( 'a11y_img_alt', array( 'ad' => $title, 'n' => $i + 1 ) ),
							'loading'  => 'lazy',
							'decoding' => 'async',
							'sizes'    => '(min-width:1024px) 600px, 100vw',
						)
					);
					?>
				</figure>
			<?php endforeach; ?>
		</div>
		<?php if ( $pm_n > 1 ) : ?>
			<button type="button" class="pm-gal__nav pm-gal__prev" aria-label="<?php echo esc_attr( pm_txt( 'a11y_prev_img' ) ); ?>"><?php echo pm_icon( 'chevron-left' ); // phpcs:ignore ?></button>
			<button type="button" class="pm-gal__nav pm-gal__next" aria-label="<?php echo esc_attr( pm_txt( 'a11y_next_img' ) ); ?>"><?php echo pm_icon( 'chevron-right' ); // phpcs:ignore ?></button>
			<span class="pm-gal__count" aria-hidden="true"><b>1</b> / <?php echo (int) $pm_n; ?></span>
		<?php endif; ?>
		<button type="button" class="pm-gal__zoom" aria-label="<?php echo esc_attr( pm_txt( 'a11y_zoom' ) ); ?>"><?php echo pm_icon( 'zoom-in' ); // phpcs:ignore ?></button>
		<?php if ( $pm_videos ) : ?>
			<button type="button" class="pm-gal__video" aria-haspopup="dialog" data-pm-videos="<?php echo esc_attr( wp_json_encode( $pm_videos ) ); ?>"><?php echo pm_icon( 'player-play' ); // phpcs:ignore ?><span><?php echo esc_html( pm_txt( 'pd_watch_video' ) ); ?></span></button>
		<?php endif; ?>
	</div>
	<?php if ( $pm_n > 1 ) : ?>
		<div class="pm-gal__thumbs" role="tablist" aria-label="<?php echo esc_attr( pm_txt( 'a11y_pick_img' ) ); ?>">
			<?php foreach ( $ids as $i => $id ) : ?>
				<button type="button" role="tab" class="pm-gal__thumb<?php echo 0 === $i ? ' is-active' : ''; ?>" data-i="<?php echo (int) $i; ?>" aria-selected="<?php echo 0 === $i ? 'true' : 'false'; ?>" aria-label="<?php echo esc_attr( pm_txt( 'a11y_img_n', array( 'n' => $i + 1 ) ) ); ?>">
					<?php echo wp_get_attachment_image( $id, PM_IMG, false, array( 'loading' => 'lazy', 'alt' => '' ) ); ?>
				</button>
			<?php endforeach; ?>
		</div>
	<?php endif; ?>
	<dialog class="pm-lightbox" aria-label="<?php echo esc_attr( pm_txt( 'a11y_viewer' ) ); ?>">
		<button type="button" class="pm-icon-btn pm-lightbox__x" aria-label="<?php echo esc_attr( pm_txt( 'priv_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
		<img class="pm-lightbox__img" alt="">
		<?php if ( $pm_n > 1 ) : ?>
			<button type="button" class="pm-gal__nav pm-lightbox__prev" aria-label="<?php echo esc_attr( pm_txt( 'cmp_prev' ) ); ?>"><?php echo pm_icon( 'chevron-left' ); // phpcs:ignore ?></button>
			<button type="button" class="pm-gal__nav pm-lightbox__next" aria-label="<?php echo esc_attr( pm_txt( 'cmp_next' ) ); ?>"><?php echo pm_icon( 'chevron-right' ); // phpcs:ignore ?></button>
		<?php endif; ?>
	</dialog>
	<?php if ( $pm_videos ) : ?>
		<dialog class="pm-vbox" aria-label="<?php echo esc_attr( pm_txt( 'pd_watch_video' ) ); ?>">
			<button type="button" class="pm-icon-btn pm-vbox__x" aria-label="<?php echo esc_attr( pm_txt( 'priv_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
			<div class="pm-vbox__screen"></div>
			<?php if ( count( $pm_videos ) > 1 ) : ?>
				<div class="pm-vbox__picks" role="tablist">
					<?php foreach ( $pm_videos as $i => $v ) : ?>
						<button type="button" role="tab" class="pm-vbox__pick" data-i="<?php echo (int) $i; ?>" aria-selected="false"><?php echo esc_html( ! empty( $v['title'] ) ? $v['title'] : pm_txt( 'a11y_video_n', array( 'n' => $i + 1 ) ) ); ?></button>
					<?php endforeach; ?>
				</div>
			<?php endif; ?>
		</dialog>
	<?php endif; ?>
</div>
