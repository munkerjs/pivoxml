<?php
/**
 * 404 — ölü sayfayı satışa çevirir (Plan C: çok satanlar + popüler kategoriler).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
?>
<div class="pm-container pm-page pm-404">
	<h1 class="pm-page__title">Aradığınız sayfayı bulamadık</h1>
	<p>Sayfa taşınmış ya da kaldırılmış olabilir. Aşağıdan aramayı deneyebilirsiniz.</p>
	<form role="search" method="get" class="pm-search pm-search--inline" action="<?php echo esc_url( home_url( '/' ) ); ?>">
		<input type="search" name="s" placeholder="Ürün ara…" aria-label="Ürün ara">
		<input type="hidden" name="post_type" value="product">
		<button class="pm-btn pm-btn--primary" type="submit">Ara</button>
	</form>
	<?php do_action( 'pm_404_after' ); ?>
</div>
<?php
// Ölü sayfayı satışa çevir: çok satanlar vitrini (spec 5B).
if ( function_exists( 'WC' ) ) {
	echo \Pivomart\Render::layout( // phpcs:ignore WordPress.Security.EscapeOutput
		\Pivomart\Layout::validate(
			array( 'sections' => array( array( 'items' => array( array( 'c' => 'product-showcase', 'v' => 'carousel', 'p' => array( 'title' => 'Çok satanlar', 'source' => array( 'type' => 'best_selling', 'limit' => 12 ), 'columns' => 6 ) ) ) ) ) ),
			array( \Pivomart\Registry::class, 'has_variant' )
		)
	);
}
?>
<?php
get_footer();
