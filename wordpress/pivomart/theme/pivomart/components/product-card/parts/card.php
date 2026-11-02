<?php
/**
 * Kart işaretlemesi. Değişkenler: $product (WC_Product), $d (pm_card_data), $mod (varyant).
 * Kanca sırası WooCommerce content-product.php ile aynıdır. Görünecek öğeler: Pivomart → Ürün kartı ve liste.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_card_product = $product; // Yerel değişken (Render::variant) — "global" bildirimi onu ezmeden önce sakla.
global $product;
$product = $pm_card_product; // phpcs:ignore WordPress.WP.GlobalVariablesOverride -- döngü kancaları global $product bekler.
$pm_sizes = 'list' === $mod ? '160px' : '(min-width:1280px) 300px, (min-width:768px) 30vw, 46vw';
$pm_cb    = (string) pm_card_opt( 'cart_btn', 'always' ); // always | hover | off
$pm_icons = 'icons' === $mod; // Simgeli tasarım: sepete ekle görsel üstündeki simgelerde.
// Varsayılandan farklı ayarlar sınıf/değişken olarak (varsayılanda işaretleme bugünküyle aynı kalır).
$pm_cls   = 'pm-card pm-card--' . $mod . ( $d['in_stock'] ? '' : ' is-oos' ) . ( 'hover' === $pm_cb ? ' pm-card--cbh' : '' ) . ( pm_card_opt( 'badge_sale', true ) ? '' : ' pm-card--nodisc' );
$pm_vars  = array_filter(
	array(
		'--pm-ctl' => 2 !== (int) pm_card_opt( 'title_lines', 2 ) ? max( 1, min( 3, (int) pm_card_opt( 'title_lines', 2 ) ) ) : null,
		'--pm-cxl' => $d['excerpt'] && 2 !== (int) pm_card_opt( 'excerpt_lines', 2 ) ? max( 1, min( 3, (int) pm_card_opt( 'excerpt_lines', 2 ) ) ) : null,
		'--pm-cr'  => array( '4-5' => '4 / 5', '4-3' => '4 / 3' )[ (string) pm_card_opt( 'ratio', '1' ) ] ?? null,
		'--pm-crn' => array( '4-5' => '0.8', '4-3' => '1.3333' )[ (string) pm_card_opt( 'ratio', '1' ) ] ?? null,
	)
);
$pm_style = '';
foreach ( $pm_vars as $k => $v ) {
	$pm_style .= $k . ':' . $v . ';';
}
?>
<li <?php wc_product_class( $pm_cls, $product ); ?> data-pm-c="product-card"<?php echo '' !== $pm_style ? ' style="' . esc_attr( $pm_style ) . '"' : ''; ?>>
	<?php do_action( 'woocommerce_before_shop_loop_item' ); ?>
	<div class="pm-card__media">
		<a class="pm-card__img" href="<?php echo esc_url( $d['url'] ); ?>" tabindex="-1" aria-hidden="true">
			<?php
			if ( $d['image'] ) {
				// Kategori/arama/liste sayfasında ilk satır görüş alanında: hemen yüklenir (ilk kart en önemli görsel).
				$pm_n    = pm_archive_card_index();
				$pm_iatt = array( 'class' => 'pm-card__i1', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => $pm_sizes, 'alt' => $d['title'] );
				echo wp_get_attachment_image( $d['image'], PM_IMG, false, $pm_n >= 1 && $pm_n <= 4 ? pm_img_priority( $pm_iatt, 1 === $pm_n ) : $pm_iatt );
			} else {
				echo wc_placeholder_img( 'woocommerce_thumbnail', array( 'class' => 'pm-card__i1' ) ); // phpcs:ignore WordPress.Security.EscapeOutput
			}
			if ( $d['image2'] ) {
				echo wp_get_attachment_image( $d['image2'], PM_IMG, false, array( 'class' => 'pm-card__i2', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => $pm_sizes, 'alt' => '' ) );
			}
			?>
		</a>
		<?php if ( $d['badges'] ) : ?>
			<div class="pm-card__badges">
				<?php foreach ( $d['badges'] as $b ) : ?>
					<span class="pm-badge pm-badge--<?php echo esc_attr( $b['type'] ); ?>"><?php echo esc_html( $b['label'] ); ?></span>
				<?php endforeach; ?>
			</div>
		<?php endif; ?>
		<div class="pm-card__acts">
			<?php if ( $pm_icons && 'off' !== $pm_cb ) : ?>
				<?php echo pm_card_buy_html( $product, (int) $d['id'], true ); // phpcs:ignore WordPress.Security.EscapeOutput -- Woo döngü düğmesi + sabit SVG. ?>
			<?php endif; ?>
			<?php if ( pm_card_opt( 'show_wish', true ) ) : ?>
				<button type="button" class="pm-card__act" data-pm-wish="<?php echo esc_attr( $d['id'] ); ?>" aria-label="<?php echo esc_attr( pm_txt( 'pd_wish' ) ); ?>" aria-pressed="false"><?php echo pm_icon( 'heart' ); // phpcs:ignore ?></button>
			<?php endif; ?>
			<?php echo function_exists( 'pm_compare_button' ) && pm_card_opt( 'show_compare', true ) ? pm_compare_button( (int) $d['id'], 'pm-card__act', false ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
			<?php if ( pm_card_opt( 'quick_view', false ) ) : ?>
				<button type="button" class="pm-card__act" data-pm-qv="<?php echo esc_attr( $d['id'] ); ?>" aria-label="<?php echo esc_attr( pm_txt( 'a11y_quickview' ) ); ?>"><?php echo pm_icon( 'eye' ); // phpcs:ignore ?></button>
			<?php endif; ?>
		</div>
		<?php do_action( 'woocommerce_before_shop_loop_item_title' ); ?>
	</div>
	<div class="pm-card__body">
		<?php if ( $d['brand'] ) : ?>
			<?php if ( $d['brand']['url'] ) : ?>
				<a class="pm-card__brand" href="<?php echo esc_url( $d['brand']['url'] ); ?>"><?php echo esc_html( $d['brand']['name'] ); ?></a>
			<?php else : ?>
				<span class="pm-card__brand"><?php echo esc_html( $d['brand']['name'] ); ?></span>
			<?php endif; ?>
		<?php endif; ?>
		<?php if ( $d['cat'] ) : ?>
			<?php if ( $d['cat']['url'] ) : ?>
				<a class="pm-card__cat" href="<?php echo esc_url( $d['cat']['url'] ); ?>"><?php echo esc_html( $d['cat']['name'] ); ?></a>
			<?php else : ?>
				<span class="pm-card__cat"><?php echo esc_html( $d['cat']['name'] ); ?></span>
			<?php endif; ?>
		<?php endif; ?>
		<?php $pm_tt = is_product() || ( function_exists( 'wp_is_serving_rest_request' ) && wp_is_serving_rest_request() ) ? 'span' : 'h3'; // Ürün sayfasında başlık yalnız ürün adı (h1). ?>
		<<?php echo $pm_tt; // phpcs:ignore WordPress.Security.EscapeOutput -- sabit. ?> class="pm-card__t"><a href="<?php echo esc_url( $d['url'] ); ?>"><?php echo esc_html( $d['title'] ); ?></a></<?php echo $pm_tt; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
		<?php if ( $d['sku'] || $d['barcode'] ) : ?>
			<span class="pm-card__codes">
				<?php echo $d['sku'] ? '<span>' . esc_html( pm_txt( 'card_sku', array( 'kod' => $d['sku'] ) ) ) . '</span>' : ''; // phpcs:ignore WordPress.Security.EscapeOutput ?>
				<?php echo $d['barcode'] ? '<span>' . esc_html( pm_txt( 'card_barcode', array( 'barkod' => $d['barcode'] ) ) ) . '</span>' : ''; // phpcs:ignore WordPress.Security.EscapeOutput ?>
			</span>
		<?php endif; ?>
		<?php if ( $d['excerpt'] ) : ?>
			<p class="pm-card__ex"><?php echo esc_html( $d['excerpt'] ); ?></p>
		<?php endif; ?>
		<?php do_action( 'woocommerce_shop_loop_item_title' ); ?>
		<div class="pm-card__meta">
			<?php
			$GLOBALS['pm_in_card'] = true; // Fiyat süzgeci (KDV etiketi) yalnız kart fiyatına eklesin.
			do_action( 'woocommerce_after_shop_loop_item_title' );
			$GLOBALS['pm_in_card'] = false;
			?>
		</div>
		<?php if ( $d['stock'] || $d['ship'] ) : ?>
			<div class="pm-card__info">
				<?php if ( $d['stock'] ) : ?>
					<span class="pm-card__stock is-<?php echo esc_attr( $d['stock']['state'] ); ?>"><?php echo esc_html( $d['stock']['text'] ); ?></span>
				<?php endif; ?>
				<?php if ( $d['ship'] ) : ?>
					<span class="pm-card__ship"><?php echo pm_icon( 'truck' ); // phpcs:ignore ?><?php echo esc_html( $d['ship'] ); ?></span>
				<?php endif; ?>
			</div>
		<?php endif; ?>
		<?php if ( ! $pm_icons && 'off' !== $pm_cb ) : ?>
			<div class="pm-card__buy">
				<?php echo pm_card_buy_html( $product, (int) $d['id'], false, 'slide' === $mod ); // phpcs:ignore WordPress.Security.EscapeOutput -- Woo döngü düğmesi + kaçışlı alanlar. ?>
			</div>
		<?php endif; ?>
	</div>
	<?php do_action( 'woocommerce_after_shop_loop_item' ); ?>
</li>
