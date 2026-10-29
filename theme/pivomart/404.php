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
get_footer();
