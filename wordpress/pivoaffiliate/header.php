<?php
/**
 * Header (1.2.0, Pivomart varsayılan header yapısından uyarlandı; 1.3.0 vitrin: üst çubukta popüler kategoriler + bağlantılar,
 * aramada kategori seçimi, ikonlu iki satırlı bağlantılar, marka renginde kategori çubuğu; sepet/hesap YOK — satışsız site):
 * [isteğe bağlı duyuru çubuğu] → logo + geniş arama + sağda bağlantılar → koyu çubukta "Tüm Kategoriler" açılır mega
 * menü (Woo ürün kategorileri ağacı, önbellekli: inc/catalog.php) + ana menü. Mobilde: menü düğmesi → çekmece (kategoriler
 * + ana menü), arama düğmesi → arama satırı. Logo H1 DEĞİL (sayfanın H1'i içerikte).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$pa_topbar  = (string) pa_opt( 'header.topbar', '' );
$pa_allcats = pa_opt( 'header.all_cats', true ) ? pa_cat_tree() : array();
$pa_depth   = (int) pa_opt( 'header.cats_depth', 8 );
$pa_blog    = pa_opt( 'header.blog_link', true ) ? pa_blog_url() : '';
$pa_popular = array_slice( pa_cat_tree(), 0, 5 );

/** Ana menü (yoksa en çok inceleme içeren üst kategoriler). */
$pa_menu = static function ( string $class ) {
	if ( has_nav_menu( 'primary' ) ) {
		wp_nav_menu( array( 'theme_location' => 'primary', 'container' => false, 'menu_class' => $class, 'depth' => 2, 'fallback_cb' => false ) );
		return;
	}
	$cats = array_slice( pa_cat_tree(), 0, 6 );
	if ( $cats ) {
		echo '<ul class="' . esc_attr( $class ) . '">';
		foreach ( $cats as $c ) {
			echo '<li><a href="' . esc_url( $c['url'] ) . '">' . esc_html( $c['name'] ) . '</a></li>';
		}
		echo '</ul>';
	}
};
?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head(); ?>
</head>
<body <?php body_class( pa_body_classes() ); ?>>
<?php wp_body_open(); ?>
<a class="pa-skip" href="#pa-main"><?php echo esc_html( pa_t( 'skip_link' ) ); ?></a>
<?php if ( pa_opt( 'header.topbar_on', true ) ) : ?>
<div class="pa-topbar">
	<div class="pa-wrap pa-topbar__in">
		<?php if ( '' !== $pa_topbar ) : ?>
			<p class="pa-topbar__msg"><?php echo esc_html( $pa_topbar ); ?></p>
		<?php elseif ( $pa_popular ) : ?>
			<p class="pa-topbar__msg"><strong><?php echo esc_html( pa_t( 'popular_now' ) ); ?></strong>
				<?php foreach ( $pa_popular as $pa_i => $pa_c ) : ?>
					<a href="<?php echo esc_url( $pa_c['url'] ); ?>"><?php echo esc_html( $pa_c['name'] ); ?></a><?php echo $pa_i < count( $pa_popular ) - 1 ? ',' : ''; ?>
				<?php endforeach; ?>
			</p>
		<?php endif; ?>
		<ul class="pa-topbar__links">
			<li><a href="<?php echo esc_url( pa_shop_url() ); ?>"><?php echo esc_html( pa_t( 'nav_latest' ) ); ?></a></li>
			<?php if ( '' !== $pa_blog ) : ?>
				<li><a href="<?php echo esc_url( $pa_blog ); ?>"><?php echo esc_html( pa_t( 'blog' ) ); ?></a></li>
			<?php endif; ?>
			<li><a href="<?php echo esc_url( pa_categories_url() ); ?>"><?php echo esc_html( pa_t( 'all_categories' ) ); ?></a></li>
		</ul>
	</div>
