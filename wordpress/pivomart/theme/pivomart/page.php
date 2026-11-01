<?php
/**
 * Sayfa şablonu.
 * - Pivomart yuva düzeni olan sayfa (page:<ID>): başlık + düzen. Elementor'la yapılmış eski içerik gösterilmez.
 * - Elementor etkin ve sayfa Elementor'la yapılmışsa: Elementor içeriği aynen (tam genişlik).
 * - Diğerleri: ortalı başlık + okunaklı metin sütunu. Sepet/ödeme/hesap kendi düzenini kullanır.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
$pm_id        = get_queried_object_id();
$pm_elementor = class_exists( '\Elementor\Plugin' ) && \Elementor\Plugin::$instance->documents->get( $pm_id ) && \Elementor\Plugin::$instance->documents->get( $pm_id )->is_built_with_elementor();
$pm_built     = 'builder' === get_post_meta( $pm_id, '_elementor_edit_mode', true );
$pm_wc_page   = function_exists( 'is_cart' ) && ( is_cart() || is_checkout() || is_account_page() );
$pm_slot      = \Pivomart\Slots::render( 'page:' . $pm_id );
$pm_wish      = pm_wishlist_page() && pm_wishlist_page()->ID === $pm_id;
while ( have_posts() ) :
	the_post();
	// Elementor'la yapılmış sayfa olduğu gibi; ama sepet/ödeme/hesap ve PivoXML sözleşmeleri her zaman tema düzeninde.
	$pm_contract = function_exists( 'pm_pivoxml_contract_page' ) && pm_pivoxml_contract_page( $pm_id );
	if ( $pm_elementor && '' === $pm_slot && ! $pm_wish && ! $pm_wc_page && ! $pm_contract ) {
		the_content();
		continue;
	}
	// Favoriler, oturum açıkken Hesabım düzeninde (sol menü + içerik) gösterilir.
	if ( $pm_wish && is_user_logged_in() && function_exists( 'woocommerce_account_navigation' ) ) :
		?>
		<div class="pm-container pm-page pm-page--wc">
			<header class="pm-page__head"><h1 class="pm-page__title"><?php the_title(); ?></h1></header>
			<div class="pm-wc"><div class="woocommerce pm-acc">
				<?php woocommerce_account_navigation(); ?>
				<div class="woocommerce-MyAccount-content">
					<div class="pm-wishpage" data-pm-c="wishlist-page" data-pm-eager data-url="<?php echo esc_url( rest_url( 'pivomart/v1/products' ) ); ?>">
						<p class="pm-wishpage__empty" hidden><?php echo esc_html( pm_txt( 'wish_page_empty' ) ); ?></p>
						<ul class="products columns-4"></ul>
					</div>
				</div>
			</div></div>
		</div>
		<?php
		continue;
	endif;
	if ( $pm_wc_page ) :
		?>
		<div class="pm-container pm-page pm-page--wc">
			<?php if ( is_checkout() && ! is_order_received_page() ) : // Ödeme: solda "Sepete dön", başlık ortada. ?>
				<header class="pm-page__head pm-page__head--co">
					<a class="pm-btn pm-btn--sm pm-co-back" href="<?php echo esc_url( wc_get_cart_url() ); ?>"><?php echo pm_icon( 'arrow-left' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pm_txt( 'checkout_back' ) ); ?></a>
					<h1 class="pm-page__title"><?php the_title(); ?></h1>
				</header>
			<?php elseif ( ! ( is_account_page() && ! is_user_logged_in() ) ) : // Giriş/üye ol ekranı kendi başlığını taşır. ?>
				<header class="pm-page__head<?php echo is_cart() || is_order_received_page() ? ' pm-page__head--center' : ''; ?>"><h1 class="pm-page__title"><?php the_title(); ?></h1></header>
			<?php endif; ?>
			<div class="pm-wc"><?php the_content(); ?></div>
			<?php do_action( 'pm_after_wc_content' ); // Woo bölümünün dışında (ör. sepet önerileri: yapışkan özet kutusu üstüne binmesin). ?>
		</div>
		<?php
		continue;
	endif;
	?>
	<div class="pm-page">
		<?php if ( ! is_front_page() ) : ?>
			<header class="pm-hero">
				<div class="pm-container">
					<nav class="pm-hero__bc" aria-label="Sayfa yolu"><a href="<?php echo esc_url( home_url( '/' ) ); ?>">Anasayfa</a><span aria-hidden="true">/</span><span aria-current="page"><?php the_title(); ?></span></nav>
					<h1 class="pm-hero__t"><?php the_title(); ?></h1>
					<?php if ( has_excerpt() ) : ?>
						<p class="pm-hero__s"><?php echo esc_html( get_the_excerpt() ); ?></p>
					<?php endif; ?>
				</div>
			</header>
		<?php endif; ?>
		<?php if ( $pm_wish ) : ?>
			<div class="pm-container">
				<div class="pm-wishpage" data-pm-c="wishlist-page" data-pm-eager data-url="<?php echo esc_url( rest_url( 'pivomart/v1/products' ) ); ?>">
					<p class="pm-wishpage__empty" hidden><?php echo esc_html( pm_txt( 'wish_page_empty' ) ); ?></p>
					<ul class="products columns-5"></ul>
				</div>
			</div>
		<?php elseif ( $pm_contract || ( ! ( $pm_built && '' !== $pm_slot ) && '' !== trim( get_the_content() ) ) ) : ?>
			<div class="pm-container"><div class="pm-content"><?php the_content(); ?></div></div>
		<?php endif; ?>
		<?php echo $pm_slot; // phpcs:ignore WordPress.Security.EscapeOutput -- bileşenler kendi kaçışını yapar. ?>
	</div>
	<?php
endwhile;
get_footer();
