<?php
/**
 * 404 — sayfa bulunamadı.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

get_header();
$shop = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'shop' ) : home_url( '/' );
?>
<div class="vt-wrap">
	<main id="main" class="vt-main vt-404">
		<h1 class="vt-404-code">404</h1>
		<h2 class="vt-page-title"><?php esc_html_e( 'Page not found', 'velocity-theme' ); ?></h2>
		<p class="vt-404-text"><?php esc_html_e( 'The page may have been moved or removed. Try searching below, or head back to the shop.', 'velocity-theme' ); ?></p>
		<?php get_search_form(); ?>
		<p><a class="vt-btn" href="<?php echo esc_url( $shop ); ?>"><?php esc_html_e( 'Back to Shop', 'velocity-theme' ); ?></a></p>
	</main>
</div>
<?php
get_footer();
