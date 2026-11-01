<?php
/**
 * Genel liste şablonu (blog, arşiv).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
?>
<div class="pm-container pm-page">
	<?php if ( is_home() || is_archive() || is_search() ) : ?>
		<header class="pm-page__head"><h1 class="pm-page__title"><?php echo esc_html( is_search() ? pm_txt( 'search_title', array( 'arama' => get_search_query( false ) ) ) : wp_strip_all_tags( get_the_archive_title() ?: single_post_title( '', false ) ) ); ?></h1></header>
	<?php endif; ?>
	<?php if ( have_posts() ) : ?>
		<div class="pm-posts">
			<?php
			while ( have_posts() ) :
				the_post();
				?>
				<article <?php post_class( 'pm-post-card' ); ?>>
					<?php if ( has_post_thumbnail() ) : ?>
						<a class="pm-post-card__img" href="<?php the_permalink(); ?>"><?php the_post_thumbnail( 'medium_large', array( 'loading' => 'lazy' ) ); ?></a>
					<?php endif; ?>
					<h2 class="pm-post-card__t"><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h2>
					<div class="pm-post-card__ex"><?php the_excerpt(); ?></div>
				</article>
			<?php endwhile; ?>
		</div>
		<?php the_posts_pagination( array( 'class' => 'pm-pagination' ) ); ?>
	<?php else : ?>
		<p class="pm-empty"><?php echo esc_html( pm_txt( 'search_empty' ) ); ?></p>
	<?php endif; ?>
</div>
<?php
get_footer();
