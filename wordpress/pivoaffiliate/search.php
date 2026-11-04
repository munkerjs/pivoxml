<?php
/**
 * Arama sonuçları (1.2.0, liste sayfalarıyla aynı düzen): H1 "… için arama sonuçları", sol süzgeç (kategoriler, markalar,
 * platform), sıralama + ızgara/liste; ürün incelemeleri ve blog yazıları ayrı H2 bölümlerinde. Sonuç yoksa son incelemeler.
 * Ürün + yazı birlikte aranır (inc/woo.php pre_get_posts); marka/platform süzgeci yalnız ürünleri getirir.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

global $wp_query;
$pa_q        = get_search_query( false );
$pa_products = array();
$pa_posts    = array();
while ( have_posts() ) {
	the_post();
	if ( 'product' === get_post_type() ) {
		$pa_products[] = get_the_ID();
	} else {
		$pa_posts[] = get_post();
	}
}
ob_start();
pa_list_sidebar( null );
$pa_side = (string) ob_get_clean();
?>
<div class="pa-wrap pa-sec">
	<?php pa_breadcrumbs( array( array( pa_t( 'home' ), home_url( '/' ) ), array( pa_t( 'search_title', array( 'arama' => $pa_q ) ), '' ) ) ); ?>
	<header class="pa-phead pa-phead--band">
		<h1 class="pa-phead__t"><?php echo esc_html( pa_t( 'search_title', array( 'arama' => $pa_q ) ) ); ?></h1>
		<?php if ( $pa_products || $pa_posts ) : ?>
			<p class="pa-phead__d"><?php echo esc_html( pa_t( 'search_count', array( 'sayi' => number_format_i18n( (int) $wp_query->found_posts ) ) ) ); ?></p>
		<?php endif; ?>
		<?php pa_search_form( 'pa-s-page', 'pa-search--lg' ); ?>
	</header>
	<div class="pa-list<?php echo '' !== $pa_side ? ' has-side' : ''; ?>">
		<?php echo $pa_side; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı çıktı. ?>
		<div class="pa-list__main">
			<?php if ( $pa_products || $pa_posts ) : ?>
				<?php pa_ad( 'list_top' ); ?>
				<?php pa_list_toolbar( (int) $wp_query->found_posts ); ?>
				<?php if ( $pa_products ) : ?>
					<section class="pa-ssec" aria-labelledby="pa-h-sr">
						<h2 class="pa-sh__t" id="pa-h-sr"><?php echo esc_html( pa_t( 'search_reviews' ) ); ?></h2>
						<div class="pa-grid" data-pa-list="<?php echo esc_attr( (string) pa_opt( 'archive.view', 'grid' ) ); ?>">
							<?php
							foreach ( $pa_products as $pa_i => $pa_id ) {
								pa_product_card( (int) $pa_id, 'card', $pa_i < 2 );
							}
							?>
						</div>
					</section>
				<?php endif; ?>
				<?php if ( $pa_posts ) : ?>
					<section class="pa-ssec" aria-labelledby="pa-h-sp">
						<h2 class="pa-sh__t" id="pa-h-sp"><?php echo esc_html( pa_t( 'search_posts' ) ); ?></h2>
						<div class="pa-pgrid">
							<?php
							foreach ( $pa_posts as $pa_p ) {
								pa_post_card( $pa_p );
							}
							?>
						</div>
					</section>
				<?php endif; ?>
				<?php pa_pagination(); ?>
				<?php pa_ad( 'list_bottom' ); ?>
			<?php else : ?>
				<p class="pa-empty"><?php echo esc_html( pa_t( 'search_empty' ) ); ?></p>
				<?php
				$pa_latest = get_posts( array( 'post_type' => 'product', 'posts_per_page' => 4, 'fields' => 'ids' ) );
				if ( $pa_latest ) {
					echo '<section class="pa-ssec" aria-labelledby="pa-h-latest">';
					pa_section_head( pa_t( 'latest_title' ), pa_shop_url(), 'pa-h-latest' );
					echo '<div class="pa-grid">';
					foreach ( $pa_latest as $pa_id ) {
						pa_product_card( (int) $pa_id );
					}
					echo '</div></section>';
				}
				?>
			<?php endif; ?>
		</div>
	</div>
</div>
<?php
get_footer();
