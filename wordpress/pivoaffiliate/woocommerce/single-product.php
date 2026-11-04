<?php
/**
 * Ürün inceleme sayfası (blog yazısı gibi; satış sayfası DEĞİL).
 *
 * Üstte: görseller + başlık, kısa karar, "kimler için", platform bağlantısı (ör. "Amazon'dan satın al"), not, ortaklık
 * açıklaması, güncelleme tarihi. Altta (veri varsa; boş bölüm basılmaz): kullanıcılar ne diyor (yorum özeti), artılar/
 * eksiler, detaylı inceleme, karşılaştırma, teknik özellikler, videolar, nereden alınır (birden çok platform), SSS; ardından benzer ürünler.
 * 1.3.0: hero altı blog yazısı düzeni — solda bölümler, sağda kenar çubuğu ("Bu sayfada" + son incelemeler/yazılar/kategoriler). Harici olmayan (elle eklenmiş) üründe sade içerik görünümü.
 * Woo kancaları (before/after_single_product: bildirimler, eklentiler) korunur.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

while ( have_posts() ) :
	the_post();
	$pa_product = wc_get_product( get_the_ID() );
	do_action( 'woocommerce_before_single_product' );

	if ( ! pa_is_affiliate( $pa_product ) ) {
		?>
		<article class="pa-wrap pa-sec pa-article">
			<header class="pa-phead"><h1 class="pa-phead__t"><?php the_title(); ?></h1></header>
			<?php if ( has_post_thumbnail() ) : ?>
				<figure class="pa-article__img"><?php the_post_thumbnail( 'large' ); ?></figure>
			<?php endif; ?>
			<div class="pa-prose"><?php the_content(); ?></div>
		</article>
		<?php
		do_action( 'woocommerce_after_single_product' );
		continue;
	}

	$pa_d   = pa_product_data( get_the_ID() );
	$pa_cat = pa_product_leaf_cat( get_the_ID() );

	// İnceleme metni (ürün açıklaması) + alt başlıkları.
	$pa_review = (string) apply_filters( 'the_content', $pa_product->get_description() );
	$pa_review = '' === trim( wp_strip_all_tags( $pa_review ) ) ? array( 'html' => '', 'toc' => array() ) : pa_toc_build( $pa_review, 2 );

	// Karşılaştırma: aynı kategoriden özelliği olan ürünler (en çok 3).
	$pa_related = pa_related_ids( get_the_ID(), max( (int) pa_opt( 'product.related', 4 ), 6 ) );
	$pa_cmp_ids = array();
	if ( pa_opt( 'product.compare', true ) && $pa_d['specs'] ) {
		foreach ( $pa_related as $pa_rid ) {
			if ( pa_product_data( $pa_rid )['specs'] ) {
				$pa_cmp_ids[] = $pa_rid;
			}
			if ( count( $pa_cmp_ids ) >= 3 ) {
				break;
			}
		}
	}
	$pa_cmp_rows = $pa_cmp_ids ? pa_compare_rows(
		array_map( static fn( $i ) => array( 'id' => $i, 'specs' => pa_product_data( $i )['specs'] ), array_merge( array( get_the_ID() ), $pa_cmp_ids ) )
	) : array();

	// Bölümler — yalnız verisi olanlar, `product.sections` sırası/görünürlüğüyle; "Bu sayfada" gezinmesi bunlardan.
	$pa_avail = array(
		'highlights' => $pa_d['highlights'] ? pa_t( 'pa_highlights' ) : '',
		'pros-cons'  => ( $pa_d['pros'] || $pa_d['cons'] ) ? pa_t( 'pa_pros' ) . ' / ' . pa_t( 'pa_cons' ) : '',
		'review'     => '' !== $pa_review['html'] ? pa_t( 'pa_review' ) : '',
		'compare'    => $pa_cmp_rows ? pa_t( 'pa_compare' ) : '',
		'specs'      => $pa_d['specs'] ? pa_t( 'pa_specs' ) : '',
		'videos'     => ( $pa_d['videos'] && pa_opt( 'product.videos', true ) ) ? pa_t( 'pa_videos' ) : '',
		'offers'     => count( $pa_d['offers'] ) > 1 ? pa_t( 'pa_where_to_buy' ) : '',
		'faq'        => $pa_d['faq'] ? pa_t( 'pa_faq' ) : '',
	);
	list( , $pa_order ) = pa_sanitize_order( array( 'options' => pa_product_sections() ), (string) pa_opt( 'product.sections', '' ) );
	$pa_sections        = array();
	foreach ( '' === (string) $pa_order ? array() : explode( ',', (string) $pa_order ) as $pa_k ) {
		if ( '' !== ( $pa_avail[ $pa_k ] ?? '' ) ) {
			$pa_sections[ $pa_k ] = $pa_avail[ $pa_k ];
		}
	}
	// Detaylı inceleme metnine (yeterince uzunsa) metin içi reklam.
	if ( '' !== $pa_review['html'] && function_exists( 'pa_ads_in_content' ) ) {
		$pa_review['html'] = pa_ads_in_content( $pa_review['html'], 'product_content' );
	}

	$pa_bc   = array_merge( array( array( pa_t( 'home' ), home_url( '/' ) ) ), pa_term_trail( $pa_cat ) );
	$pa_bc[] = array( $pa_d['name'], '' );
	?>
	<article id="product-<?php the_ID(); ?>" <?php wc_product_class( 'pa-pd', $pa_product ); ?>>
		<div class="pa-wrap">
			<?php
			if ( pa_opt( 'product.breadcrumbs', true ) ) {
				pa_breadcrumbs( $pa_bc );
			}
			pa_part( 'hero', $pa_d, array( 'cat' => $pa_cat ) );
			pa_ad( 'product_top' );
			?>
		</div>
		<?php if ( $pa_sections ) : ?>
			<?php
			// "Bu sayfada" (≥2 bölüm) sağ kenar çubuğunun ilk kutusudur (yapışkan); altında son incelemeler, yazılar, kategoriler.
			ob_start();
			if ( count( $pa_sections ) > 1 ) :
				?>
				<nav class="pa-pd__nav pa-aside__sec" aria-label="<?php echo esc_attr( pa_t( 'on_this_page' ) ); ?>">
					<p class="pa-aside__h"><?php echo esc_html( pa_t( 'on_this_page' ) ); ?></p>
					<ol>
						<?php foreach ( $pa_sections as $pa_id => $pa_label ) : ?>
							<li>
								<a href="#pa-<?php echo esc_attr( $pa_id ); ?>"><?php echo esc_html( $pa_label ); ?></a>
								<?php if ( 'review' === $pa_id && $pa_review['toc'] ) : ?>
									<ol>
										<?php foreach ( $pa_review['toc'] as $pa_h ) : ?>
											<li><a href="#<?php echo esc_attr( $pa_h['id'] ); ?>"><?php echo esc_html( $pa_h['text'] ); ?></a></li>
										<?php endforeach; ?>
									</ol>
								<?php endif; ?>
							</li>
						<?php endforeach; ?>
					</ol>
				</nav>
				<?php
			endif;
			$pa_nav = (string) ob_get_clean();
			?>
			<div class="pa-wrap pa-blog pa-pd__layout<?php echo pa_opt( 'product.sidebar', true ) ? '' : ' no-side'; ?>">
				<div class="pa-pd__body pa-blog__main">
					<?php
					foreach ( array_keys( $pa_sections ) as $pa_id ) {
						pa_part(
							$pa_id,
							$pa_d,
							array(
								'review' => $pa_review,
								'ids'    => array_merge( array( get_the_ID() ), $pa_cmp_ids ),
								'rows'   => $pa_cmp_rows,
							)
						);
					}
					?>
				</div>
				<?php
				if ( pa_opt( 'product.sidebar', true ) ) {
					pa_sidebar( get_the_ID(), $pa_nav );
				}
				?>
			</div>
		<?php endif; ?>
		<div class="pa-wrap"><?php pa_ad( 'product_bottom' ); ?></div>
		<?php pa_part( 'related', $pa_d, array( 'ids' => array_slice( $pa_related, 0, (int) pa_opt( 'product.related', 4 ) ) ) ); ?>
		<?php pa_part( 'sticky-cta', $pa_d ); ?>
	</article>
	<?php
	do_action( 'woocommerce_after_single_product' );
endwhile;

get_footer();
