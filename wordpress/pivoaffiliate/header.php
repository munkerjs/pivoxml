<?php
/**
 * Header: logo, ana menü (mobilde açılır), arama (mobilde açılır). JS yoksa menü ve arama açık görünür.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;
?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); ?>
<a class="pa-skip" href="#pa-main"><?php echo esc_html( pa_t( 'skip_link' ) ); ?></a>
<header class="pa-header">
	<div class="pa-wrap pa-header__in">
		<?php echo pa_logo(); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
		<nav class="pa-nav" id="pa-nav" aria-label="<?php echo esc_attr( pa_t( 'nav_label' ) ); ?>">
			<?php
			if ( has_nav_menu( 'primary' ) ) {
				wp_nav_menu(
					array(
						'theme_location' => 'primary',
						'container'      => false,
						'menu_class'     => 'pa-nav__list',
						'depth'          => 2,
						'fallback_cb'    => false,
					)
				);
			} else {
				// Menü kurulmamışsa: ürün sayısı en çok üst kategoriler.
				$pa_cats = get_terms( array( 'taxonomy' => 'product_cat', 'parent' => 0, 'hide_empty' => true, 'number' => 6, 'orderby' => 'count', 'order' => 'DESC', 'exclude' => array( (int) get_option( 'default_product_cat' ) ) ) );
				if ( is_array( $pa_cats ) && $pa_cats ) {
					echo '<ul class="pa-nav__list">';
					foreach ( $pa_cats as $pa_c ) {
						echo '<li><a href="' . esc_url( get_term_link( $pa_c ) ) . '">' . esc_html( $pa_c->name ) . '</a></li>';
					}
					echo '</ul>';
				}
			}
			?>
		</nav>
		<div class="pa-header__tools">
			<button type="button" class="pa-iconbtn" data-pa-toggle="pa-hsearch" aria-controls="pa-hsearch" aria-expanded="false">
				<?php echo pa_icon( 'search' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'search' ) ); ?></span>
			</button>
			<button type="button" class="pa-iconbtn pa-menubtn" data-pa-toggle="pa-nav" aria-controls="pa-nav" aria-expanded="false">
				<?php echo pa_icon( 'menu' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'menu' ) ); ?></span>
			</button>
		</div>
	</div>
	<div class="pa-hsearch" id="pa-hsearch">
		<div class="pa-wrap"><?php pa_search_form( 'pa-s-header' ); ?></div>
	</div>
</header>
<main id="pa-main" class="pa-main" tabindex="-1">
