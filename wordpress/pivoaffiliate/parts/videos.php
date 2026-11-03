<?php
/**
 * Videolar: mp4/webm → <video preload="none"> (tıklayınca yüklenir); YouTube → kapak + tıklayınca youtube-nocookie gömme
 * (sayfa açılışında üçüncü taraf yükü yok); akış (m3u8) → kapak + "platformda izle" ortaklık bağlantısı.
 *
 * @var array $d
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $d['videos'] || ! pa_opt( 'product.videos', true ) ) {
	return;
}
?>
<section class="pa-sec2" id="pa-videos" aria-labelledby="pa-h-videos">
	<h2 class="pa-sec2__t" id="pa-h-videos"><?php echo esc_html( pa_t( 'pa_videos' ) ); ?></h2>
	<ul class="pa-vids">
		<?php foreach ( $d['videos'] as $pa_v ) : ?>
			<?php $pa_label = '' !== $pa_v['title'] ? $pa_v['title'] : pa_t( 'pa_play_video' ); ?>
			<li class="pa-vid">
				<?php if ( 'mp4' === $pa_v['kind'] ) : ?>
					<video class="pa-vid__media" src="<?php echo esc_url( $pa_v['url'] ); ?>"<?php echo '' !== $pa_v['thumb'] ? ' poster="' . esc_url( $pa_v['thumb'] ) . '"' : ''; ?> controls preload="none" playsinline aria-label="<?php echo esc_attr( $pa_label ); ?>"></video>
				<?php elseif ( 'youtube' === $pa_v['kind'] ) : ?>
					<button type="button" class="pa-vid__media pa-vid__btn" data-pa-yt="<?php echo esc_attr( $pa_v['yt'] ); ?>" data-title="<?php echo esc_attr( $pa_label ); ?>">
						<img src="<?php echo esc_url( $pa_v['thumb'] ); ?>" alt="" loading="lazy" decoding="async" width="480" height="360">
						<span class="pa-vid__play"><?php echo pa_icon( 'player-play' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'pa_play_video' ) . ': ' . $pa_label ); ?></span></span>
					</button>
				<?php elseif ( '' !== $d['url'] ) : ?>
					<a class="pa-vid__media pa-vid__btn" href="<?php echo esc_url( $d['url'] ); ?>"<?php echo pa_link_attrs( $d ); // phpcs:ignore WordPress.Security.EscapeOutput ?>>
						<?php if ( '' !== $pa_v['thumb'] ) : ?>
							<img src="<?php echo esc_url( $pa_v['thumb'] ); ?>" alt="" loading="lazy" decoding="async">
						<?php endif; ?>
						<span class="pa-vid__play pa-vid__play--txt"><?php echo pa_icon( 'player-play' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_tp( 'pa_watch_on', $d['platform'] ) ); ?></span>
					</a>
				<?php endif; ?>
				<?php if ( '' !== $pa_v['title'] ) : ?>
					<p class="pa-vid__t"><?php echo esc_html( $pa_v['title'] ); ?></p>
				<?php endif; ?>
			</li>
		<?php endforeach; ?>
	</ul>
</section>
