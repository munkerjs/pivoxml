<?php
/**
 * Alt kısım.
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;
?>
</main>
<?php
if ( ! pm_is_partial() ) {
	do_action( 'pm_before_footer' );
	// Footer düzeni (Pivomart → Düzenler, yuva "footer"; cihaza göre genişlik/gizleme) varsa o, yoksa hazır footer.
	$pm_footer = \Pivomart\Slots::render( 'footer' );
	echo '' !== $pm_footer ? '<footer class="pm-ftr pm-ftr--layout">' . $pm_footer . '</footer>' : Render::structural( 'footer' ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşenler kendi kaçışını yapar.
	if ( function_exists( 'WC' ) ) {
		echo Render::structural( 'cart-drawer' ); // phpcs:ignore WordPress.Security.EscapeOutput
		echo Render::structural( 'wishlist-drawer' ); // phpcs:ignore WordPress.Security.EscapeOutput
		if ( ! is_user_logged_in() && ! is_account_page() ) {
			echo Render::structural( 'account-drawer' ); // phpcs:ignore WordPress.Security.EscapeOutput
		}
	}
	echo Render::structural( 'cookie-notice' ); // phpcs:ignore WordPress.Security.EscapeOutput
	do_action( 'pm_after_footer' );
}
wp_footer();
?>
</body>
</html>
