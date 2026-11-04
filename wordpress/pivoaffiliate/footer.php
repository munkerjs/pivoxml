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
$pa_fcats = pa_opt( 'footer.categories', true ) ? array_slice( pa_cat_tree(), 0, 6 ) : array();
$pa_store = (array) pa_opt( 'store', array() );
$pa_cont  = pa_opt( 'footer.contact', true ) ? array_filter( array( 'email' => (string) ( $pa_store['email'] ?? '' ), 'phone' => (string) ( $pa_store['phone'] ?? '' ), 'address' => (string) ( $pa_store['address'] ?? '' ) ) ) : array();
$pa_soc   = array();
foreach ( array( 'facebook' => 'Facebook', 'instagram' => 'Instagram', 'x' => 'X', 'youtube' => 'YouTube', 'pinterest' => 'Pinterest', 'tiktok' => 'TikTok' ) as $pa_k => $pa_n ) {
	$pa_u = (string) pa_opt( 'footer.' . $pa_k, '' );
	if ( str_starts_with( $pa_u, 'https://' ) ) {
		$pa_soc[ $pa_k ] = array( $pa_n, $pa_u );
	}
}
$pa_copy = (string) pa_opt( 'footer.copyright', '' );
$pa_copy = pa_fill( '' !== $pa_copy ? $pa_copy : pa_t( 'copyright' ), array( 'yil' => wp_date( 'Y' ), 'site' => get_bloginfo( 'name' ) ) );
?>
<?php pa_ad( 'footer', 'pa-wrap' ); ?>
</main>
<footer class="pa-footer">
	<?php if ( pa_opt( 'footer.cta', true ) ) : ?>
	<div class="pa-fcta">
		<div class="pa-wrap pa-fcta__in">
			<p class="pa-fcta__t"><?php echo esc_html( pa_t( 'cta_title' ) ); ?></p>
			<p class="pa-fcta__d"><?php echo esc_html( pa_t( 'cta_text' ) ); ?></p>
			<?php pa_search_form( 'pa-s-footer', 'pa-search--pill' ); ?>
		</div>
	</div>
	<?php endif; ?>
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
		<?php if ( $pa_cont ) : ?>
			<div class="pa-footer__contact">
				<p class="pa-footer__h"><?php echo esc_html( pa_t( 'contact' ) ); ?></p>
				<ul class="pa-footer__list">
					<?php if ( ! empty( $pa_cont['email'] ) ) : ?>
						<li><a href="mailto:<?php echo esc_attr( antispambot( $pa_cont['email'] ) ); ?>"><?php echo esc_html( antispambot( $pa_cont['email'] ) ); ?></a></li>
					<?php endif; ?>
					<?php if ( ! empty( $pa_cont['phone'] ) ) : ?>
						<li><a href="tel:<?php echo esc_attr( preg_replace( '/[^0-9+]/', '', $pa_cont['phone'] ) ); ?>"><?php echo esc_html( $pa_cont['phone'] ); ?></a></li>
					<?php endif; ?>
					<?php if ( ! empty( $pa_cont['address'] ) ) : ?>
						<li><address><?php echo nl2br( esc_html( $pa_cont['address'] ) ); // phpcs:ignore WordPress.Security.EscapeOutput ?></address></li>
					<?php endif; ?>
				</ul>
			</div>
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
			<p><?php echo esc_html( $pa_copy ); ?></p>
			<?php if ( $pa_soc ) : ?>
				<ul class="pa-social" aria-label="<?php echo esc_attr( pa_t( 'follow_us' ) ); ?>">
					<?php foreach ( $pa_soc as $pa_k => $pa_s ) : ?>
						<li><a href="<?php echo esc_url( $pa_s[1] ); ?>" rel="me noopener" target="_blank"><?php echo esc_html( $pa_s[0] ); ?></a></li>
					<?php endforeach; ?>
				</ul>
			<?php endif; ?>
			<?php if ( has_nav_menu( 'footer' ) ) : ?>
				<?php wp_nav_menu( array( 'theme_location' => 'footer', 'container' => false, 'menu_class' => 'pa-footer__inline', 'depth' => 1, 'fallback_cb' => false ) ); ?>
			<?php endif; ?>
		</div>
	</div>
</footer>
<?php wp_footer(); ?>
</body>
</html>
