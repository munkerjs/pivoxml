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
$pm_slot      = \Pivomart\Slots::render( 'page:' . get_queried_object_id() );
while ( have_posts() ) :
	the_post();
	// Elementor sayfası: yuva düzeni yoksa Elementor içeriği aynen. Yuva varsa (taşınmış sayfa) ya da favoriler sayfasıysa tema esas alınır.
	if ( $pm_elementor && '' === $pm_slot && 'wishlist' !== get_post_field( 'post_name' ) ) {
		the_content();
		continue;
	}
	?>
	<div class="pm-container pm-page<?php echo $pm_wc_page ? ' pm-page--wc' : ''; ?>">
		<?php if ( ! is_front_page() ) : ?>
			<header class="pm-page__head"><h1 class="pm-page__title"><?php the_title(); ?></h1></header>
		<?php endif; ?>
		<?php if ( 'wishlist' === get_post_field( 'post_name' ) ) : ?>
			<div class="pm-wishpage" data-pm-c="wishlist-page" data-pm-eager data-url="<?php echo esc_url( rest_url( 'pivomart/v1/products' ) ); ?>">
				<p class="pm-wishpage__empty" hidden>Favori listeniz boş. Beğendiğiniz ürünlerdeki kalp simgesine dokunarak buraya ekleyebilirsiniz.</p>
				<ul class="products columns-5"></ul>
			</div>
		<?php elseif ( '' !== trim( get_the_content() ) ) : ?>
			<div class="pm-content"><?php the_content(); ?></div>
		<?php endif; ?>
	</div>
	<?php echo $pm_slot; // phpcs:ignore WordPress.Security.EscapeOutput -- bileşenler kendi kaçışını yapar. ?>
	<?php
endwhile;
get_footer();
