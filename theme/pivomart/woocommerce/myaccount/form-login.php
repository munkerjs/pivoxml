<?php
/**
 * Hesabım — oturum yokken: sayfaya ortalı iki sütun. Solda sekmeli giriş / üye ol formu (inc/woo/auth.php),
 * sağda üyelik avantajları. WooCommerce'in alan adları, nonce'ları ve tüm kancaları korunur.
 *
 * @package Pivomart
 * @version 9.9.0
 */

defined( 'ABSPATH' ) || exit;

do_action( 'woocommerce_before_customer_login_form' );
$pm_tab = pm_auth_initial_tab();
?>
<div class="pm-authpage">
	<div class="pm-authpage__card">
		<h1 class="pm-authpage__t"><?php echo esc_html( 'register' === $pm_tab && pm_registration_enabled() ? pm_txt( 'acc_register' ) : pm_txt( 'acc_login' ) ); ?></h1>
		<?php if ( '' !== pm_txt( 'acc_page_sub' ) ) : ?>
			<p class="pm-authpage__s"><?php echo esc_html( pm_txt( 'acc_page_sub' ) ); ?></p>
		<?php endif; ?>
		<?php pm_auth_forms( 'page', $pm_tab ); ?>
	</div>
	<?php pm_auth_benefits(); ?>
</div>
<?php
do_action( 'woocommerce_after_customer_login_form' );
