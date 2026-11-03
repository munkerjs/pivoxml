<?php
/**
 * Ürün videoları galerisi: küçük resim ızgarası; tıklayınca izleme penceresi (oynatıcı yalnız tıklanınca kurulur).
 * Dosya videolarının karesi, galeri görününce videonun kendisinden alınır (preload=metadata); YouTube kapağı i.ytimg.com.
 *
 * @var array $videos Pivomart\Videos::parse() çıktısı.
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_vg_id = 'pm-vgal-' . wp_unique_id();
?>
<section class="pm-vgal" data-pm-c="vgallery" aria-labelledby="<?php echo esc_attr( $pm_vg_id ); ?>" data-pm-videos="<?php echo esc_attr( wp_json_encode( $videos ) ); ?>">
	<h3 class="pm-vgal__h" id="<?php echo esc_attr( $pm_vg_id ); ?>"><?php echo esc_html( pm_txt( 'pd_videos' ) ); ?> <span class="pm-vgal__n">(<?php echo (int) count( $videos ); ?>)</span></h3>
	<ul class="pm-vgal__grid">
		<?php
		foreach ( $videos as $i => $v ) :
			$pm_vt    = ! empty( $v['title'] ) ? $v['title'] : pm_txt( 'a11y_video_n', array( 'n' => $i + 1 ) );
			$pm_thumb = Pivomart\Videos::thumb( $v );
			?>
			<li>
				<button type="button" class="pm-vgal__item" data-i="<?php echo (int) $i; ?>" aria-haspopup="dialog" aria-label="<?php echo esc_attr( pm_txt( 'pd_video_play', array( 'baslik' => $pm_vt ) ) ); ?>">
					<span class="pm-vgal__thumb">
						<?php if ( $pm_thumb ) : ?>
							<img src="<?php echo esc_url( $pm_thumb ); ?>" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
						<?php else : ?>
							<video data-src="<?php echo esc_url( $v['url'] ); ?>#t=1" preload="none" muted playsinline tabindex="-1" aria-hidden="true"></video>
						<?php endif; ?>
						<span class="pm-vgal__play"><?php echo pm_icon( 'player-play' ); // phpcs:ignore ?></span>
						<span class="pm-vgal__dur" hidden></span>
					</span>
					<span class="pm-vgal__title"><?php echo esc_html( $pm_vt ); ?></span>
				</button>
			</li>
		<?php endforeach; ?>
	</ul>
	<dialog class="pm-vbox" aria-label="<?php echo esc_attr( pm_txt( 'pd_videos' ) ); ?>">
		<button type="button" class="pm-icon-btn pm-vbox__x" aria-label="<?php echo esc_attr( pm_txt( 'priv_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
		<div class="pm-vbox__screen"></div>
		<?php if ( count( $videos ) > 1 ) : ?>
			<div class="pm-vbox__picks" role="tablist">
				<?php foreach ( $videos as $i => $v ) : ?>
					<button type="button" role="tab" class="pm-vbox__pick" data-i="<?php echo (int) $i; ?>" aria-selected="false"><?php echo esc_html( ! empty( $v['title'] ) ? $v['title'] : pm_txt( 'a11y_video_n', array( 'n' => $i + 1 ) ) ); ?></button>
				<?php endforeach; ?>
			</div>
		<?php endif; ?>
	</dialog>
</section>
