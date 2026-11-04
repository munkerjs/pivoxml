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
	$pa_bc   = array( array( pa_t( 'home' ), home_url( '/' ) ) );
	if ( pa_blog_url() ) {
		$pa_bc[] = array( get_the_title( (int) get_option( 'page_for_posts' ) ), pa_blog_url() );
	}
	if ( $pa_cats ) {
		$pa_bc[] = array( $pa_cats[0]->name, get_category_link( $pa_cats[0] ) );
	}
	$pa_bc[] = array( get_the_title(), '' );
	?>
	<div class="pa-wrap pa-sec">
	<?php pa_breadcrumbs( $pa_bc ); ?>
	<div class="pa-blog">
	<article <?php post_class( 'pa-article pa-blog__main' ); ?>>
		<?php if ( has_post_thumbnail() ) : ?>
			<figure class="pa-article__img pa-frame"><span class="pa-fold"><?php the_post_thumbnail( 'large', array( 'loading' => 'eager', 'fetchpriority' => 'high', 'decoding' => 'async', 'sizes' => '(min-width: 900px) 760px, 100vw' ) ); ?></span></figure>
		<?php endif; ?>
		<header class="pa-phead">
			<p class="pa-pcard__meta">
				<?php if ( $pa_cats ) : ?>
					<a href="<?php echo esc_url( get_category_link( $pa_cats[0] ) ); ?>"><?php echo esc_html( $pa_cats[0]->name ); ?></a><span aria-hidden="true">/</span>
				<?php endif; ?>
				<time datetime="<?php echo esc_attr( get_the_date( 'c' ) ); ?>"><?php echo esc_html( get_the_date() ); ?></time>
			</p>
			<h1 class="pa-phead__t"><?php the_title(); ?></h1>
			<p class="pa-meta">
				<?php if ( get_the_modified_time( 'U' ) > get_the_time( 'U' ) + DAY_IN_SECONDS ) : ?>
					<span><?php echo esc_html( pa_t( 'updated_on', array( 'tarih' => get_the_modified_date() ) ) ); ?></span>
				<?php endif; ?>
				<span><?php echo pa_icon( 'clock' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'reading_time', array( 'dakika' => pa_reading_minutes( $pa_html ) ) ) ); ?></span>
			</p>
		</header>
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
		</div>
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
		if ( comments_open() || get_comments_number() ) {
			comments_template();
		}
		?>
	</article>
	<?php pa_sidebar( get_the_ID() ); ?>
	</div>
	</div>
	<?php
	$pa_rel = get_posts(
		array(
			'post_type'      => 'post',
			'posts_per_page' => 3,
			'post__not_in'   => array( get_the_ID() ),
			'category__in'   => $pa_cats ? array( (int) $pa_cats[0]->term_id ) : array(),
		)
	);
	if ( $pa_rel ) :
		?>
		<section class="pa-wrap pa-sec" aria-labelledby="pa-h-rel">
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
