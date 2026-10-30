<?php
/**
 * Kampanya detayı: banner, geçerlilik, kısa açıklama, kampanyadaki ürünler (sepete eklenebilir), kullanım şartları.
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;
get_header();
while ( have_posts() ) :
	the_post();
	$pm_c     = pm_campaign( get_the_ID() );
	$pm_now   = time();
	$pm_state = $pm_c['end'] && $pm_c['end'] < $pm_now ? 'Sona erdi' : ( $pm_c['start'] > $pm_now ? wp_date( 'd.m.Y H:i', $pm_c['start'] ) . ' tarihinde başlıyor' : 'Devam ediyor' );
	$pm_ids   = pm_campaign_product_ids( $pm_c );
	$pm_days  = array( 1 => 'Pazartesi', 2 => 'Salı', 3 => 'Çarşamba', 4 => 'Perşembe', 5 => 'Cuma', 6 => 'Cumartesi', 7 => 'Pazar' );
	?>
	<div class="pm-page pm-camp">
		<div class="pm-container">
			<nav class="pm-bc" aria-label="Sayfa yolu"><a href="<?php echo esc_url( home_url( '/' ) ); ?>">Anasayfa</a><span aria-hidden="true">/</span><a href="<?php echo esc_url( (string) get_post_type_archive_link( PM_CAMPAIGN ) ); ?>">Kampanyalar</a><span aria-hidden="true">/</span><span aria-current="page"><?php the_title(); ?></span></nav>
			<div class="pm-camp__top<?php echo has_post_thumbnail() ? ' has-img' : ''; ?>">
			<?php if ( has_post_thumbnail() ) : ?>
				<div class="pm-camp__banner"><?php the_post_thumbnail( 'large', array( 'loading' => 'eager', 'fetchpriority' => 'high', 'sizes' => '(min-width: 1024px) 58vw, 100vw' ) ); ?></div>
			<?php endif; ?>
			<div class="pm-camp__head">
				<div>
					<h1 class="pm-camp__t"><?php the_title(); ?></h1>
					<?php if ( has_excerpt() ) : ?><p class="pm-camp__s"><?php echo esc_html( get_the_excerpt() ); ?></p><?php endif; ?>
				</div>
				<dl class="pm-camp__meta">
					<div><dt>Durum</dt><dd><?php echo esc_html( $pm_state ); ?></dd></div>
					<?php if ( $pm_c['end'] ) : ?><div><dt>Son gün</dt><dd><?php echo esc_html( wp_date( 'd.m.Y H:i', $pm_c['end'] ) ); ?></dd></div><?php endif; ?>
					<?php if ( $pm_c['days'] ) : ?><div><dt>Geçerli günler</dt><dd><?php echo esc_html( implode( ', ', array_map( static fn( $d ) => $pm_days[ $d ], $pm_c['days'] ) ) ); ?></dd></div><?php endif; ?>
					<?php if ( $pm_c['min'] > 0 ) : ?><div><dt>En az sepet</dt><dd><?php echo wp_kses_post( wc_price( $pm_c['min'] ) ); ?></dd></div><?php endif; ?>
				</dl>
			</div>
			</div>
			<?php if ( $pm_ids ) : ?>
				<section class="pm-camp__sec">
					<h2 class="pm-sec-head__t">Kampanyadaki ürünler</h2>
					<ul class="products columns-5">
						<?php
						pm_loop_begin( 'campaign' );
						foreach ( $pm_ids as $pm_id ) {
							$pm_p = wc_get_product( $pm_id );
							if ( $pm_p && $pm_p->is_visible() ) {
								echo Render::structural( 'product-card', array( 'product' => $pm_p ) ); // phpcs:ignore WordPress.Security.EscapeOutput
							}
						}
						?>
					</ul>
				</section>
			<?php endif; ?>
			<?php if ( '' !== trim( get_the_content() ) ) : ?>
				<section class="pm-camp__sec pm-camp__terms">
					<h2 class="pm-sec-head__t">Kampanya kullanım şartları</h2>
					<div class="pm-content"><?php the_content(); ?></div>
				</section>
			<?php endif; ?>
		</div>
	</div>
	<?php
endwhile;
get_footer();
