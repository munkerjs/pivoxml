<?php
/**
 * Blog yazısı: sayfa yolu, başlık, tarih/okuma süresi, öne çıkan görsel, metin, etiketler, paylaş, diğer yazılar.
 * Elementor'la yapılmış yazı olduğu gibi gösterilir.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
$pm_elementor = class_exists( '\Elementor\Plugin' ) && \Elementor\Plugin::$instance->documents->get( get_the_ID() ) && \Elementor\Plugin::$instance->documents->get( get_the_ID() )->is_built_with_elementor();
while ( have_posts() ) :
	the_post();
	if ( $pm_elementor ) {
		the_content();
		continue;
	}
	$pm_blog = (int) get_option( 'page_for_posts' );
	$pm_cat  = get_the_category();
	$pm_cat  = $pm_cat ? $pm_cat[0] : null;
	?>
	<article class="pm-page pm-blog pm-article">
		<header class="pm-article__head pm-container">
			<nav class="pm-hero__bc" aria-label="<?php echo esc_attr( pm_txt( 'blog_bc_aria' ) ); ?>"><a href="<?php echo esc_url( home_url( '/' ) ); ?>"><?php echo esc_html( pm_txt( 'blog_bc_home' ) ); ?></a><span aria-hidden="true">/</span><?php if ( $pm_blog ) : ?><a href="<?php echo esc_url( get_permalink( $pm_blog ) ); ?>"><?php echo esc_html( get_the_title( $pm_blog ) ); ?></a><span aria-hidden="true">/</span><?php endif; ?><?php if ( $pm_cat ) : ?><a href="<?php echo esc_url( get_category_link( $pm_cat ) ); ?>"><?php echo esc_html( $pm_cat->name ); ?></a><?php endif; ?></nav>
			<h1 class="pm-article__t"><?php the_title(); ?></h1>
			<p class="pm-article__meta"><time datetime="<?php echo esc_attr( get_the_date( 'c' ) ); ?>"><?php echo esc_html( get_the_date( 'j F Y' ) ); ?></time><?php $pm_upd = get_the_modified_date( 'Ymd' ) > get_the_date( 'Ymd' ) ? pm_txt( 'blog_updated', array( 'tarih' => get_the_modified_date( 'j F Y' ) ) ) : ''; ?><?php if ( '' !== $pm_upd ) : ?> · <?php echo esc_html( $pm_upd ); ?><?php endif; ?><?php $pm_rd = pm_txt( 'blog_read', array( 'dk' => pm_reading_minutes( get_the_ID() ) ) ); ?><?php if ( '' !== $pm_rd ) : ?> · <?php echo esc_html( $pm_rd ); ?><?php endif; ?></p>
		</header>
		<?php if ( has_post_thumbnail() ) : ?>
			<figure class="pm-article__img pm-container"><?php the_post_thumbnail( 'large', array( 'loading' => 'eager', 'fetchpriority' => 'high' ) ); ?></figure>
		<?php endif; ?>
		<div class="pm-container">
			<div class="pm-content pm-article__body"><?php the_content(); ?></div>
			<footer class="pm-article__foot">
				<?php the_tags( '<p class="pm-article__tags">', '', '</p>' ); ?>
				<button type="button" class="pm-btn pm-btn--sm" data-pm-share data-title="<?php echo esc_attr( get_the_title() ); ?>" data-url="<?php echo esc_url( get_permalink() ); ?>"><?php echo pm_icon( 'share' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pm_txt( 'blog_share' ) ); ?></button>
			</footer>
		</div>
		<?php
		$pm_more = get_posts( array( 'numberposts' => 3, 'post__not_in' => array( get_the_ID() ), 'category__in' => $pm_cat ? array( $pm_cat->term_id ) : array(), 'fields' => 'ids' ) );
		if ( count( $pm_more ) < 3 ) {
			$pm_more = array_unique( array_merge( $pm_more, get_posts( array( 'numberposts' => 3, 'post__not_in' => array_merge( array( get_the_ID() ), $pm_more ), 'fields' => 'ids' ) ) ) );
		}
		$pm_more = array_slice( $pm_more, 0, 3 );
		if ( $pm_more ) :
			?>
			<section class="pm-container pm-article__more" aria-labelledby="pm-more-t">
				<h2 class="pm-sec-head__t" id="pm-more-t"><?php echo esc_html( pm_txt( 'blog_more' ) ); ?></h2>
				<div class="pm-blog__grid"><?php foreach ( $pm_more as $pm_id ) { pm_post_card( (int) $pm_id, false, 'h3' ); } ?></div>
			</section>
		<?php endif; ?>
	</article>
	<?php
endwhile;
get_footer();
