<?php
/**
 * Sayfa şablonu. Elementor ile kurulmuş sayfalarda başlık gizlenebilir (site-post-title meta).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

get_header();

while ( have_posts() ) :
	the_post();
	$hide_title = 'disabled' === get_post_meta( get_the_ID(), 'site-post-title', true );
	?>
	<div class="vt-wrap">
		<main id="main" class="vt-main vt-main--page">
			<?php if ( ! $hide_title ) : ?>
				<h1 class="vt-page-title"><?php the_title(); ?></h1>
			<?php endif; ?>
			<div class="vt-content">
				<?php
				the_content();
				wp_link_pages( array( 'before' => '<div class="vt-link-pages">', 'after' => '</div>' ) );
				?>
			</div>
		</main>
	</div>
	<?php
endwhile;

get_footer();
