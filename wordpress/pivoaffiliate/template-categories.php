<?php
/**
 * Template Name: Tüm kategoriler
 *
 * Tüm kategoriler sayfası (1.2.0): sayfa başlığı (H1) + isteğe bağlı sayfa içeriği + üst kategori kartları (görsel, ad,
 * inceleme sayısı; H2) ve alt kategori bağlantıları. Header'daki "Tüm Kategoriler" bağlantısı bu şablonlu ilk sayfaya
 * gider (yoksa Ürünler sayfası; orada da dizin vardır). Yapısal veri: BreadcrumbList + CollectionPage/ItemList.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

while ( have_posts() ) :
	the_post();
	$pa_items = array_map( static fn( $c ) => array( $c['name'], $c['url'] ), pa_cat_tree() );
	?>
	<div class="pa-wrap pa-sec">
		<?php pa_breadcrumbs( array( array( pa_t( 'home' ), home_url( '/' ) ), array( get_the_title(), '' ) ) ); ?>
		<header class="pa-phead pa-phead--band">
			<h1 class="pa-phead__t"><?php the_title(); ?></h1>
			<?php if ( '' !== trim( (string) get_the_content() ) ) : ?>
				<div class="pa-phead__d pa-prose"><?php the_content(); ?></div>
			<?php endif; ?>
		</header>
		<?php pa_category_directory( 'h2', 12 ); ?>
		<?php
		pa_print_jsonld(
			pa_jsonld_collection(
				array(
					'name'  => get_the_title(),
					'url'   => (string) get_permalink(),
					'items' => $pa_items,
				)
			)
		);
		?>
	</div>
	<?php
endwhile;

get_footer();
