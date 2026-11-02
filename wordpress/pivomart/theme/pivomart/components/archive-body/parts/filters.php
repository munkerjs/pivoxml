<?php
/**
 * Filtre paneli: alt kategoriler, marka (aranabilir), fiyat, stok, öznitelikler.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_brands_on = pm_param_list( 'pm_brand' );
$pm_mn        = pm_get_param( 'min_price' );
$pm_mx        = pm_get_param( 'max_price' );
?>
<?php if ( $filters['children'] ) : ?>
	<details class="pm-fbox" open>
		<summary><?php echo esc_html( pm_txt( 'cat_f_cats' ) ); ?></summary>
		<?php $pm_cap = count( $filters['children'] ) > 10; ?>
		<ul class="pm-flist<?php echo $pm_cap ? ' is-capped' : ''; ?>">
			<?php foreach ( $filters['children'] as $c ) : ?>
				<li><a href="<?php echo esc_url( $c['url'] ); ?>"><span><?php echo esc_html( $c['name'] ); ?></span><small><?php echo (int) $c['count']; ?></small></a></li>
			<?php endforeach; ?>
		</ul>
		<?php if ( $pm_cap ) : ?>
			<button type="button" class="pm-flist__more" data-pm-uncap><?php echo esc_html( pm_txt( 'cat_f_show_all', array( 'adet' => count( $filters['children'] ) ) ) ); ?></button>
		<?php endif; ?>
	</details>
<?php endif; ?>

<?php $pm_cats_on = pm_param_list( 'pm_cat' ); ?>
<?php if ( count( $filters['cats'] ?? array() ) > 1 || $pm_cats_on ) : ?>
	<details class="pm-fbox" open>
		<summary><?php echo esc_html( pm_txt( 'cat_f_cats' ) ); ?></summary>
		<?php if ( count( $filters['cats'] ) > 8 ) : ?>
			<input type="search" class="pm-fbox__find" placeholder="<?php echo esc_attr( pm_txt( 'cat_f_cat_find' ) ); ?>" aria-label="Kategori ara" data-pm-find>
		<?php endif; ?>
		<?php $pm_cap = count( $filters['cats'] ) > 10; ?>
		<ul class="pm-flist pm-flist--check<?php echo $pm_cap ? ' is-capped' : ''; ?>" data-pm-findable>
			<?php foreach ( $filters['cats'] as $c ) : ?>
				<?php $pm_on = in_array( $c['slug'], $pm_cats_on, true ); ?>
				<li><a rel="nofollow" href="<?php echo esc_url( pm_toggle_list_url( 'pm_cat', $c['slug'] ) ); ?>" aria-checked="<?php echo $pm_on ? 'true' : 'false'; ?>" role="checkbox"><i class="pm-check" aria-hidden="true"></i><span><?php echo esc_html( $c['name'] ); ?></span><small><?php echo (int) $c['count']; ?></small></a></li>
			<?php endforeach; ?>
		</ul>
		<?php if ( $pm_cap ) : ?>
			<button type="button" class="pm-flist__more" data-pm-uncap><?php echo esc_html( pm_txt( 'cat_f_show_all', array( 'adet' => count( $filters['cats'] ) ) ) ); ?></button>
		<?php endif; ?>
	</details>
<?php endif; ?>

<?php if ( count( $filters['brands'] ) > 1 || $pm_brands_on ) : ?>
	<details class="pm-fbox" open>
		<summary><?php echo esc_html( pm_txt( 'cat_f_brand' ) ); ?></summary>
		<?php if ( count( $filters['brands'] ) > 8 ) : ?>
			<input type="search" class="pm-fbox__find" placeholder="<?php echo esc_attr( pm_txt( 'cat_f_brand_find' ) ); ?>" aria-label="Marka ara" data-pm-find>
		<?php endif; ?>
		<?php $pm_cap = count( $filters['brands'] ) > 10; ?>
		<ul class="pm-flist pm-flist--check<?php echo $pm_cap ? ' is-capped' : ''; ?>" data-pm-findable>
			<?php foreach ( $filters['brands'] as $b ) : ?>
				<?php $pm_on = in_array( $b['slug'], $pm_brands_on, true ); ?>
				<li><a rel="nofollow" href="<?php echo esc_url( pm_toggle_list_url( 'pm_brand', $b['slug'] ) ); ?>" aria-checked="<?php echo $pm_on ? 'true' : 'false'; ?>" role="checkbox"><i class="pm-check" aria-hidden="true"></i><span><?php echo esc_html( $b['name'] ); ?></span><small><?php echo (int) $b['count']; ?></small></a></li>
			<?php endforeach; ?>
		</ul>
		<?php if ( $pm_cap ) : ?>
			<button type="button" class="pm-flist__more" data-pm-uncap><?php echo esc_html( pm_txt( 'cat_f_show_all', array( 'adet' => count( $filters['brands'] ) ) ) ); ?></button>
		<?php endif; ?>
	</details>
<?php endif; ?>

<?php if ( $filters['price']['max'] > 0 ) : ?>
	<details class="pm-fbox" open>
		<summary><?php echo esc_html( pm_txt( 'cat_f_price' ) ); ?></summary>
		<form class="pm-price" method="get" action="<?php echo esc_url( pm_filter_url( array(), array( 'min_price', 'max_price' ) ) ); ?>" data-pm-nav-form>
			<?php
			foreach ( $_GET as $pm_k => $pm_v ) { // phpcs:ignore WordPress.Security.NonceVerification
				if ( is_string( $pm_v ) && ! in_array( $pm_k, array( 'min_price', 'max_price', 'pm_partial', 'paged' ), true ) ) {
					echo '<input type="hidden" name="' . esc_attr( sanitize_key( $pm_k ) ) . '" value="' . esc_attr( sanitize_text_field( wp_unslash( $pm_v ) ) ) . '">';
				}
			}
			?>
			<label><span class="pm-sr">En az</span><input type="number" name="min_price" inputmode="numeric" min="0" step="1" value="<?php echo esc_attr( $pm_mn ); ?>" placeholder="<?php echo esc_attr( (string) $filters['price']['min'] ); ?> ₺"></label>
			<span aria-hidden="true">–</span>
			<label><span class="pm-sr"><?php echo esc_html( pm_txt( 'a11y_price_max' ) ); ?></span><input type="number" name="max_price" inputmode="numeric" min="0" step="1" value="<?php echo esc_attr( $pm_mx ); ?>" placeholder="<?php echo esc_attr( (string) $filters['price']['max'] ); ?> ₺"></label>
			<button class="pm-btn pm-btn--sm pm-btn--dark" type="submit" aria-label="<?php echo esc_attr( pm_txt( 'a11y_price_apply' ) ); ?>"><?php echo pm_icon( 'arrow-right' ); // phpcs:ignore ?></button>
		</form>
	</details>
<?php endif; ?>

<details class="pm-fbox" open>
	<summary><?php echo esc_html( pm_txt( 'cat_f_stock' ) ); ?></summary>
	<ul class="pm-flist pm-flist--check">
		<?php $pm_on = '1' === pm_get_param( 'pm_stock' ); ?>
		<li><a rel="nofollow" href="<?php echo esc_url( $pm_on ? pm_filter_url( array(), array( 'pm_stock' ) ) : pm_filter_url( array( 'pm_stock' => '1' ) ) ); ?>" role="checkbox" aria-checked="<?php echo $pm_on ? 'true' : 'false'; ?>"><i class="pm-check" aria-hidden="true"></i><span><?php echo esc_html( pm_txt( 'cat_f_stock_only' ) ); ?></span></a></li>
	</ul>
</details>

<?php foreach ( $filters['attrs'] as $at ) : ?>
	<?php $pm_sel = pm_param_list( $at['key'] ); ?>
	<details class="pm-fbox"<?php echo $pm_sel ? ' open' : ''; ?>>
		<summary><?php echo esc_html( $at['label'] ); ?></summary>
		<ul class="pm-flist pm-flist--check">
			<?php foreach ( $at['terms'] as $t ) : ?>
				<?php $pm_on = in_array( $t['slug'], $pm_sel, true ); ?>
				<li><a rel="nofollow" href="<?php echo esc_url( pm_toggle_list_url( $at['key'], $t['slug'] ) ); ?>" role="checkbox" aria-checked="<?php echo $pm_on ? 'true' : 'false'; ?>"><i class="pm-check" aria-hidden="true"></i><span><?php echo esc_html( $t['name'] ); ?></span><small><?php echo (int) $t['count']; ?></small></a></li>
			<?php endforeach; ?>
		</ul>
	</details>
<?php endforeach; ?>
