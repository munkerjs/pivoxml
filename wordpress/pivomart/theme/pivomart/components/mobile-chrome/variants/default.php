<?php
/**
 * Mobil header + soldan menü çekmecesi + alt gezinme çubuğu.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<?php if ( '' !== $hb ) : ?>
<div class="pm-mhdr pm-hb pm-hb--m" data-pm-c="mobile-chrome" data-pm-eager><?php echo $hb; // phpcs:ignore WordPress.Security.EscapeOutput -- öğeler kaçışlı. ?></div>
<?php else : ?>
<div class="pm-mhdr" data-pm-c="mobile-chrome" data-pm-eager>
	<div class="pm-mhdr__bar">
		<button type="button" class="pm-icon-btn" data-pm-open="menu" aria-label="<?php echo esc_attr( pm_txt( 'mob_menu_open' ) ); ?>"><?php echo pm_icon( 'menu-2' ); // phpcs:ignore ?></button>
		<?php echo pm_logo( 'pm-logo', false, true ); // phpcs:ignore ?>
		<span class="pm-mhdr__r">
		<?php if ( ! empty( $promo['url'] ) ) : ?>
			<a class="pm-neon pm-neon--icon" href="<?php echo esc_url( $promo['url'] ); ?>" aria-label="<?php echo esc_attr( $promo['label'] ? $promo['label'] : pm_txt( 'mob_promo' ) ); ?>"><span class="pm-neon__ic" aria-hidden="true">%</span></a>
		<?php endif; ?>
		<a class="pm-icon-btn" href="<?php echo esc_url( $cart_url ); ?>" data-pm-open="cart" aria-label="<?php echo esc_attr( pm_txt( 'mob_cart_aria' ) ); ?>"><?php echo pm_icon( 'shopping-bag' ); // phpcs:ignore ?><span class="pm-count" data-pm-count="cart" data-n="0"></span></a>
		</span>
	</div>
	<form role="search" method="get" class="pm-msearch" action="<?php echo esc_url( home_url( '/' ) ); ?>">
		<?php echo pm_icon( 'search' ); // phpcs:ignore ?>
		<label class="pm-sr" for="pm-msearch-input"><?php echo esc_html( pm_txt( 'mob_search_sr' ) ); ?></label>
		<input id="pm-msearch-input" type="search" name="s" value="<?php echo esc_attr( get_search_query() ); ?>" placeholder="<?php echo esc_attr( pm_txt( 'mob_search_ph' ) ); ?>" autocomplete="off">
		<input type="hidden" name="post_type" value="product">
	</form>
</div>
<?php endif; ?>

<aside class="pm-drawer pm-drawer--left pm-mmenu" id="pm-drawer-menu" aria-hidden="true" aria-label="<?php echo esc_attr( pm_txt( 'mob_drawer_aria' ) ); ?>" data-pm-menu="<?php echo esc_url( $cats_json ); ?>">
	<div class="pm-drawer__head">
		<?php echo pm_logo( 'pm-logo', true, true ); // phpcs:ignore ?>
		<button type="button" class="pm-icon-btn" data-pm-close aria-label="<?php echo esc_attr( pm_txt( 'mob_close' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
	</div>
	<div class="pm-mmenu__tabs" role="tablist">
		<button type="button" role="tab" aria-selected="true" data-tab="cats"><?php echo esc_html( pm_txt( 'mob_tab_cats' ) ); ?></button>
		<button type="button" role="tab" aria-selected="false" data-tab="menu"><?php echo esc_html( pm_txt( 'mob_tab_menu' ) ); ?></button>
	</div>
	<div class="pm-drawer__body">
		<div class="pm-mmenu__panel" data-panel="cats">
			<div class="pm-mmenu__stack"><p class="pm-mmenu__loading"><?php echo esc_html( pm_txt( 'mob_loading' ) ); ?></p></div>
		</div>
		<div class="pm-mmenu__panel" data-panel="menu" hidden>
			<ul class="pm-mmenu__list">
				<?php foreach ( $menu as $n ) : ?>
					<li><a href="<?php echo esc_url( $n['url'] ); ?>"><?php echo esc_html( $n['title'] ); ?></a></li>
					<?php foreach ( $n['children'] as $c ) : ?>
						<li class="is-sub"><a href="<?php echo esc_url( $c['url'] ); ?>"><?php echo esc_html( $c['title'] ); ?></a></li>
					<?php endforeach; ?>
				<?php endforeach; ?>
			</ul>
		</div>
	</div>
	<div class="pm-drawer__foot pm-mmenu__foot">
		<a class="pm-btn pm-btn--block" href="<?php echo esc_url( $account_url ); ?>"<?php echo is_user_logged_in() ? '' : ' data-pm-open="account"'; ?>><?php echo pm_icon( 'user' ); // phpcs:ignore ?><?php echo esc_html( pm_txt( is_user_logged_in() ? 'mob_acc_in' : 'mob_acc_out' ) ); ?></a>
	</div>
</aside>

<?php if ( ! empty( $p['bottom_nav'] ) ) : ?>
	<nav class="pm-bnav" aria-label="<?php echo esc_attr( pm_txt( 'mob_bnav_aria' ) ); ?>">
		<a href="<?php echo esc_url( home_url( '/' ) ); ?>"<?php echo is_front_page() ? ' aria-current="page"' : ''; ?>><?php echo pm_icon( 'home' ); // phpcs:ignore ?><span><?php echo esc_html( pm_txt( 'mob_bnav_home' ) ); ?></span></a>
		<a href="#" data-pm-open="menu"><?php echo pm_icon( 'category' ); // phpcs:ignore ?><span><?php echo esc_html( pm_txt( 'mob_bnav_cats' ) ); ?></span></a>
		<?php if ( $wish_url ) : ?>
			<a href="<?php echo esc_url( $wish_url ); ?>" data-pm-open="wishlist"><span class="pm-bnav__ic"><?php echo pm_icon( 'heart' ); // phpcs:ignore ?><span class="pm-count" data-pm-count="wishlist" data-n="0"></span></span><span><?php echo esc_html( pm_txt( 'mob_bnav_wish' ) ); ?></span></a>
		<?php endif; ?>
		<a href="<?php echo esc_url( $cart_url ); ?>" data-pm-open="cart"><span class="pm-bnav__ic"><?php echo pm_icon( 'shopping-bag' ); // phpcs:ignore ?><span class="pm-count" data-pm-count="cart" data-n="0"></span></span><span><?php echo esc_html( pm_txt( 'mob_bnav_cart' ) ); ?></span></a>
		<a href="<?php echo esc_url( $account_url ); ?>"<?php echo is_user_logged_in() ? '' : ' data-pm-open="account"'; ?>><?php echo pm_icon( 'user' ); // phpcs:ignore ?><span><?php echo esc_html( pm_txt( 'mob_bnav_acc' ) ); ?></span></a>
	</nav>
<?php endif; ?>
