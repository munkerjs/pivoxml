<?php
/**
 * Footer: site tanıtımı, alt menü (yasal sayfalar), ortaklık bildirimi (her sayfada; Amazon ürünü varsa Amazon'un
 * zorunlu cümlesi de), telif satırı.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$pa_about = (string) pa_opt( 'footer.about', '' );
$pa_about = '' !== $pa_about ? $pa_about : (string) get_bloginfo( 'description' );
?>
</main>
<footer class="pa-footer">
	<div class="pa-wrap pa-footer__grid">
		<div class="pa-footer__about">
			<p class="pa-footer__name"><?php echo esc_html( get_bloginfo( 'name' ) ); ?></p>
			<?php if ( '' !== $pa_about ) : ?>
				<p><?php echo esc_html( $pa_about ); ?></p>
			<?php endif; ?>
		</div>
		<?php if ( has_nav_menu( 'footer' ) ) : ?>
			<nav class="pa-footer__nav" aria-label="<?php echo esc_attr( pa_t( 'footer_links' ) ); ?>">
				<p class="pa-footer__h"><?php echo esc_html( pa_t( 'footer_links' ) ); ?></p>
				<?php wp_nav_menu( array( 'theme_location' => 'footer', 'container' => false, 'menu_class' => 'pa-footer__list', 'depth' => 1, 'fallback_cb' => false ) ); ?>
			</nav>
		<?php endif; ?>
		<div class="pa-footer__disc">
			<p class="pa-footer__h"><?php echo esc_html( pa_t( 'footer_disclosure' ) ); ?></p>
			<p><?php echo esc_html( pa_t( 'pa_disclosure' ) ); ?></p>
			<?php if ( pa_opt( 'disclosure.amazon', true ) ) : ?>
				<p><?php echo esc_html( pa_t( 'pa_disclosure_amazon' ) ); ?></p>
			<?php endif; ?>
		</div>
	</div>
	<div class="pa-wrap pa-footer__bottom">
		<p><?php echo esc_html( pa_t( 'copyright', array( 'yil' => wp_date( 'Y' ), 'site' => get_bloginfo( 'name' ) ) ) ); ?></p>
	</div>
</footer>
<?php wp_footer(); ?>
</body>
</html>
