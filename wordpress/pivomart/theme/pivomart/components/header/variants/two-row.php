<?php
/**
 * Header — menü üstte, logo + arama altta.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<header class="pm-hdr pm-hdr--<?php echo esc_attr( $variant ); ?><?php echo ! empty( $p['sticky'] ) ? ' is-sticky' : ''; ?>" data-pm-c="header" data-pm-eager>
	<?php include __DIR__ . '/../parts/nav.php'; ?>
	<div class="pm-hdr__main">
		<div class="pm-container pm-hdr__main-in">
			<?php echo pm_logo( 'pm-logo' ); // phpcs:ignore ?>
			<?php include __DIR__ . '/../parts/search.php'; ?>
			<?php include __DIR__ . '/../parts/actions.php'; ?>
		</div>
	</div>
</header>
