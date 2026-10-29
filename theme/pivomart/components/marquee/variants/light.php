<?php
/**
 * İçerik iki kez basılır (kesintisiz döngü); ikinci kopya ekran okuyuculardan gizli.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-marq pm-marq--<?php echo esc_attr( $variant ); ?>" style="--pm-marq-speed:<?php echo (int) $speed; ?>s">
	<div class="pm-marq__track">
		<?php for ( $pm_k = 0; $pm_k < 2; $pm_k++ ) : ?>
			<ul class="pm-marq__list"<?php echo $pm_k ? ' aria-hidden="true"' : ''; ?>>
				<?php foreach ( $items as $it ) : ?>
					<li><?php echo pm_icon( $it['icon'] ); // phpcs:ignore ?><span><?php echo esc_html( $it['text'] ); ?></span></li>
				<?php endforeach; ?>
			</ul>
		<?php endfor; ?>
	</div>
</div>
