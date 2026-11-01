<?php
/**
 * Header — ortada büyük arama (Lider varsayılanı).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<header class="pm-hdr pm-hdr--<?php echo esc_attr( $variant ); ?><?php echo ! empty( $p['sticky'] ) ? ' is-sticky' : ''; ?>" data-pm-c="header" data-pm-eager>
	<?php if ( has_nav_menu( 'topbar' ) || $phone ) : ?>
		<div class="pm-hdr__top">
			<div class="pm-container pm-hdr__top-in">
				<?php echo pm_menu_links( 'topbar', 'pm-hdr__toplinks' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
				<?php if ( $phone ) : ?>
					<a class="pm-hdr__phone" href="<?php echo esc_url( 'tel:' . preg_replace( '/[^0-9+]/', '', $phone ) ); ?>"><?php echo pm_icon( 'phone' ); // phpcs:ignore ?><span><?php echo esc_html( $phone ); ?></span></a>
				<?php endif; ?>
			</div>
		</div>
	<?php endif; ?>
	<div class="pm-hdr__main">
		<div class="pm-container pm-hdr__main-in">
			<?php echo pm_logo( 'pm-logo' ); // phpcs:ignore ?>
			<?php include __DIR__ . '/../parts/search.php'; ?>
			<?php include __DIR__ . '/../parts/actions.php'; ?>
		</div>
	</div>
	<?php include __DIR__ . '/../parts/nav.php'; ?>
</header>
