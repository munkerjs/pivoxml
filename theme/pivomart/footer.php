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
	echo Render::structural( 'footer' ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşen kendi kaçışını yapar.
	do_action( 'pm_after_footer' );
}
wp_footer();
?>
</body>
</html>
