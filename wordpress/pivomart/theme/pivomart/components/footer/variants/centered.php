<?php
/**
 * Footer — ortalı.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<footer class="pm-ftr pm-ftr--centered">
	<div class="pm-container pm-ftr__center">
		<?php echo pm_logo( 'pm-logo', true ); // phpcs:ignore ?>
		<?php if ( $p['about'] ) : ?>
			<p class="pm-ftr__about"><?php echo nl2br( esc_html( $p['about'] ) ); ?></p>
		<?php endif; ?>
		<?php foreach ( $cols as $c ) : ?>
			<?php echo $c['html']; // phpcs:ignore WordPress.Security.EscapeOutput ?>
		<?php endforeach; ?>
		<?php include __DIR__ . '/../parts/contact.php'; ?>
		<?php include __DIR__ . '/../parts/social.php'; ?>
	</div>
	<?php include __DIR__ . '/../parts/bottom.php'; ?>
</footer>
