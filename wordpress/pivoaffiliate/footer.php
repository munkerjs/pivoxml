<?php
/**
 * Footer (1.3.0): mavi arama şeridi ("Aradığınız ürünü bulun" — bülten yerine; arkasında kayıt sistemi olmayan form
 * basılmaz) → açık zeminli sütunlar: site tanıtımı, alt menü (yasal sayfalar), kategoriler, ortaklık bildirimi (her sayfada;
 * Amazon ürünü varsa Amazon'un zorunlu cümlesi de) → telif satırı.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$pa_about = (string) pa_opt( 'footer.about', '' );
$pa_about = '' !== $pa_about ? $pa_about : (string) get_bloginfo( 'description' );
$pa_fcats = array_slice( pa_cat_tree(), 0, 6 );
?>
</main>
<footer class="pa-footer">
	<div class="pa-fcta">
		<div class="pa-wrap pa-fcta__in">
			<p class="pa-fcta__t"><?php echo esc_html( pa_t( 'cta_title' ) ); ?></p>
			<p class="pa-fcta__d"><?php echo esc_html( pa_t( 'cta_text' ) ); ?></p>
			<?php pa_search_form( 'pa-s-footer', 'pa-search--pill' ); ?>
		</div>
	</div>
	<div class="pa-wrap pa-footer__grid">
		<div class="pa-footer__about">
			<?php echo pa_logo(); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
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
		<?php if ( $pa_fcats ) : ?>
			<nav class="pa-footer__nav" aria-label="<?php echo esc_attr( pa_t( 'categories' ) ); ?>">
				<p class="pa-footer__h"><?php echo esc_html( pa_t( 'categories' ) ); ?></p>
				<ul class="pa-footer__list">
					<?php foreach ( $pa_fcats as $pa_c ) : ?>
						<li><a href="<?php echo esc_url( $pa_c['url'] ); ?>"><?php echo esc_html( $pa_c['name'] ); ?></a></li>
					<?php endforeach; ?>
				</ul>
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
	<div class="pa-footer__bottom">
		<div class="pa-wrap pa-footer__bin">
			<p><?php echo esc_html( pa_t( 'copyright', array( 'yil' => wp_date( 'Y' ), 'site' => get_bloginfo( 'name' ) ) ) ); ?></p>
			<?php if ( has_nav_menu( 'footer' ) ) : ?>
				<?php wp_nav_menu( array( 'theme_location' => 'footer', 'container' => false, 'menu_class' => 'pa-footer__inline', 'depth' => 1, 'fallback_cb' => false ) ); ?>
			<?php endif; ?>
		</div>
	</div>
</footer>
<?php wp_footer(); ?>
</body>
</html>
