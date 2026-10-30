<?php
/**
 * Kart işaretlemesi. Değişkenler: $product (WC_Product), $d (pm_card_data), $mod (varyant).
 * Kanca sırası WooCommerce content-product.php ile aynıdır.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_card_product = $product; // Yerel değişken (Render::variant) — "global" bildirimi onu ezmeden önce sakla.
global $product;
$product = $pm_card_product; // phpcs:ignore WordPress.WP.GlobalVariablesOverride -- döngü kancaları global $product bekler.
$pm_sizes = 'list' === $mod ? '160px' : '(min-width:1280px) 300px, (min-width:768px) 30vw, 46vw';
?>
<li <?php wc_product_class( 'pm-card pm-card--' . $mod . ( $d['in_stock'] ? '' : ' is-oos' ), $product ); ?> data-pm-c="product-card">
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
			<button type="button" class="pm-card__act" data-pm-wish="<?php echo esc_attr( $d['id'] ); ?>" aria-label="Favorilere ekle" aria-pressed="false"><?php echo pm_icon( 'heart' ); // phpcs:ignore ?></button>
			<?php echo function_exists( 'pm_compare_button' ) ? pm_compare_button( (int) $d['id'], 'pm-card__act', false ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
			<?php if ( \Pivomart\Settings::get( 'card.quick_view', false ) ) : ?>
				<button type="button" class="pm-card__act" data-pm-qv="<?php echo esc_attr( $d['id'] ); ?>" aria-label="Hızlı bak"><?php echo pm_icon( 'eye' ); // phpcs:ignore ?></button>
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
		<?php $pm_tt = is_product() || ( function_exists( 'wp_is_serving_rest_request' ) && wp_is_serving_rest_request() ) ? 'span' : 'h3'; // Ürün sayfasında başlık yalnız ürün adı (h1). ?>
		<<?php echo $pm_tt; // phpcs:ignore WordPress.Security.EscapeOutput -- sabit. ?> class="pm-card__t"><a href="<?php echo esc_url( $d['url'] ); ?>"><?php echo esc_html( $d['title'] ); ?></a></<?php echo $pm_tt; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
		<?php do_action( 'woocommerce_shop_loop_item_title' ); ?>
		<div class="pm-card__meta">
			<?php do_action( 'woocommerce_after_shop_loop_item_title' ); ?>
		</div>
		<div class="pm-card__buy">
			<?php
			// Adet seçici: yalnız sayfa yenilenmeden eklenebilen basit ürünlerde; en az adet ve artış adımı ürün kuralından (PivoXML paketi).
			$pm_qty = pm_card_qty_args( $product );
			if ( $pm_qty ) :
				?>
				<div class="quantity pm-qty pm-card__qty">
					<label class="pm-sr" for="pm-q-<?php echo (int) $d['id']; ?>">Adet</label>
					<button type="button" class="pm-qbtn" data-dir="-1" aria-label="Azalt"><?php echo pm_icon( 'minus' ); // phpcs:ignore ?></button>
					<input type="number" id="pm-q-<?php echo (int) $d['id']; ?>" class="qty" inputmode="numeric" min="<?php echo (int) $pm_qty['min']; ?>" step="<?php echo (int) $pm_qty['step']; ?>"<?php echo $pm_qty['max'] > 0 ? ' max="' . (int) $pm_qty['max'] . '"' : ''; ?> value="<?php echo (int) $pm_qty['min']; ?>" />
					<button type="button" class="pm-qbtn" data-dir="1" aria-label="Artır"><?php echo pm_icon( 'plus' ); // phpcs:ignore ?></button>
				</div>
			<?php endif; ?>
			<?php woocommerce_template_loop_add_to_cart( array( 'class' => implode( ' ', array_filter( array( 'button', 'pm-btn', 'pm-btn--sm', 'pm-card__cart', 'product_type_' . $product->get_type(), $product->is_purchasable() && $product->is_in_stock() ? 'add_to_cart_button' : '', $product->supports( 'ajax_add_to_cart' ) && $product->is_purchasable() && $product->is_in_stock() ? 'ajax_add_to_cart' : '' ) ) ) ) ); ?>
		</div>
	</div>
	<?php do_action( 'woocommerce_after_shop_loop_item' ); ?>
</li>
