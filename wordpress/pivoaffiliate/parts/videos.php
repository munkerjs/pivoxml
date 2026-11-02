<?php
/**
 * Ürün videoları: mp4 → <video> (yalnız tıklanınca yüklenir); akış (m3u8) → kapak + Amazon'da izle bağlantısı.
 *
 * @var array      $pa
 * @var WC_Product $product
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( ! $pa['videos'] || ! pa_opt( 'videos', true ) ) {
	return;
}
?>
<section class="pa-sec pa-videos" aria-labelledby="pa-h-videos">
	<h2 class="pa-sec__t" id="pa-h-videos"><?php echo esc_html( pa_t( 'pa_videos' ) ); ?></h2>
	<ul class="pa-vids">
		<?php foreach ( $pa['videos'] as $v ) : ?>
			<li class="pa-vid">
				<?php if ( $v['mp4'] ) : ?>
					<video class="pa-vid__media" src="<?php echo esc_url( $v['url'] ); ?>" <?php echo $v['thumb'] ? 'poster="' . esc_url( $v['thumb'] ) . '"' : ''; ?> controls preload="none" playsinline></video>
				<?php else : ?>
					<a class="pa-vid__media pa-vid__link" href="<?php echo esc_url( pa_buy_url( $product ) ); ?>"<?php echo pa_link_attrs( $product ); // phpcs:ignore ?><?php echo $v['thumb'] ? ' style="background-image:url(' . esc_url( $v['thumb'] ) . ')"' : ''; ?>>
						<span class="pa-vid__play"><?php echo function_exists( 'pm_icon' ) ? pm_icon( 'player-play' ) : ''; // phpcs:ignore ?><?php echo esc_html( pa_t( 'pa_watch_on' ) ); ?></span>
					</a>
				<?php endif; ?>
				<?php if ( $v['title'] ) : ?>
					<p class="pa-vid__t"><?php echo esc_html( $v['title'] ); ?></p>
				<?php endif; ?>
			</li>
		<?php endforeach; ?>
	</ul>
</section>
