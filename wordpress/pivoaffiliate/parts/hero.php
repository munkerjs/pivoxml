<?php
/**
 * Üst blok: galeri + başlık, marka/kategori, kısa karar, "kimler için", ana platform düğmesi + "diğer platformlar" kısa listesi,
 * not, ortaklık açıklaması, son güncelleme. Güvenli mod: fiyat/puan yok.
 *
 * @var array $d    Ürün verisi (pa_product_data).
 * @var array $args cat (WP_Term|null).
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$pa_cat  = $args['cat'] ?? null;
$pa_imgs = array_values( array_unique( array_filter( array_merge( array( $d['image_id'] ), $d['gallery'] ) ) ) );
$pa_imgs = array_slice( $pa_imgs, 0, 10 );
?>
<div class="pa-hero2">
	<div class="pa-gal" data-pa-gal>
		<?php if ( $pa_imgs ) : ?>
			<div class="pa-gal__main">
				<?php
				echo wp_get_attachment_image( // phpcs:ignore WordPress.Security.EscapeOutput
					$pa_imgs[0],
					'woocommerce_single',
					false,
					pa_lcp_attrs() + array( 'alt' => $d['name'], 'decoding' => 'async', 'sizes' => '(min-width: 900px) 560px, 100vw', 'data-pa-gal-main' => '1' )
				);
				?>
			</div>
			<?php if ( count( $pa_imgs ) > 1 ) : ?>
				<ul class="pa-gal__thumbs" aria-label="<?php echo esc_attr( pa_t( 'pa_gallery' ) ); ?>">
					<?php foreach ( $pa_imgs as $pa_n => $pa_img ) : ?>
						<?php
						$pa_src = wp_get_attachment_image_src( $pa_img, 'woocommerce_single' );
						if ( ! $pa_src ) {
							continue;
						}
						?>
						<li>
							<button type="button" class="pa-gal__thumb" data-pa-thumb data-src="<?php echo esc_url( $pa_src[0] ); ?>" data-srcset="<?php echo esc_attr( (string) wp_get_attachment_image_srcset( $pa_img, 'woocommerce_single' ) ); ?>"<?php echo 0 === $pa_n ? ' aria-current="true"' : ''; ?>>
								<?php echo wp_get_attachment_image( $pa_img, 'thumbnail', false, array( 'alt' => '', 'loading' => 'lazy' ) ); ?>
								<span class="pa-sr"><?php echo esc_html( pa_t( 'pa_image_n', array( 'sayi' => $pa_n + 1 ) ) ); ?></span>
							</button>
						</li>
					<?php endforeach; ?>
				</ul>
			<?php endif; ?>
		<?php else : ?>
			<div class="pa-gal__main pa-gal__main--empty"><?php echo pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></div>
		<?php endif; ?>
	</div>

	<div class="pa-sum">
		<?php if ( $pa_cat || '' !== $d['brand'] ) : ?>
			<p class="pa-sum__meta">
				<?php if ( $pa_cat ) : ?>
					<a href="<?php echo esc_url( get_term_link( $pa_cat ) ); ?>"><?php echo esc_html( $pa_cat->name ); ?></a>
				<?php endif; ?>
				<?php if ( '' !== $d['brand'] ) : ?>
					<span><?php echo esc_html( pa_t( 'pa_brand' ) ); ?>: <strong><?php echo esc_html( $d['brand'] ); ?></strong></span>
				<?php endif; ?>
			</p>
		<?php endif; ?>
		<h1 class="pa-sum__t"><?php echo esc_html( $d['name'] ); ?></h1>
		<?php if ( '' !== $d['verdict'] ) : ?>
			<div class="pa-verdict">
				<p class="pa-verdict__t"><?php echo esc_html( pa_t( 'pa_verdict' ) ); ?></p>
				<p class="pa-verdict__d"><?php echo esc_html( $d['verdict'] ); ?></p>
			</div>
		<?php endif; ?>
		<?php if ( $d['best_for'] && pa_opt( 'product.best_for', true ) ) : ?>
			<div class="pa-bestfor">
				<p class="pa-bestfor__t"><?php echo esc_html( pa_t( 'pa_best_for' ) ); ?></p>
				<ul class="pa-chips">
					<?php foreach ( $d['best_for'] as $pa_chip ) : ?>
						<li><span class="pa-chip"><?php echo pa_icon( 'check' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( $pa_chip ); ?></span></li>
					<?php endforeach; ?>
				</ul>
			</div>
		<?php endif; ?>
		<?php if ( $d['unavailable'] ) : ?>
			<p class="pa-note pa-note--warn" role="status"><?php echo pa_icon( 'alert-triangle' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><?php echo esc_html( pa_tp( 'pa_unavailable', $d['platform'] ) ); ?></span></p>
		<?php endif; ?>
		<?php if ( ! empty( $d['offer'] ) ) : ?>
			<div class="pa-cta" data-pa-cta>
				<?php echo pa_buy_link( $d, 'pa_buy', 'pa-btn pa-btn--buy pa-btn--lg' ); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
				<?php if ( count( $d['offers'] ) > 1 ) : ?>
					<div class="pa-alt">
						<span class="pa-alt__t"><?php echo esc_html( pa_t( 'pa_other_platforms' ) ); ?></span>
						<ul class="pa-alt__list">
							<?php foreach ( array_slice( $d['offers'], 1 ) as $pa_o ) : ?>
								<li><a class="pa-alt__a" href="<?php echo esc_url( $pa_o['url'] ); ?>" data-pa-buy="alt"<?php echo pa_link_attrs( $pa_o ); // phpcs:ignore WordPress.Security.EscapeOutput ?>><?php echo esc_html( $pa_o['platform']['name'] . ( ! empty( $pa_o['dup'] ) && '' !== $pa_o['marketplace'] ? ' · ' . $pa_o['marketplace'] : '' ) ); ?><?php echo pa_icon( 'external-link' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a></li>
							<?php endforeach; ?>
						</ul>
					</div>
					<p class="pa-cta__note"><?php echo esc_html( pa_t( 'pa_buy_note_multi' ) ); ?></p>
				<?php else : ?>
					<p class="pa-cta__note"><?php echo esc_html( pa_tp( 'pa_buy_note', $d['offer']['platform'] ) ); ?></p>
				<?php endif; ?>
			</div>
		<?php endif; ?>
		<p class="pa-disclosure"><?php echo pa_icon( 'info-circle' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><?php echo esc_html( pa_disclosure_for( $d ) ); ?></span></p>
		<?php
		// Görünür "Son güncelleme" <time datetime> — Article dateModified ile aynı kaynak (_pa_updated, yoksa yazı değişikliği).
		$pa_ts = '' !== $d['updated'] ? (int) strtotime( $d['updated'] ) : (int) get_post_modified_time( 'U', true, $d['id'] ?? get_the_ID() );
		if ( $pa_ts && pa_opt( 'product.updated', true ) ) {
			$pa_txt = pa_t( 'pa_updated', array( 'tarih' => '{tarih}' ) );
			$pa_tim = '<time datetime="' . esc_attr( gmdate( 'c', $pa_ts ) ) . '">' . esc_html( pa_date( $pa_ts ) ) . '</time>';
			echo '<p class="pa-updated">' . pa_icon( 'calendar' ) . '<span>' . str_replace( esc_html( '{tarih}' ), $pa_tim, esc_html( $pa_txt ) ) . '</span></p>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		?>
	</div>
</div>
