<?php
/**
 * Ürün bilgileri: masaüstünde sekmeler, mobilde akordeon. woocommerce_product_tabs filtresindeki tüm sekmeler
 * (eklentilerinkiler dahil) basılır.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_first = array_key_first( $tabs );
?>
<section class="pm-pd__sec pm-tabs" data-pm-c="tabs">
	<div class="pm-tabs__nav" role="tablist">
		<?php foreach ( $tabs as $key => $tab ) : ?>
			<button type="button" role="tab" id="pm-tabbtn-<?php echo esc_attr( $key ); ?>" aria-controls="pm-tab-<?php echo esc_attr( $key ); ?>" aria-selected="<?php echo $key === $pm_first ? 'true' : 'false'; ?>" data-tab="<?php echo esc_attr( $key ); ?>"><?php echo wp_kses_post( apply_filters( 'woocommerce_product_' . $key . '_tab_title', $tab['title'], $key ) ); ?></button>
		<?php endforeach; ?>
	</div>
	<?php foreach ( $tabs as $key => $tab ) : ?>
		<details class="pm-tabs__panel" id="pm-tab-<?php echo esc_attr( $key ); ?>" role="tabpanel" aria-labelledby="pm-tabbtn-<?php echo esc_attr( $key ); ?>"<?php echo $key === $pm_first ? ' open' : ''; ?>>
			<summary><?php echo wp_kses_post( apply_filters( 'woocommerce_product_' . $key . '_tab_title', $tab['title'], $key ) ); ?></summary>
			<div class="pm-tabs__body pm-content">
				<?php
				if ( isset( $tab['callback'] ) ) {
					call_user_func( $tab['callback'], $key, $tab );
				}
				?>
			</div>
			<?php
			// Video galerisi açıklamanın altında, "Devamını oku" katlamasının dışında.
			if ( 'description' === $key && function_exists( 'pm_part_video_gallery' ) ) {
				pm_part_video_gallery();
			}
			?>
		</details>
	<?php endforeach; ?>
</section>
