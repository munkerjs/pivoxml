<?php
/**
 * Tekil yazı şablonu.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

get_header();

while ( have_posts() ) :
	the_post();
	?>
	<div class="vt-wrap vt-layout">
		<main id="main" class="vt-main">
			<article <?php post_class( 'vt-single' ); ?>>
				<h1 class="vt-page-title"><?php the_title(); ?></h1>
				<div class="vt-post-meta"><?php echo esc_html( get_the_date() ); ?></div>
				<?php if ( has_post_thumbnail() ) : ?>
					<div class="vt-single-thumb"><?php the_post_thumbnail( 'large' ); ?></div>
				<?php endif; ?>
				<div class="vt-content">
					<?php
					the_content();
					wp_link_pages( array( 'before' => '<div class="vt-link-pages">', 'after' => '</div>' ) );
					?>
				</div>
			</article>
			<?php
			if ( comments_open() || get_comments_number() ) {
				comments_template();
			}
			?>
		</main>
		<?php if ( is_active_sidebar( 'blog-sidebar' ) ) : ?>
			<aside class="vt-sidebar"><?php dynamic_sidebar( 'blog-sidebar' ); ?></aside>
		<?php endif; ?>
	</div>
	<?php
endwhile;

get_footer();
