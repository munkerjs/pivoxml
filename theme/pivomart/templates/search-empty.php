<?php
/**
 * Ürün araması sonuç vermediğinde: ortalı boş durum + arama kutusu + popüler kategoriler + son görüntülenenler +
 * çok satanlar / yeni ürünler (ziyaretçi elini boş çevirmesin).
 *
 * @package Pivomart
 */

use Pivomart\Layout;
use Pivomart\Registry;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$pm_q    = get_search_query( false );
$pm_cats = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => 0, 'hide_empty' => true, 'orderby' => 'count', 'order' => 'DESC', 'number' => 9 ) );
$pm_cats = is_array( $pm_cats ) ? array_values( array_filter( $pm_cats, static fn( $t ) => ! in_array( $t->slug, array( 'uncategorized', 'kategorilenmemis' ), true ) ) ) : array();
?>
<div class="pm-page pm-snone">
	<div class="pm-container">
		<section class="pm-snone__card" aria-labelledby="pm-snone-t">
			<span class="pm-snone__ic" aria-hidden="true"><?php echo pm_icon( 'search' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
			<h1 class="pm-snone__t" id="pm-snone-t"><?php echo esc_html( pm_txt( 'search_none_title', array( 'arama' => $pm_q ) ) ); ?></h1>
			<?php if ( '' !== pm_txt( 'search_none_text' ) ) : ?><p class="pm-snone__d"><?php echo esc_html( pm_txt( 'search_none_text' ) ); ?></p><?php endif; ?>
			<form role="search" method="get" class="pm-search pm-snone__f" action="<?php echo esc_url( home_url( '/' ) ); ?>">
				<input type="search" name="s" value="<?php echo esc_attr( $pm_q ); ?>" placeholder="<?php echo esc_attr( pm_txt( 'nf_search_ph' ) ); ?>" aria-label="<?php echo esc_attr( pm_txt( 'nf_search_ph' ) ); ?>">
				<input type="hidden" name="post_type" value="product">
				<button class="pm-search__btn" type="submit" aria-label="<?php echo esc_attr( pm_txt( 'nf_search_btn' ) ); ?>"><?php echo pm_icon( 'search' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></button>
			</form>
			<?php if ( $pm_cats && '' !== pm_txt( 'search_none_cats' ) ) : ?>
				<p class="pm-snone__lbl"><?php echo esc_html( pm_txt( 'search_none_cats' ) ); ?></p>
				<nav class="pm-snone__cats" aria-label="<?php echo esc_attr( pm_txt( 'search_none_cats' ) ); ?>">
					<?php foreach ( $pm_cats as $pm_t ) : ?>
						<a href="<?php echo esc_url( get_term_link( $pm_t ) ); ?>"><?php echo esc_html( $pm_t->name ); ?></a>
					<?php endforeach; ?>
				</nav>
			<?php endif; ?>
		</section>
		<section class="pm-pd__sec pm-pd__recent pm-snone__recent" data-pm-c="recent" data-pm-eager data-current="0" data-url="<?php echo esc_url( rest_url( 'pivomart/v1/products' ) ); ?>" hidden>
			<div class="pm-sec-head"><span class="pm-sec-head__t"><?php echo esc_html( pm_txt( 'search_none_recent' ) ); ?></span></div>
			<div class="pm-rail" data-pm-c="rail"><ul class="products pm-rail__track"></ul></div>
		</section>
	</div>
	<?php
	$pm_items = array();
	foreach ( array( 'best_selling' => 'search_none_best', 'latest' => 'search_none_new' ) as $pm_src => $pm_key ) {
		if ( '' !== pm_txt( $pm_key ) ) {
			$pm_items[] = array( 'items' => array( array( 'c' => 'product-showcase', 'v' => 'carousel', 'p' => array( 'title' => pm_txt( $pm_key ), 'source' => array( 'type' => $pm_src, 'limit' => 12 ), 'columns' => 6 ) ) ) );
		}
	}
	if ( $pm_items ) {
		echo Render::layout( Layout::validate( array( 'sections' => $pm_items ), array( Registry::class, 'has_variant' ) ) ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşenler kendi kaçışını yapar.
	}
	?>
</div>
