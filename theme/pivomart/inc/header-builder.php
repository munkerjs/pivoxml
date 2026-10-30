<?php
/**
 * Header oluşturucu — çizim (Pivomart → Header oluşturucu). Etkin header seçiliyse masaüstünde klasik header'ın,
 * mobilde mobil üst çubuğun yerine çizilir; menü çekmecesi, alt gezinme, mega menü, hesap menüsü ve sayaçlar aynı
 * sınıfları kullandığı için mevcut betik/stil çalışır. Etkin header yoksa hiçbir şey değişmez.
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Facts;
use Pivomart\HeaderBuilder;
use Pivomart\Menu;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/** Kayıtlı ve doğrulanmış header oluşturucu verisi. */
function pm_hb(): array {
	static $v = null;
	if ( null === $v ) {
		$v = HeaderBuilder::validate( (array) Settings::get( 'hb', array() ) );
	}
	return $v;
}

/** Etkin header (yoksa null = klasik). Yönetici önizlemesi: ?pm_hb=<kimlik>. */
function pm_hb_active(): ?array {
	$hb = pm_hb();
	$id = $hb['active'];
	if ( isset( $_GET['pm_hb'] ) && current_user_can( 'edit_theme_options' ) ) { // phpcs:ignore WordPress.Security.NonceVerification
		$id = sanitize_key( wp_unslash( $_GET['pm_hb'] ) ); // phpcs:ignore WordPress.Security.NonceVerification
	}
	foreach ( $hb['headers'] as $h ) {
		if ( $h['id'] === $id ) {
			return $h;
		}
	}
	return null;
}

add_filter( 'pm_request_components', static fn( array $ids ) => function_exists( 'pm_hb_active' ) && pm_hb_active() ? array_merge( $ids, array( 'header-builder' ) ) : $ids );

/** Öğelerin ortak verisi (bir kez). */
function pm_hb_ctx(): array {
	static $c = null;
	if ( null !== $c ) {
		return $c;
	}
	$wish = function_exists( 'pm_wishlist_page' ) ? pm_wishlist_page() : null;
	$c    = array(
		'cats'      => Menu::cut( Menu::get( 'cats' ), 1 ),
		'cats_json' => Menu::json_url( 'cats' ),
		'main'      => Menu::cut( Menu::get( 'main' ), 2 ),
		'account'   => function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : wp_login_url(),
		'wish'      => $wish ? get_permalink( $wish ) : '',
		'cart'      => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : '',
		'logged_in' => is_user_logged_in(),
		'acc_menu'  => is_user_logged_in() && function_exists( 'wc_get_account_menu_items' ) ? wc_get_account_menu_items() : array(),
		'promo'     => (array) Settings::get( 'header.props.promo', array() ),
		'ph'        => (string) Settings::get( 'header.props.search_ph', '' ),
		'cats_lbl'  => (string) Settings::get( 'header.props.cats_label', '' ),
	);
	return $c;
}

/** Header (cihaz: 'd' masaüstü, 'm' mobil) → HTML. */
function pm_hb_render( array $h, string $device ): string {
	$rows = 'd' === $device ? $h['desktop'] : $h['mobile'];
	$out  = '';
	$top  = 0;
	foreach ( HeaderBuilder::ROWS as $r ) {
		$row = $rows[ $r ];
		if ( ! $row['on'] ) {
			continue;
		}
		$cols = '';
		$any  = false;
		$mode = ! $row['c'] ? 'no-c' : ( array_intersect( array_column( $row['c'], 't' ), array( 'search', 'msearch', 'menu' ) ) ? 'wide-c' : 'mid-c' );
		foreach ( HeaderBuilder::COLS as $c ) {
			$html = '';
			foreach ( $row[ $c ] as $e ) {
				$html .= pm_hb_el( $e, $device );
			}
			$any   = $any || '' !== $html;
			$cols .= '<div class="pm-hb__col pm-hb__col--' . $c . '">' . $html . '</div>';
		}
		if ( ! $any ) {
			continue;
		}
		if ( 'top' === $r ) {
			$top = (int) $row['h'];
		}
		$out .= '<div class="pm-hb__row pm-hb__row--' . $r . ' pm-hb--' . $mode . ' pm-hb-bg--' . esc_attr( $row['bg'] ) . ( $row['border'] ? ' has-border' : '' ) . '" style="--hb-h:' . (int) $row['h'] . 'px">'
			. '<div class="' . ( 'd' === $device ? 'pm-container ' : '' ) . 'pm-hb__in">' . $cols . '</div></div>';
	}
	if ( 'm' === $device ) {
		return $out;
	}
	return '<header class="pm-hdr pm-hb pm-hb--d' . ( $h['sticky'] ? ' is-sticky' : '' ) . '" style="--pm-top-h:' . $top . 'px" data-pm-c="header" data-pm-eager>' . $out . '</header>';
}

