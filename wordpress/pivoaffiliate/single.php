<?php
/**
 * Blog yazısı: başlık, tarih/okuma süresi, öne çıkan görsel, içindekiler (≥3 H2), içerik, etiketler, ilgili yazılar.
 * İçerikte [pa_product] / [pa_compare] kısa kodları ürün kutusu ve karşılaştırma tablosu basar (ortaklık bildirimi footer'da).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();
while ( have_posts() ) :
	the_post();
	$pa_html = (string) apply_filters( 'the_content', get_the_content() );
	$pa_toc  = pa_toc_build( $pa_html );
	$pa_cats = get_the_category();
	// "Uncategorized" okuyucuya bilgi vermez: bant ve yol yalnız gerçek kategoriyi gösterir.
	$pa_cat  = current( array_filter( $pa_cats, static fn( $c ) => (int) get_option( 'default_category' ) !== (int) $c->term_id ) );
	$pa_bc   = array( array( pa_t( 'home' ), home_url( '/' ) ) );
	if ( pa_blog_url() ) {
		$pa_bc[] = array( get_the_title( (int) get_option( 'page_for_posts' ) ), pa_blog_url() );
	}
	if ( $pa_cat ) {
		$pa_bc[] = array( $pa_cat->name, get_category_link( $pa_cat ) );
	}
	$pa_bc[] = array( get_the_title(), '' );
	$pa_side  = (bool) pa_opt( 'blog.sidebar', true );
	// "Bu yazıdaki ürünler": içerikteki [pa_product] / [pa_compare] kısa kodlarının incelemeleri (yayında olanlar).
	$pa_prods = pa_opt( 'blog.products', true ) ? array_values( array_filter( pa_shortcode_product_ids( (string) get_post()->post_content ), static fn( $i ) => 'publish' === get_post_status( $i ) && 'product' === get_post_type( $i ) ) ) : array();
	if ( ! pa_opt( 'blog.toc', true ) ) {
		$pa_toc['toc'] = array();
	}
	$pa_toc['html'] = pa_ads_in_content( pa_prose_procon( $pa_toc['html'] ), 'post_content' );
	?>
	<div class="pa-posthero">
		<div class="pa-wrap">
			<?php pa_breadcrumbs( $pa_bc ); ?>
			<header class="pa-posthero__grid<?php echo has_post_thumbnail() ? ' has-img' : ''; ?>">
				<div class="pa-posthero__txt">
					<?php if ( $pa_cat ) : ?>
						<a class="pa-posthero__cat" href="<?php echo esc_url( get_category_link( $pa_cat ) ); ?>"><?php echo esc_html( $pa_cat->name ); ?></a>
					<?php endif; ?>
					<h1 class="pa-posthero__t"><?php the_title(); ?></h1>
					<?php if ( has_excerpt() ) : ?>
						<p class="pa-posthero__d"><?php echo esc_html( get_the_excerpt() ); ?></p>
					<?php endif; ?>
					<p class="pa-meta pa-posthero__meta">
						<time datetime="<?php echo esc_attr( get_the_date( 'c' ) ); ?>"><?php echo esc_html( get_the_date() ); ?></time>
						<?php if ( get_the_modified_time( 'U' ) > get_the_time( 'U' ) + DAY_IN_SECONDS ) : ?>
							<span><?php echo esc_html( pa_t( 'updated_on', array( 'tarih' => get_the_modified_date() ) ) ); ?></span>
						<?php endif; ?>
						<?php if ( pa_opt( 'blog.reading_time', true ) ) : ?>
							<span><?php echo pa_icon( 'clock' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'reading_time', array( 'dakika' => pa_reading_minutes( $pa_html ) ) ) ); ?></span>
						<?php endif; ?>
					</p>
				</div>
				<?php if ( has_post_thumbnail() ) : ?>
					<figure class="pa-posthero__img<?php echo pa_opt( 'blog.frame', true ) ? ' is-framed' : ''; ?>"><?php the_post_thumbnail( 'large', pa_lcp_attrs() + array( 'decoding' => 'async', 'sizes' => '(min-width: 900px) 420px, 100vw' ) ); ?></figure>
				<?php endif; ?>
			</header>
		</div>
	</div>
	<div class="pa-wrap pa-postbody">
	<div class="pa-blog<?php echo $pa_side ? '' : ' no-side'; ?>">
	<div class="pa-blog__main">
	<article <?php post_class( 'pa-article pa-postcard' ); ?>>
		<?php pa_ad( 'post_top' ); ?>
		<?php if ( $pa_prods ) : ?>
			<section class="pa-inpost" aria-labelledby="pa-h-inpost">
				<p class="pa-inpost__t" id="pa-h-inpost"><?php echo pa_icon( 'tag' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'in_this_post' ) ); ?></p>
				<ul class="pa-inpost__list">
					<?php foreach ( array_slice( $pa_prods, 0, 8 ) as $pa_pid ) : ?>
						<?php $pa_pd = pa_product_data( (int) $pa_pid ); ?>
						<?php if ( '' === $pa_pd['name'] ) : ?>
							<?php continue; ?>
						<?php endif; ?>
						<li class="pa-inpost__item">
							<a class="pa-inpost__img" href="<?php echo esc_url( $pa_pd['permalink'] ); ?>" tabindex="-1" aria-hidden="true"><?php echo $pa_pd['image_id'] ? wp_get_attachment_image( $pa_pd['image_id'], 'woocommerce_single', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '72px' ) ) : pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
							<span class="pa-inpost__txt">
								<a class="pa-inpost__name" href="<?php echo esc_url( $pa_pd['permalink'] ); ?>"><?php echo esc_html( $pa_pd['name'] ); ?></a>
								<span class="pa-inpost__acts">
									<a href="<?php echo esc_url( $pa_pd['permalink'] ); ?>"><?php echo esc_html( pa_t( 'read_review' ) ); ?></a>
									<?php echo pa_buy_link( $pa_pd, 'pa_card_buy', 'pa-inpost__buy' ); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
								</span>
							</span>
						</li>
					<?php endforeach; ?>
				</ul>
			</section>
		<?php endif; ?>
		<div class="pa-read<?php echo $pa_toc['toc'] ? ' has-toc' : ''; ?>">
			<?php if ( $pa_toc['toc'] ) : ?>
				<nav class="pa-toc" aria-label="<?php echo esc_attr( pa_t( 'toc' ) ); ?>">
					<p class="pa-toc__t"><?php echo esc_html( pa_t( 'toc' ) ); ?></p>
					<ol>
						<?php foreach ( $pa_toc['toc'] as $pa_t ) : ?>
							<li><a href="#<?php echo esc_attr( $pa_t['id'] ); ?>"><?php echo esc_html( $pa_t['text'] ); ?></a></li>
						<?php endforeach; ?>
					</ol>
				</nav>
			<?php endif; ?>
			<div class="pa-prose"><?php echo $pa_toc['html']; // phpcs:ignore WordPress.Security.EscapeOutput -- the_content çıktısı. ?></div>
			<?php if ( $pa_prods ) : ?>
				<?php // Yazı sonu: yazıdaki ürünler yeniden, satın alma bağlantılarıyla (ürün kutusu = [pa_product]). ?>
				<section class="pa-prose pa-shop" aria-labelledby="pa-h-shop">
					<h2 id="pa-h-shop"><?php echo esc_html( pa_t( 'shop_title' ) ); ?></h2>
					<p><?php echo esc_html( pa_t( 'shop_intro' ) ); ?></p>
					<?php foreach ( array_slice( $pa_prods, 0, 8 ) as $pa_pid ) : ?>
						<?php echo do_shortcode( '[pa_product id="' . (int) $pa_pid . '"]' ); // phpcs:ignore WordPress.Security.EscapeOutput -- kısa kod çıktısı kaçışlı. ?>
					<?php endforeach; ?>
				</section>
			<?php endif; ?>
		</div>
		<?php
		$pa_pin_img = get_the_post_thumbnail_url( null, 'large' );
		if ( $pa_pin_img && pa_opt( 'blog.pin_button', true ) ) :
			$pa_pin = add_query_arg(
				array(
					'url'         => rawurlencode( get_permalink() ),
					'media'       => rawurlencode( $pa_pin_img ),
					'description' => rawurlencode( get_the_title() ),
				),
				'https://www.pinterest.com/pin/create/button/'
			);
			?>
			<p class="pa-pinit"><a href="<?php echo esc_url( $pa_pin ); ?>" target="_blank" rel="noopener nofollow"><?php echo esc_html( pa_t( 'pin_it' ) ); ?></a></p>
		<?php endif; ?>
		<?php pa_ad( 'post_bottom' ); ?>
		<?php
		wp_link_pages();
		$pa_tags = get_the_tags();
		if ( $pa_tags ) {
			echo '<p class="pa-tags"><span>' . esc_html( pa_t( 'tags' ) ) . ':</span> ';
			foreach ( $pa_tags as $pa_tag ) {
				echo '<a class="pa-tag" href="' . esc_url( get_tag_link( $pa_tag ) ) . '">' . esc_html( $pa_tag->name ) . '</a> ';
			}
			echo '</p>';
		}
		?>
	</article>
	<?php if ( comments_open() || get_comments_number() ) : ?>
		<div class="pa-postcard pa-postcomments"><?php comments_template(); ?></div>
	<?php endif; ?>
	</div>
	<?php
	if ( $pa_side ) {
		pa_sidebar( get_the_ID(), '', $pa_prods );
	}
	?>
	</div>
	</div>
	<?php
	$pa_rel = get_posts(
		array(
			'post_type'      => 'post',
			'posts_per_page' => max( 1, (int) pa_opt( 'blog.related', 3 ) ),
			'post__not_in'   => array( get_the_ID() ),
			'category__in'   => $pa_cats ? array( (int) $pa_cats[0]->term_id ) : array(),
		)
	);
	if ( $pa_rel && (int) pa_opt( 'blog.related', 3 ) > 0 ) :
		?>
		<section class="pa-wrap pa-sec pa-postrel" aria-labelledby="pa-h-rel">
			<?php pa_box_head( pa_t( 'related_posts' ), '', 'pa-h-rel' ); ?>
			<div class="pa-pgrid">
				<?php
				foreach ( $pa_rel as $pa_p ) {
					pa_post_card( $pa_p );
				}
				?>
			</div>
		</section>
		<?php
	endif;
endwhile;
get_footer();
