<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-fb">
	<?php echo pm_logo( 'pm-logo', true ); // phpcs:ignore ?>
	<?php if ( $p['about'] ) : ?><p class="pm-fb__about"><?php echo esc_html( (string) \Pivomart\Facts::text( $p['about'] ) ); ?></p><?php endif; ?>
	<?php if ( $p['contact'] ) : ?>
		<?php include PM_DIR . '/components/footer/parts/contact.php'; ?>
	<?php endif; ?>
	<?php
	if ( $p['social'] ) {
		( static function ( $p ) {
			include PM_DIR . '/components/footer/parts/social.php';
		} )( array( 'social' => $social ) );
	}
	?>
</div>