/** Tek öğe. */
function pm_hb_el( array $e, string $device ): string {
	$x = pm_hb_ctx();
	$o = $e['o'];
	ob_start();
	switch ( $e['t'] ) {
		case 'logo':
			echo pm_logo( 'pm-logo' ); // phpcs:ignore WordPress.Security.EscapeOutput
			break;
		case 'search':
			( static function ( $p, $search_cats ) {
				include PM_DIR . '/components/header/parts/search.php';
			} )( array( 'search_cats' => ! empty( $o['cats'] ), 'search_ph' => $x['ph'] ), ! empty( $o['cats'] ) ? pm_hb_search_cats() : array() );
			break;
		case 'msearch':
			?>
			<form role="search" method="get" class="pm-msearch" action="<?php echo esc_url( home_url( '/' ) ); ?>">
				<?php echo pm_icon( 'search' ); // phpcs:ignore ?>
				<label class="pm-sr" for="pm-hb-msearch"><?php echo esc_html( pm_txt( 'mob_search_sr' ) ); ?></label>
				<input id="pm-hb-msearch" type="search" name="s" value="<?php echo esc_attr( get_search_query() ); ?>" placeholder="<?php echo esc_attr( pm_txt( 'mob_search_ph' ) ); ?>" autocomplete="off">
				<input type="hidden" name="post_type" value="product">
			</form>
			<?php
			break;
		case 'menu':
			( static function ( $main ) {
				include PM_DIR . '/components/header/parts/nav-inline.php';
			} )( $x['main'] );
			break;
		case 'cats':
			if ( $x['cats'] ) {
				$label = '' !== $o['label'] ? $o['label'] : $x['cats_lbl'];
				?>
				<div class="pm-mega" data-pm-menu="<?php echo esc_url( $x['cats_json'] ); ?>">
					<button type="button" class="pm-mega__btn" aria-expanded="false" aria-controls="pm-mega-panel"><?php echo pm_icon( 'menu-2' ); // phpcs:ignore ?><span><?php echo esc_html( $label ); ?></span><?php echo pm_icon( 'chevron-down', 'pm-ic pm-mega__chev' ); // phpcs:ignore ?></button>
					<div class="pm-mega__panel" id="pm-mega-panel" hidden>
						<ul class="pm-mega__l1">
							<?php foreach ( $x['cats'] as $i => $n ) : ?>
								<li><a href="<?php echo esc_url( $n['url'] ); ?>" data-i="<?php echo (int) $i; ?>"<?php echo $n['more'] ? ' class="has-sub"' : ''; ?>><span><?php echo esc_html( $n['title'] ); ?></span><?php echo $n['more'] ? pm_icon( 'chevron-right' ) : ''; // phpcs:ignore ?></a></li>
							<?php endforeach; ?>
						</ul>
						<div class="pm-mega__pane" aria-live="polite"></div>
					</div>
				</div>
				<?php
			}
			break;
		case 'topmenu':
			echo pm_menu_links( 'topbar', 'pm-hdr__toplinks' ); // phpcs:ignore WordPress.Security.EscapeOutput
			break;
		case 'phone':
			$tel = (string) Facts::get( 'telefon' );
			if ( '' !== $tel ) {
				echo '<a class="pm-hdr__phone" href="' . esc_url( 'tel:' . preg_replace( '/[^0-9+]/', '', $tel ) ) . '">' . pm_icon( 'phone' ) . '<span>' . esc_html( $tel ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
			}
			break;
		case 'text':
			$t = (string) ( Facts::text( (string) $o['text'] ) ?? '' );
			if ( '' !== $t ) {
				echo '' !== $o['url'] ? '<a class="pm-hb__text" href="' . esc_url( $o['url'] ) . '">' . esc_html( $t ) . '</a>' : '<span class="pm-hb__text">' . esc_html( $t ) . '</span>';
			}
			break;
		case 'account':
			if ( 'd' === $device && $x['acc_menu'] ) {
				$ic = array( 'dashboard' => 'home', 'orders' => 'package', 'downloads' => 'package-export', 'edit-address' => 'map-pin', 'edit-account' => 'user', 'payment-methods' => 'credit-card', 'pm-wishlist' => 'heart', 'gizlilik' => 'lock', 'customer-logout' => 'logout' );
				?>
				<div class="pm-accdd">
					<a class="pm-hdr__act pm-accdd__btn" href="<?php echo esc_url( $x['account'] ); ?>" aria-haspopup="true" aria-expanded="false" aria-controls="pm-accdd-panel">
						<?php echo pm_icon( 'user' ); // phpcs:ignore ?>
						<?php if ( ! empty( $o['label'] ) ) : ?><span class="pm-hdr__act-l"><small><?php echo esc_html( pm_txt( 'hdr_acc_small_in' ) ); ?></small><?php echo esc_html( pm_txt( 'hdr_acc_in' ) ); ?></span><?php endif; ?>
						<?php echo pm_icon( 'chevron-down', 'pm-ic pm-accdd__chev' ); // phpcs:ignore ?>
					</a>
					<div class="pm-accdd__panel" id="pm-accdd-panel" hidden>
						<ul class="pm-accdd__list" aria-label="<?php echo esc_attr( pm_txt( 'hdr_acc_menu_aria' ) ); ?>">
							<?php foreach ( $x['acc_menu'] as $ep => $label ) : ?>
								<li class="pm-accdd__i pm-accdd__i--<?php echo esc_attr( $ep ); ?>"><a href="<?php echo esc_url( wc_get_account_endpoint_url( $ep ) ); ?>"><?php echo pm_icon( $ic[ $ep ] ?? 'chevron-right' ); // phpcs:ignore ?><span><?php echo esc_html( wp_strip_all_tags( (string) $label ) ); ?></span></a></li>
							<?php endforeach; ?>
						</ul>
					</div>
				</div>
				<?php
			} elseif ( 'd' === $device && ! empty( $o['label'] ) ) {
				echo '<a class="pm-hdr__act" href="' . esc_url( $x['account'] ) . '"' . ( $x['logged_in'] ? '' : ' data-pm-open="account"' ) . '>' . pm_icon( 'user' ) . '<span class="pm-hdr__act-l"><small>' . esc_html( pm_txt( $x['logged_in'] ? 'hdr_acc_small_in' : 'hdr_acc_small_out' ) ) . '</small>' . esc_html( pm_txt( $x['logged_in'] ? 'hdr_acc_in' : 'hdr_acc_out' ) ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
			} else {
				echo '<a class="pm-icon-btn" href="' . esc_url( $x['account'] ) . '"' . ( $x['logged_in'] ? '' : ' data-pm-open="account"' ) . ' aria-label="' . esc_attr( pm_txt( $x['logged_in'] ? 'hdr_acc_in' : 'hdr_acc_out' ) ) . '">' . pm_icon( 'user' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
			}
			break;
		case 'wishlist':
			if ( $x['wish'] ) {
				echo '<a class="pm-icon-btn" href="' . esc_url( $x['wish'] ) . '" data-pm-open="wishlist" aria-label="' . esc_attr( pm_txt( 'hdr_wish_aria' ) ) . '">' . pm_icon( 'heart' ) . '<span class="pm-count" data-pm-count="wishlist" data-n="0"></span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
			}
			break;
		case 'compare':
			if ( function_exists( 'pm_compare_on' ) && pm_compare_on() ) {
				echo '<a class="pm-icon-btn" href="' . esc_url( pm_compare_url() ) . '" data-pm-open="compare" aria-label="' . esc_attr( pm_txt( 'cmp_title' ) ) . '">' . pm_icon( 'git-compare' ) . '<span class="pm-count" data-pm-count="compare" data-n="0"></span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
			}
			break;
		case 'cart':
			if ( '' !== $x['cart'] ) {
				if ( 'd' === $device ) {
					echo '<a class="pm-hdr__cart" href="' . esc_url( $x['cart'] ) . '" data-pm-open="cart" aria-label="' . esc_attr( pm_txt( 'hdr_cart_aria' ) ) . '"><span class="pm-hdr__cart-ic">' . pm_icon( 'shopping-bag' ) . '<span class="pm-count" data-pm-count="cart" data-n="0"></span></span>' . ( ! empty( $o['total'] ) ? '<span class="pm-hdr__act-l"><small>' . esc_html( pm_txt( 'hdr_cart' ) ) . '</small><span data-pm-cart-total></span></span>' : '' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
				} else {
					echo '<a class="pm-icon-btn" href="' . esc_url( $x['cart'] ) . '" data-pm-open="cart" aria-label="' . esc_attr( pm_txt( 'mob_cart_aria' ) ) . '">' . pm_icon( 'shopping-bag' ) . '<span class="pm-count" data-pm-count="cart" data-n="0"></span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput
				}
			}
			break;
		case 'promo':
			if ( ! empty( $x['promo']['url'] ) ) {
				$label = ! empty( $x['promo']['label'] ) ? (string) $x['promo']['label'] : pm_txt( 'hdr_promo' );
				echo 'd' === $device
					? '<a class="pm-neon" href="' . esc_url( $x['promo']['url'] ) . '"><span class="pm-neon__ic" aria-hidden="true">%</span><span class="pm-neon__t">' . esc_html( $label ) . '</span></a>'
					: '<a class="pm-neon pm-neon--icon" href="' . esc_url( $x['promo']['url'] ) . '" aria-label="' . esc_attr( $label ) . '"><span class="pm-neon__ic" aria-hidden="true">%</span></a>';
			}
			break;
		case 'social':
			( static function ( $p ) {
				include PM_DIR . '/components/footer/parts/social.php';
			} )( array( 'social' => (array) Settings::get( 'footer.props.social', array() ) ) );
			break;
		case 'burger':
			echo '<button type="button" class="pm-icon-btn" data-pm-open="menu" aria-label="' . esc_attr( pm_txt( 'mob_menu_open' ) ) . '">' . pm_icon( 'menu-2' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
			break;
		case 'divider':
			echo '<span class="pm-hb__div" aria-hidden="true"></span>';
			break;
	}
	return (string) ob_get_clean();
}

/** Arama kategori seçicisi (klasik header ile aynı önbellek). */
function pm_hb_search_cats(): array {
	return (array) Cache::remember(
		'hdr-search-cats-' . Cache::version( 'terms' ),
		DAY_IN_SECONDS,
		static function () {
			$out   = array();
			$terms = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => 0, 'hide_empty' => true, 'orderby' => 'name' ) );
			foreach ( is_array( $terms ) ? $terms : array() as $t ) {
				if ( $t instanceof WP_Term && ! in_array( $t->slug, array( 'uncategorized', 'kategorisiz' ), true ) ) {
					$out[] = array( 'slug' => $t->slug, 'name' => $t->name );
				}
			}
			return $out;
		}
	);
}
