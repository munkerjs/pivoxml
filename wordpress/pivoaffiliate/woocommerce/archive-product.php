<?php
/**
 * Ürün listeleri (Ürünler sayfası, kategori, etiket, Woo ürün araması) — 1.2.0: kategori başlığı/açıklaması (H1), sol
 * süzgeç kenar çubuğu (alt kategoriler, markalar, platform; inc/catalog.php), üstte sonuç sayısı + sıralama + ızgara/liste,
 * sayfalama. Ürünler sayfasının ilk sayfasında (süzgeçsiz) tüm kategoriler dizini (`archive.directory`).
 * Kartlar H2 (sayfanın tek H1'i başlık). Yapısal veri: BreadcrumbList + CollectionPage/ItemList. Fiyat/puan YOK.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

global $wp_query;
$pa_term  = is_product_taxonomy() ? get_queried_object() : null;
$pa_term  = $pa_term instanceof WP_Term ? $pa_term : null;
$pa_title = $pa_term ? $pa_term->name : ( is_search() ? pa_t( 'search_title', array( 'arama' => get_search_query( false ) ) ) : woocommerce_page_title( false ) );
$pa_bc    = array( array( pa_t( 'home' ), home_url( '/' ) ) );
if ( $pa_term ) {
	$pa_trail = pa_term_trail( $pa_term );
	array_pop( $pa_trail );
	$pa_bc = array_merge( $pa_bc, $pa_trail );
}
$pa_bc[]  = array( $pa_title, '' );
$pa_desc  = $pa_term ? term_description( $pa_term ) : '';
$pa_dir   = function_exists( 'is_shop' ) && is_shop() && ! is_search() && ! is_paged() && ! array_filter( pa_active_filters() ) && pa_opt( 'archive.directory', true );
ob_start();
pa_list_sidebar( $pa_term );
$pa_side  = (string) ob_get_clean();
?>
<div class="pa-wrap pa-sec">
	<?php pa_breadcrumbs( $pa_bc ); ?>
	<header class="pa-phead<?php echo pa_opt( 'archive.band', true ) ? ' pa-phead--band' : ''; ?>">
		<div class="pa-phead__txt">
			<h1 class="pa-phead__t"><?php echo esc_html( $pa_title ); ?></h1>
			<?php if ( $pa_desc ) : ?>
				<div class="pa-phead__d pa-prose"><?php echo wp_kses_post( $pa_desc ); ?></div>
			<?php endif; ?>
		</div>
		<?php if ( woocommerce_product_loop() && have_posts() ) : ?>
			<p class="pa-phead__count"><?php echo esc_html( pa_t( 'reviews_count', array( 'sayi' => number_format_i18n( (int) $wp_query->found_posts ) ) ) ); ?></p>
		<?php endif; ?>
	</header>
	<?php
	if ( ! $pa_dir && pa_opt( 'archive.circles', true ) ) {
		pa_cat_circles( $pa_term );
	}
	?>
	<?php if ( $pa_dir && pa_cat_tree() ) : ?>
		<section class="pa-sec" aria-labelledby="pa-h-dir" style="padding-top:0">
			<?php pa_box_head( pa_t( 'all_categories' ), '', 'pa-h-dir' ); ?>
			<?php pa_category_directory( 'h3' ); ?>
		</section>
	<?php endif; ?>
	<div class="pa-list<?php echo '' !== $pa_side ? ' has-side' : ''; ?>">
		<?php echo $pa_side; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı çıktı. ?>
		<div class="pa-list__main">
			<?php if ( woocommerce_product_loop() && have_posts() ) : ?>
				<?php pa_ad( 'list_top' ); ?>
				<?php pa_list_toolbar( (int) $wp_query->found_posts ); ?>
				<div class="pa-grid" data-pa-list="<?php echo esc_attr( (string) pa_opt( 'archive.view', 'grid' ) ); ?>">
					<?php
					$pa_i     = 0;
					$pa_items = array();
					while ( have_posts() ) {
						the_post();
						pa_product_card( get_the_ID(), 'card', $pa_i < 2, 'h2' );
						$pa_items[] = array( get_the_title(), (string) get_permalink() );
						++$pa_i;
						// Liste içi reklam: kartlardan ayrı, tam genişlik satır (kartın kendisine benzemez); en çok 2.
						if ( 0 === $pa_i % max( 4, (int) pa_opt( 'ads.infeed_every', 8 ) ) && $pa_i < (int) $wp_query->post_count && $pa_i <= 2 * max( 4, (int) pa_opt( 'ads.infeed_every', 8 ) ) ) {
							pa_ad( 'list_infeed', 'pa-ad--row' );
						}
					}
					?>
				</div>
				<?php
				pa_pagination();
				pa_ad( 'list_bottom' );
				pa_print_jsonld(
					pa_jsonld_collection(
						array(
							'name'        => $pa_title,
							'url'         => $pa_term ? (string) get_term_link( $pa_term ) : pa_shop_url(),
							'description' => $pa_desc ? pa_clip( (string) $pa_desc ) : '',
							'items'       => $pa_items,
						)
					)
				);
				?>
			<?php else : ?>
				<p class="pa-empty"><?php echo esc_html( pa_t( 'archive_empty' ) ); ?></p>
			<?php endif; ?>
		</div>
	</div>
</div>
<?php
get_footer();
