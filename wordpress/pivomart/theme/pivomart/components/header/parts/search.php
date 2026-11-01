<?php
/**
 * Arama formu — standart role=search + input[name=s] (Pivosearch widget'ı bağlanabilir; JS'siz de çalışır).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_sel = isset( $_GET['product_cat'] ) ? sanitize_title( wp_unslash( $_GET['product_cat'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
?>
<form role="search" method="get" class="pm-search" action="<?php echo esc_url( home_url( '/' ) ); ?>">
	<?php if ( ! empty( $p['search_cats'] ) && $search_cats ) : ?>
		<label class="pm-search__cat">
			<span class="pm-sr"><?php echo esc_html( pm_txt( 'hdr_search_cat' ) ); ?></span>
			<select name="product_cat">
				<option value=""><?php echo esc_html( pm_txt( 'hdr_search_all' ) ); ?></option>
				<?php foreach ( $search_cats as $c ) : ?>
					<option value="<?php echo esc_attr( $c['slug'] ); ?>"<?php selected( $pm_sel, $c['slug'] ); ?>><?php echo esc_html( $c['name'] ); ?></option>
				<?php endforeach; ?>
			</select>
		</label>
	<?php endif; ?>
	<label class="pm-search__field">
		<span class="pm-sr"><?php echo esc_html( pm_txt( 'hdr_search_sr' ) ); ?></span>
		<input type="search" name="s" value="<?php echo esc_attr( get_search_query() ); ?>" placeholder="<?php echo esc_attr( $p['search_ph'] ); ?>" autocomplete="off">
	</label>
	<input type="hidden" name="post_type" value="product">
	<button class="pm-search__btn" type="submit" aria-label="<?php echo esc_attr( pm_txt( 'hdr_search_btn' ) ); ?>"><?php echo pm_icon( 'search' ); // phpcs:ignore ?></button>
</form>
