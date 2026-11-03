<?php
/**
 * Sayfa (Hakkımızda, İletişim, yasal sayfalar …): okunaklı tek sütun.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();
while ( have_posts() ) :
	the_post();
	?>
	<article <?php post_class( 'pa-wrap pa-sec pa-article' ); ?>>
		<?php pa_breadcrumbs( array( array( pa_t( 'home' ), home_url( '/' ) ), array( get_the_title(), '' ) ) ); ?>
		<header class="pa-phead">
			<h1 class="pa-phead__t"><?php the_title(); ?></h1>
		</header>
		<div class="pa-prose"><?php the_content(); ?></div>
		<?php
		wp_link_pages();
		if ( comments_open() || get_comments_number() ) {
			comments_template();
		}
		?>
	</article>
	<?php
endwhile;
get_footer();
