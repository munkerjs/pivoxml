<?php
/**
 * Genel liste şablonu — blog, arşiv ve arama sonuçları (WP geri-düşüş zinciri bunu kullanır).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

get_header();
?>
<div class="vt-wrap vt-layout">
	<main id="main" class="vt-main">
		<?php if ( is_search() ) : ?>
			<h1 class="vt-page-title"><?php printf( esc_html__( '“%s” için sonuçlar', 'velocity-theme' ), esc_html( get_search_query() ) ); ?></h1>
		<?php elseif ( is_archive() ) : ?>
			<h1 class="vt-page-title"><?php the_archive_title(); ?></h1>
			<?php the_archive_description( '<div class="vt-archive-desc">', '</div>' ); ?>
		<?php endif; ?>

		<?php if ( have_posts() ) : ?>
			<div class="vt-posts">
				<?php
				while ( have_posts() ) :
					the_post();
					?>
					<article <?php post_class( 'vt-post' ); ?>>
						<?php if ( has_post_thumbnail() ) : ?>
							<a class="vt-post-thumb" href="<?php the_permalink(); ?>"><?php the_post_thumbnail( 'large' ); ?></a>
						<?php endif; ?>
						<h2 class="vt-post-title"><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h2>
						<div class="vt-post-meta"><?php echo esc_html( get_the_date() ); ?></div>
						<div class="vt-post-excerpt"><?php the_excerpt(); ?></div>
					</article>
					<?php
				endwhile;
				?>
			</div>
			<?php the_posts_pagination( array( 'mid_size' => 2, 'class' => 'vt-pagination' ) ); ?>
		<?php else : ?>
			<p class="vt-empty"><?php esc_html_e( 'İçerik bulunamadı.', 'velocity-theme' ); ?></p>
			<?php get_search_form(); ?>
		<?php endif; ?>
	</main>

	<?php if ( is_active_sidebar( 'blog-sidebar' ) && ! is_search() ) : ?>
		<aside class="vt-sidebar"><?php dynamic_sidebar( 'blog-sidebar' ); ?></aside>
	<?php endif; ?>
</div>
<?php
get_footer();
