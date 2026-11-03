<?php
/**
 * Ürün videoları (Amazon tarzı galeri): solda büyük oynatıcı (16:9), sağda "Bu ürünün videoları" listesi (mobilde altta,
 * yatay kaydırmalı). Her video bir "sahne" (slide): mp4/webm → <video preload="none"> (yalnız seçilince/görünürken
 * yüklenir); YouTube → kapak + düğme (JS youtube-nocookie gömmesini ancak görünürken/seçilince kurar); akış (m3u8) →
 * kapak + "platformda izle" ortaklık bağlantısı (tarayıcı HLS'yi yerel oynatabiliyorsa JS <video>'ya çevirir).
 * İlk video, bölüm görünür olunca SESSİZ otomatik oynar (`product.video_autoplay`; prefers-reduced-motion'da asla).
 * JS yoksa: ilk sahne görünür, mp4 denetimlerle oynatılabilir.
 *
 * @var array $d
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $d['videos'] || ! pa_opt( 'product.videos', true ) ) {
	return;
}
$pa_vids     = array_values( $d['videos'] );
$pa_multi    = count( $pa_vids ) > 1;
$pa_fallback = $d['image_id'] ? (string) wp_get_attachment_image_url( (int) $d['image_id'], 'woocommerce_single' ) : '';
?>
<section class="pa-sec2" id="pa-videos" aria-labelledby="pa-h-videos">
	<h2 class="pa-sec2__t" id="pa-h-videos"><?php echo esc_html( pa_t( 'pa_videos' ) ); ?></h2>
	<div class="pa-vp<?php echo $pa_multi ? ' pa-vp--multi' : ''; ?>" data-pa-vp data-autoplay="<?php echo pa_opt( 'product.video_autoplay', true ) ? '1' : '0'; ?>">
		<div class="pa-vp__stage">
			<?php foreach ( $pa_vids as $pa_i => $pa_v ) : ?>
				<?php
				$pa_label  = '' !== $pa_v['title'] ? $pa_v['title'] : pa_t( 'pa_video_n', array( 'sayi' => (string) ( $pa_i + 1 ) ) );
				$pa_poster = '' !== $pa_v['thumb'] ? $pa_v['thumb'] : $pa_fallback;
				?>
				<div class="pa-vp__slide" data-pa-vs="<?php echo esc_attr( (string) $pa_i ); ?>" data-kind="<?php echo esc_attr( $pa_v['kind'] ); ?>"<?php echo $pa_i > 0 ? ' hidden' : ''; ?>>
					<?php if ( 'mp4' === $pa_v['kind'] ) : ?>
						<video class="pa-vp__media" src="<?php echo esc_url( $pa_v['url'] ); ?>"<?php echo '' !== $pa_poster ? ' poster="' . esc_url( $pa_poster ) . '"' : ''; ?> controls preload="none" playsinline aria-label="<?php echo esc_attr( $pa_label ); ?>"></video>
					<?php elseif ( 'youtube' === $pa_v['kind'] ) : ?>
						<button type="button" class="pa-vp__media pa-vp__cover" data-pa-yt="<?php echo esc_attr( $pa_v['yt'] ); ?>" data-title="<?php echo esc_attr( $pa_label ); ?>">
							<img src="<?php echo esc_url( $pa_poster ); ?>" alt="" loading="lazy" decoding="async" width="480" height="360">
							<span class="pa-vp__play"><?php echo pa_icon( 'player-play' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'pa_play_video' ) . ': ' . $pa_label ); ?></span></span>
						</button>
					<?php elseif ( '' !== $d['url'] ) : ?>
						<a class="pa-vp__media pa-vp__cover" data-pa-hls="<?php echo esc_url( $pa_v['url'] ); ?>" href="<?php echo esc_url( $d['url'] ); ?>"<?php echo pa_link_attrs( $d ); // phpcs:ignore WordPress.Security.EscapeOutput ?>>
							<?php if ( '' !== $pa_poster ) : ?>
								<img src="<?php echo esc_url( $pa_poster ); ?>" alt="" loading="lazy" decoding="async">
							<?php endif; ?>
							<span class="pa-vp__play pa-vp__play--txt"><?php echo pa_icon( 'player-play' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_tp( 'pa_watch_on', $d['platform'] ) ); ?></span>
						</a>
					<?php endif; ?>
					<p class="pa-vp__cap"><?php echo esc_html( $pa_label ); ?></p>
				</div>
			<?php endforeach; ?>
		</div>
		<?php if ( $pa_multi ) : ?>
			<div class="pa-vp__side">
				<h3 class="pa-vp__lt"><?php echo esc_html( pa_t( 'pa_videos_list' ) ); ?> <span>(<?php echo esc_html( (string) count( $pa_vids ) ); ?>)</span></h3>
				<ol class="pa-vp__list">
					<?php foreach ( $pa_vids as $pa_i => $pa_v ) : ?>
						<?php
						$pa_label  = '' !== $pa_v['title'] ? $pa_v['title'] : pa_t( 'pa_video_n', array( 'sayi' => (string) ( $pa_i + 1 ) ) );
						$pa_poster = '' !== $pa_v['thumb'] ? $pa_v['thumb'] : $pa_fallback;
						?>
						<li>
							<button type="button" class="pa-vp__item" data-pa-vi="<?php echo esc_attr( (string) $pa_i ); ?>" aria-current="<?php echo 0 === $pa_i ? 'true' : 'false'; ?>">
								<span class="pa-vp__thumb">
									<?php if ( '' !== $pa_poster ) : ?>
										<img src="<?php echo esc_url( $pa_poster ); ?>" alt="" loading="lazy" decoding="async" width="160" height="90">
									<?php endif; ?>
									<?php echo pa_icon( 'player-play' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
								</span>
								<span class="pa-vp__meta">
									<span class="pa-vp__now"><?php echo esc_html( pa_t( 'pa_now_playing' ) ); ?></span>
									<span class="pa-vp__name"><?php echo esc_html( $pa_label ); ?></span>
									<span class="pa-vp__kind"><?php echo esc_html( 'youtube' === $pa_v['kind'] ? 'YouTube' : ( 'mp4' === $pa_v['kind'] ? pa_t( 'pa_video' ) : (string) $d['platform']['name'] ) ); ?></span>
								</span>
							</button>
						</li>
					<?php endforeach; ?>
				</ol>
			</div>
		<?php endif; ?>
	</div>
</section>