</div>
<?php endif; ?>
<header class="pa-header<?php echo pa_opt( 'header.sticky', true ) ? '' : ' is-static'; ?>">
	<div class="pa-wrap pa-header__in">
		<button type="button" class="pa-iconbtn pa-menubtn" data-pa-toggle="pa-drawer" aria-controls="pa-drawer" aria-expanded="false">
			<?php echo pa_icon( 'menu' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'menu' ) ); ?></span>
		</button>
		<?php echo pa_logo(); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
		<div class="pa-header__search"><?php pa_search_form( 'pa-s-header', 'pa-search--header' ); ?></div>
		<div class="pa-header__tools">
			<button type="button" class="pa-iconbtn pa-searchbtn" data-pa-toggle="pa-hsearch" aria-controls="pa-hsearch" aria-expanded="false">
				<?php echo pa_icon( 'search' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'search' ) ); ?></span>
			</button>
			<?php if ( '' !== $pa_blog && pa_opt( 'header.icons', true ) ) : ?>
				<a class="pa-hlink" href="<?php echo esc_url( $pa_blog ); ?>"><span class="pa-hlink__ic"><?php echo pa_icon( 'news' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span><span class="pa-hlink__txt"><small><?php echo esc_html( pa_t( 'header_blog_sub' ) ); ?></small><span><?php echo esc_html( pa_t( 'blog' ) ); ?></span></span></a>
			<?php endif; ?>
			<?php if ( pa_opt( 'header.icons', true ) ) : ?>
				<a class="pa-hlink" href="<?php echo esc_url( pa_categories_url() ); ?>"><span class="pa-hlink__ic"><?php echo pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span><span class="pa-hlink__txt"><small><?php echo esc_html( pa_t( 'header_cats_sub' ) ); ?></small><span><?php echo esc_html( pa_t( 'all_categories' ) ); ?></span></span></a>
			<?php endif; ?>
		</div>
	</div>
<div class="pa-hsearch" id="pa-hsearch">
		<div class="pa-wrap"><?php pa_search_form( 'pa-s-mobile' ); ?></div>
	</div>
	<div class="pa-navbar">
		<div class="pa-wrap pa-navbar__in">
			<?php if ( $pa_allcats ) : ?>
				<div class="pa-allcats" data-pa-allcats>
					<button type="button" class="pa-allcats__btn" aria-expanded="false" aria-controls="pa-mega">
						<?php echo pa_icon( 'menu' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><?php echo esc_html( pa_t( 'all_categories' ) ); ?></span><?php echo pa_icon( 'chevron-down' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
					</button>
					<div class="pa-mega" id="pa-mega">
						<ul class="pa-mega__list">
							<?php foreach ( $pa_allcats as $pa_c ) : ?>
								<li class="<?php echo $pa_c['children'] && $pa_depth > 0 ? 'has-sub' : ''; ?>">
									<a class="pa-mega__a" href="<?php echo esc_url( $pa_c['url'] ); ?>"><span><?php echo esc_html( $pa_c['name'] ); ?></span><?php echo $pa_c['children'] && $pa_depth > 0 ? pa_icon( 'chevron-right' ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
									<?php if ( $pa_c['children'] && $pa_depth > 0 ) : ?>
										<div class="pa-mega__sub">
											<p class="pa-mega__st"><a href="<?php echo esc_url( $pa_c['url'] ); ?>"><?php echo esc_html( $pa_c['name'] ); ?></a></p>
											<ul>
												<?php foreach ( array_slice( $pa_c['children'], 0, $pa_depth ) as $pa_s ) : ?>
													<li><a href="<?php echo esc_url( $pa_s['url'] ); ?>"><?php echo esc_html( $pa_s['name'] ); ?></a></li>
												<?php endforeach; ?>
											</ul>
											<a class="pa-mega__all" href="<?php echo esc_url( $pa_c['url'] ); ?>"><?php echo esc_html( pa_t( 'view_all' ) ); ?><?php echo pa_icon( 'arrow-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
										</div>
									<?php endif; ?>
								</li>
							<?php endforeach; ?>
							<li><a class="pa-mega__a pa-mega__a--all" href="<?php echo esc_url( pa_categories_url() ); ?>"><span><?php echo esc_html( pa_t( 'all_categories_view' ) ); ?></span><?php echo pa_icon( 'arrow-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a></li>
						</ul>
					</div>
				</div>
			<?php endif; ?>
			<nav class="pa-nav" aria-label="<?php echo esc_attr( pa_t( 'nav_label' ) ); ?>">
				<?php $pa_menu( 'pa-nav__list' ); ?>
			</nav>
			<p class="pa-navbar__side">
				<a href="<?php echo esc_url( pa_shop_url() ); ?>"><?php echo pa_icon( 'flame' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'nav_latest' ) ); ?></a>
				<?php if ( '' !== $pa_blog ) : ?>
					<span aria-hidden="true">|</span><a href="<?php echo esc_url( $pa_blog ); ?>"><?php echo esc_html( pa_t( 'blog' ) ); ?></a>
				<?php endif; ?>
			</p>
		</div>
	</div>
</header>
<div class="pa-drawer" id="pa-drawer">
	<button type="button" class="pa-drawer__bg" data-pa-toggle="pa-drawer" aria-controls="pa-drawer" tabindex="-1"><span class="pa-sr"><?php echo esc_html( pa_t( 'close' ) ); ?></span></button>
	<div class="pa-drawer__panel" role="dialog" aria-modal="true" aria-label="<?php echo esc_attr( pa_t( 'menu' ) ); ?>">
		<div class="pa-drawer__head">
			<?php echo pa_logo(); // phpcs:ignore WordPress.Security.EscapeOutput ?>
			<button type="button" class="pa-iconbtn" data-pa-toggle="pa-drawer" aria-controls="pa-drawer"><?php echo pa_icon( 'x' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'close' ) ); ?></span></button>
		</div>
		<nav class="pa-drawer__nav" aria-label="<?php echo esc_attr( pa_t( 'nav_label' ) ); ?>">
			<?php $pa_menu( 'pa-dnav' ); ?>
		</nav>
		<?php if ( $pa_allcats ) : ?>
			<p class="pa-drawer__h"><?php echo esc_html( pa_t( 'all_categories' ) ); ?></p>
			<ul class="pa-dcats">
				<?php foreach ( $pa_allcats as $pa_c ) : ?>
					<li>
						<?php if ( $pa_c['children'] ) : ?>
							<details>
								<summary><span><?php echo esc_html( $pa_c['name'] ); ?></span><?php echo pa_icon( 'chevron-down' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></summary>
								<ul>
									<li><a href="<?php echo esc_url( $pa_c['url'] ); ?>"><?php echo esc_html( pa_t( 'view_all' ) ); ?></a></li>
									<?php foreach ( $pa_c['children'] as $pa_s ) : ?>
										<li><a href="<?php echo esc_url( $pa_s['url'] ); ?>"><?php echo esc_html( $pa_s['name'] ); ?></a></li>
									<?php endforeach; ?>
								</ul>
							</details>
						<?php else : ?>
							<a href="<?php echo esc_url( $pa_c['url'] ); ?>"><?php echo esc_html( $pa_c['name'] ); ?></a>
						<?php endif; ?>
					</li>
				<?php endforeach; ?>
			</ul>
		<?php endif; ?>
		<?php if ( '' !== $pa_blog ) : ?>
			<a class="pa-drawer__link" href="<?php echo esc_url( $pa_blog ); ?>"><?php echo pa_icon( 'news' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'blog' ) ); ?></a>
		<?php endif; ?>
	</div>
</div>
<main id="pa-main" class="pa-main" tabindex="-1">
<?php pa_ad( 'header', 'pa-wrap' ); ?>
