<?php
/**
 * Arşiv düzeni. data-pm-region bölgeleri AJAX gezinmede değiştirilir.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_title = woocommerce_page_title( false );
$pm_desc  = '';
if ( is_product_taxonomy() ) {
	$pm_desc = wc_format_content( wp_kses_post( term_description() ) );
} elseif ( is_shop() && ! is_search() ) {
	$pm_shop = get_post( wc_get_page_id( 'shop' ) );
	$pm_desc = $pm_shop ? wc_format_content( wp_kses_post( $pm_shop->post_content ) ) : '';
}
?>
<?php
// Yan yana ürün sayısı cihaza göre (Pivomart → Ürün kartı ve liste).
$pm_cols = sprintf(
	'--cols-lg:%d;--cols-md:%d;--cols-sm:%d',
	max( 2, min( 6, (int) \Pivomart\Settings::get( 'archive.columns', 4 ) ) ),
	max( 2, min( 4, (int) \Pivomart\Settings::get( 'archive.columns_tablet', 3 ) ) ),
	max( 1, min( 3, (int) \Pivomart\Settings::get( 'archive.columns_mobile', 2 ) ) )
);
?>
<div class="pm-archive pm-archive--<?php echo esc_attr( $variant ); ?>" style="<?php echo esc_attr( $pm_cols ); ?>" data-pm-c="archive-body" data-pm-eager>
	<div class="pm-container">
		<div class="pm-region pm-archive__head" data-pm-region="head">
			<?php do_action( 'woocommerce_before_main_content' ); ?>
			<div class="pm-archive__titlebar">
				<h1 class="pm-archive__title"><?php echo esc_html( $pm_title ); ?></h1>
				<?php if ( 'before' === $desc_pos && $pm_desc ) : ?>
					<div class="pm-archive__desc pm-content"><?php echo $pm_desc; // phpcs:ignore WordPress.Security.EscapeOutput -- wp_kses_post. ?></div>
				<?php endif; ?>
			</div>
			<?php do_action( 'woocommerce_archive_description' ); ?>
			<?php if ( $filters['children'] && $filters['cat'] ) : ?>
				<ul class="pm-chips pm-archive__subcats">
					<?php foreach ( $filters['children'] as $c ) : ?>
						<li><a class="pm-chip" href="<?php echo esc_url( $c['url'] ); ?>"><?php echo esc_html( $c['name'] ); ?> <small><?php echo (int) $c['count']; ?></small></a></li>
					<?php endforeach; ?>
				</ul>
			<?php endif; ?>
		</div>

		<?php $pm_side = woocommerce_product_loop() || $active; // Ürün yoksa (filtresiz) yan sütun ve araç çubuğu çizilmez. ?>
		<div class="pm-archive__wrap<?php echo $pm_side ? '' : ' pm-archive__wrap--full'; ?>">
			<?php if ( $pm_side ) : ?>
				<aside class="pm-archive__side" id="pm-drawer-filters" aria-label="Filtreler">
					<div class="pm-archive__side-head">
						<span class="pm-drawer__title"><?php echo esc_html( pm_txt( 'cat_filter_title' ) ); ?></span>
						<button type="button" class="pm-icon-btn" data-pm-close aria-label="<?php echo esc_attr( pm_txt( 'priv_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
					</div>
					<div class="pm-region pm-archive__side-body" data-pm-region="filters">
						<?php include __DIR__ . '/filters.php'; ?>
					</div>
				</aside>
			<?php endif; ?>

			<div class="pm-archive__main">
				<div class="pm-region" data-pm-region="toolbar">
					<?php
					if ( $pm_side ) {
						include __DIR__ . '/toolbar.php';
					}
					?>
				</div>
				<div class="pm-region" data-pm-region="products">
					<?php
					if ( woocommerce_product_loop() ) {
						do_action( 'woocommerce_before_shop_loop' );
						woocommerce_product_loop_start();
						if ( wc_get_loop_prop( 'total' ) ) {
							while ( have_posts() ) {
								the_post();
								do_action( 'woocommerce_shop_loop' );
								wc_get_template_part( 'content', 'product' );
							}
						}
						woocommerce_product_loop_end();
						do_action( 'woocommerce_after_shop_loop' );
					} elseif ( ! $active ) {
						include __DIR__ . '/empty.php';
					} else {
						do_action( 'woocommerce_no_products_found' );
						if ( $active ) {
							echo '<p class="pm-archive__reset"><a class="pm-btn" href="' . esc_url( pm_filter_url( array(), array( 'pm_brand', 'pm_stock', 'pm_quick', 'min_price', 'max_price' ) ) ) . '">' . esc_html( pm_txt( 'cat_reset' ) ) . '</a></p>';
						}
					}
					?>
				</div>
				<div class="pm-region pm-archive__pager" data-pm-region="pagination">
					<?php include __DIR__ . '/pagination.php'; ?>
				</div>
			</div>
		</div>

		<?php if ( 'after' === $desc_pos && $pm_desc ) : ?>
			<div class="pm-region pm-archive__desc pm-archive__desc--after pm-content" data-pm-region="desc"><?php echo $pm_desc; // phpcs:ignore WordPress.Security.EscapeOutput -- wp_kses_post. ?></div>
		<?php else : ?>
			<div class="pm-region" data-pm-region="desc"></div>
		<?php endif; ?>
		<?php do_action( 'woocommerce_after_main_content' ); ?>
		<?php do_action( 'woocommerce_sidebar' ); ?>
	</div>
</div>
