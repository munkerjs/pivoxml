<?php
/**
 * Ürünü olmayan kategori/marka: "bulunamadı" kutusu yerine ortalı boş durum + benzer kategoriler +
 * son görüntülenenler + sekmeli vitrin (çok satanlar / çok ziyaret edilenler / fırsat ürünleri).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$pm_term = get_queried_object();
$pm_cats = array();
if ( $pm_term instanceof WP_Term && 'product_cat' === $pm_term->taxonomy ) {
	$pm_par = $pm_term->parent ? get_term( $pm_term->parent, 'product_cat' ) : null;
	if ( $pm_par instanceof WP_Term && $pm_par->count > 0 ) {
		$pm_cats[] = array( 'name' => pm_txt( 'cat_empty_parent', array( 'kategori' => $pm_par->name ) ), 'url' => get_term_link( $pm_par ) );
	}
	// Kardeşler (üst seviyedeyse en kalabalık ana kategoriler). Woo'nun görünür sayısı 0 olanlar atlanır.
	$pm_sib = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => (int) $pm_term->parent, 'hide_empty' => true, 'exclude' => array( $pm_term->term_id, (int) get_option( 'default_product_cat' ) ), 'orderby' => 'count', 'order' => 'DESC', 'number' => 12 ) );
	foreach ( is_array( $pm_sib ) ? $pm_sib : array() as $pm_t ) {
		if ( $pm_t->count > 0 ) {
			$pm_cats[] = array( 'name' => $pm_t->name, 'url' => get_term_link( $pm_t ) );
		}
	}
}
$pm_tabs = array();
foreach ( array( 'best_selling' => 'cat_empty_best', 'most_viewed' => 'cat_empty_viewed', 'on_sale' => 'cat_empty_sale' ) as $pm_src => $pm_key ) {
	if ( '' !== pm_txt( $pm_key ) ) {
		$pm_tabs[] = array( 'label' => pm_txt( $pm_key ), 'source' => array( 'type' => $pm_src, 'limit' => 12 ) );
	}
}
?>
<div class="pm-snone pm-cnone">
	<section class="pm-snone__card" aria-labelledby="pm-cnone-t">
		<span class="pm-snone__ic" aria-hidden="true"><?php echo pm_icon( 'package' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
		<h2 class="pm-snone__t" id="pm-cnone-t"><?php echo esc_html( pm_txt( 'cat_empty_title', array( 'kategori' => woocommerce_page_title( false ) ) ) ); ?></h2>
		<?php if ( '' !== pm_txt( 'cat_empty_text' ) ) : ?><p class="pm-snone__d"><?php echo esc_html( pm_txt( 'cat_empty_text' ) ); ?></p><?php endif; ?>
		<?php if ( $pm_cats && '' !== pm_txt( 'cat_empty_cats' ) ) : ?>
			<p class="pm-snone__lbl"><?php echo esc_html( pm_txt( 'cat_empty_cats' ) ); ?></p>
			<nav class="pm-snone__cats" aria-label="<?php echo esc_attr( pm_txt( 'cat_empty_cats' ) ); ?>">
				<?php foreach ( $pm_cats as $pm_c ) : ?>
					<?php if ( ! is_wp_error( $pm_c['url'] ) ) : ?><a href="<?php echo esc_url( $pm_c['url'] ); ?>"><?php echo esc_html( $pm_c['name'] ); ?></a><?php endif; ?>
				<?php endforeach; ?>
			</nav>
		<?php endif; ?>
	</section>
	<section class="pm-pd__sec pm-pd__recent pm-snone__recent" data-pm-c="recent" data-pm-eager data-current="0" data-url="<?php echo esc_url( rest_url( 'pivomart/v1/products' ) ); ?>" hidden>
		<div class="pm-sec-head"><span class="pm-sec-head__t"><?php echo esc_html( pm_txt( 'search_none_recent' ) ); ?></span></div>
		<div class="pm-rail" data-pm-c="rail"><ul class="products pm-rail__track"></ul></div>
	</section>
	<?php
	if ( $pm_tabs ) {
		echo Render::component( array( 'c' => 'product-showcase', 'v' => 'tabs', 'p' => array( 'title' => '', 'more' => '', 'tabs' => $pm_tabs, 'columns' => 5 ) ) ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşen kendi kaçışını yapar.
	}
	?>
</div>
