<?php
/**
 * Sayfa şablonu. Elementor ile düzenlenmiş sayfalar tam genişlikte çalışır.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
$pm_elementor = class_exists( '\Elementor\Plugin' ) && \Elementor\Plugin::$instance->documents->get( get_the_ID() ) && \Elementor\Plugin::$instance->documents->get( get_the_ID() )->is_built_with_elementor();
$pm_wc_page   = function_exists( 'is_cart' ) && ( is_cart() || is_checkout() || is_account_page() );
while ( have_posts() ) :
	the_post();
	if ( $pm_elementor ) {
		the_content();
		continue;
	}
	?>
	<div class="pm-container pm-page<?php echo $pm_wc_page ? ' pm-page--wc' : ''; ?>">
		<?php if ( ! is_front_page() ) : ?>
			<header class="pm-page__head"><h1 class="pm-page__title"><?php the_title(); ?></h1></header>
		<?php endif; ?>
		<div class="pm-content"><?php the_content(); ?></div>
	</div>
	<?php
endwhile;
get_footer();
