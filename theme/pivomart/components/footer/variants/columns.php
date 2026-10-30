<?php
/**
 * Footer — sütunlu.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<footer class="pm-ftr pm-ftr--columns">
	<div class="pm-container pm-ftr__grid">
		<div class="pm-ftr__brand">
			<?php echo pm_logo( 'pm-logo', true ); // phpcs:ignore ?>
			<?php if ( $p['about'] ) : ?>
				<p class="pm-ftr__about"><?php echo nl2br( esc_html( $p['about'] ) ); ?></p>
			<?php endif; ?>
			<?php include __DIR__ . '/../parts/contact.php'; ?>
			<?php include __DIR__ . '/../parts/social.php'; ?>
		</div>
		<?php foreach ( $cols as $c ) : ?>
			<div class="pm-ftr__col">
				<?php if ( $c['title'] ) : ?>
					<h2 class="pm-ftr__t"><?php echo esc_html( $c['title'] ); ?></h2>
				<?php endif; ?>
				<?php echo $c['html']; // phpcs:ignore WordPress.Security.EscapeOutput -- pm_menu_links kaçışlı. ?>
			</div>
		<?php endforeach; ?>
	</div>
	<?php include __DIR__ . '/../parts/bottom.php'; ?>
</footer>
