<?php
/**
 * Giriş / üye ol: tek işaretleme iki yerde kullanılır — Hesabım sayfası (oturum yokken) ve sağdan açılan hesap
 * çekmecesi. Formlar WooCommerce'in kendi alan adlarını, nonce'larını ve kancalarını kullanır; gönderimi
 * WooCommerce'in form işleyicisi yapar (Google ile giriş, captcha vb. eklentiler kancalardan çalışmaya devam eder).
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

function pm_registration_enabled(): bool {
	return 'yes' === get_option( 'woocommerce_enable_myaccount_registration' );
}

/** Sözleşme/KVKK sayfası bağlantısı (ayarda seçilmiş ve yayımdaysa). */
function pm_account_page_link( string $key, string $label ): string {
	$id = (int) Settings::get( 'account.' . $key, 0 );
	if ( ! $id || 'publish' !== get_post_status( $id ) ) {
		return '';
	}
	return '<a href="' . esc_url( get_permalink( $id ) ) . '" target="_blank" rel="noopener">' . esc_html( $label ) . '</a>';
}

/**
 * Giriş + üye ol sekmeli formlar.
 *
 * @param string $ctx      'page' | 'drawer' (çekmecede alan kimlikleri önekli; sayfadakiyle çakışmaz).
 * @param string $active   'login' | 'register'.
 * @param string $redirect Başarılı girişten sonra dönülecek adres (aynı site).
 */
function pm_auth_forms( string $ctx = 'page', string $active = 'login', string $redirect = '' ): void {
	$reg  = pm_registration_enabled();
	$p    = 'drawer' === $ctx ? 'pmd-' : '';
	$act  = $reg && 'register' === $active ? 'register' : 'login';
	$post = static fn( string $k ) => 'page' === $ctx && ! empty( $_POST[ $k ] ) && is_string( $_POST[ $k ] ) ? esc_attr( wp_unslash( $_POST[ $k ] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification, WordPress.Security.ValidatedSanitizedInput
	?>
	<div class="pm-auth" data-pm-c="auth" data-pm-eager data-active="<?php echo esc_attr( $act ); ?>">
		<?php if ( $reg ) : ?>
			<div class="pm-auth__tabs" role="tablist">
				<button type="button" role="tab" class="pm-auth__tab" id="<?php echo esc_attr( $p ); ?>tab-login" aria-controls="<?php echo esc_attr( $p ); ?>pane-login" aria-selected="<?php echo 'login' === $act ? 'true' : 'false'; ?>" data-tab="login"><?php echo esc_html( pm_txt( 'acc_login' ) ); ?></button>
				<button type="button" role="tab" class="pm-auth__tab" id="<?php echo esc_attr( $p ); ?>tab-register" aria-controls="<?php echo esc_attr( $p ); ?>pane-register" aria-selected="<?php echo 'register' === $act ? 'true' : 'false'; ?>" data-tab="register"><?php echo esc_html( pm_txt( 'acc_register' ) ); ?></button>
			</div>
		<?php endif; ?>
		<div class="pm-auth__msg" role="alert" hidden></div>

		<?php echo 'page' === $ctx && function_exists( 'pm_google_error_html' ) ? pm_google_error_html() : ''; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
		<div class="pm-auth__pane" id="<?php echo esc_attr( $p ); ?>pane-login" role="tabpanel" aria-labelledby="<?php echo esc_attr( $p ); ?>tab-login"<?php echo 'login' === $act ? '' : ' hidden'; ?>>
			<?php echo function_exists( 'pm_google_button' ) ? pm_google_button( $redirect ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
			<form class="woocommerce-form woocommerce-form-login login" method="post" action="<?php echo esc_url( wc_get_page_permalink( 'myaccount' ) ); ?>" novalidate>
				<?php do_action( 'woocommerce_login_form_start' ); ?>
				<p class="woocommerce-form-row form-row form-row-wide">
					<label for="<?php echo esc_attr( $p ); ?>username"><?php echo esc_html( pm_txt( 'acc_label_login' ) ); ?>&nbsp;<span class="required" aria-hidden="true">*</span></label>
					<input type="text" class="woocommerce-Input input-text" name="username" id="<?php echo esc_attr( $p ); ?>username" autocomplete="username" value="<?php echo $post( 'username' ); // phpcs:ignore WordPress.Security.EscapeOutput -- esc_attr ile. ?>" required aria-required="true" />
				</p>
				<p class="woocommerce-form-row form-row form-row-wide">
					<label for="<?php echo esc_attr( $p ); ?>password"><?php echo esc_html( pm_txt( 'acc_label_pass' ) ); ?>&nbsp;<span class="required" aria-hidden="true">*</span></label>
					<span class="pm-pass"><input class="woocommerce-Input input-text" type="password" name="password" id="<?php echo esc_attr( $p ); ?>password" autocomplete="current-password" required aria-required="true" /><button type="button" class="pm-pass__t" aria-label="<?php echo esc_attr( pm_txt( 'acc_pass_show' ) ); ?>" aria-pressed="false"><?php echo pm_icon( 'eye' ); // phpcs:ignore ?></button></span>
				</p>
				<?php do_action( 'woocommerce_login_form' ); ?>
				<div class="pm-auth__row">
					<label class="woocommerce-form__label-for-checkbox pm-check">
						<input class="woocommerce-form__input-checkbox" name="rememberme" type="checkbox" id="<?php echo esc_attr( $p ); ?>rememberme" value="forever" /> <span><?php echo esc_html( pm_txt( 'acc_remember' ) ); ?></span>
					</label>
					<a class="pm-auth__lost" href="<?php echo esc_url( wp_lostpassword_url() ); ?>"><?php echo esc_html( pm_txt( 'acc_lost' ) ); ?></a>
				</div>
				<?php wp_nonce_field( 'woocommerce-login', 'woocommerce-login-nonce' ); ?>
				<?php if ( $redirect ) : ?>
					<input type="hidden" name="redirect" value="<?php echo esc_url( $redirect ); ?>" />
				<?php endif; ?>
				<button type="submit" class="woocommerce-button button pm-btn pm-btn--primary pm-btn--block woocommerce-form-login__submit" name="login" value="Giriş yap"><?php echo esc_html( pm_txt( 'acc_login' ) ); ?></button>
				<?php do_action( 'woocommerce_login_form_end' ); ?>
			</form>
			<?php if ( $reg ) : ?>
				<p class="pm-auth__alt"><?php echo esc_html( pm_txt( 'acc_no_account' ) ); ?> <button type="button" data-tab="register"><?php echo esc_html( pm_txt( 'acc_register_now' ) ); ?></button></p>
			<?php endif; ?>
		</div>

		<?php if ( $reg ) : ?>
			<div class="pm-auth__pane" id="<?php echo esc_attr( $p ); ?>pane-register" role="tabpanel" aria-labelledby="<?php echo esc_attr( $p ); ?>tab-register"<?php echo 'register' === $act ? '' : ' hidden'; ?>>
				<?php echo function_exists( 'pm_google_button' ) ? pm_google_button( $redirect, true ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
				<form method="post" class="woocommerce-form woocommerce-form-register register" action="<?php echo esc_url( wc_get_page_permalink( 'myaccount' ) ); ?>" <?php do_action( 'woocommerce_register_form_tag' ); ?>>
					<?php do_action( 'woocommerce_register_form_start' ); ?>
					<?php if ( 'no' === get_option( 'woocommerce_registration_generate_username' ) ) : ?>
						<p class="woocommerce-form-row form-row form-row-wide">
							<label for="<?php echo esc_attr( $p ); ?>reg_username"><?php echo esc_html( pm_txt( 'acc_label_username' ) ); ?>&nbsp;<span class="required" aria-hidden="true">*</span></label>
							<input type="text" class="woocommerce-Input input-text" name="username" id="<?php echo esc_attr( $p ); ?>reg_username" autocomplete="username" value="<?php echo $post( 'username' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>" required aria-required="true" />
						</p>
					<?php endif; ?>
					<p class="woocommerce-form-row form-row form-row-wide">
						<label for="<?php echo esc_attr( $p ); ?>reg_email"><?php echo esc_html( pm_txt( 'acc_label_email' ) ); ?>&nbsp;<span class="required" aria-hidden="true">*</span></label>
						<input type="email" class="woocommerce-Input input-text" name="email" id="<?php echo esc_attr( $p ); ?>reg_email" autocomplete="email" value="<?php echo $post( 'email' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>" required aria-required="true" />
					</p>
					<?php if ( 'no' === get_option( 'woocommerce_registration_generate_password' ) ) : ?>
						<p class="woocommerce-form-row form-row form-row-wide">
							<label for="<?php echo esc_attr( $p ); ?>reg_password"><?php echo esc_html( pm_txt( 'acc_label_pass' ) ); ?>&nbsp;<span class="required" aria-hidden="true">*</span></label>
							<span class="pm-pass"><input type="password" class="woocommerce-Input input-text" name="password" id="<?php echo esc_attr( $p ); ?>reg_password" autocomplete="new-password" minlength="<?php echo (int) PM_PASS_MIN; ?>" placeholder="<?php echo esc_attr( pm_txt( 'acc_pass_min', array( 'adet' => PM_PASS_MIN ) ) ); ?>" required aria-required="true" /><button type="button" class="pm-pass__t" aria-label="<?php echo esc_attr( pm_txt( 'acc_pass_show' ) ); ?>" aria-pressed="false"><?php echo pm_icon( 'eye' ); // phpcs:ignore ?></button></span>
						</p>
					<?php else : ?>
						<?php if ( '' !== pm_txt( 'acc_pass_mail' ) ) : ?><p class="pm-auth__note"><?php echo esc_html( pm_txt( 'acc_pass_mail' ) ); ?></p><?php endif; ?>
					<?php endif; ?>
					<?php do_action( 'woocommerce_register_form' ); ?>
					<?php wp_nonce_field( 'woocommerce-register', 'woocommerce-register-nonce' ); ?>
					<?php if ( $redirect ) : ?>
						<input type="hidden" name="redirect" value="<?php echo esc_url( $redirect ); ?>" />
					<?php endif; ?>
					<button type="submit" class="woocommerce-Button woocommerce-button button pm-btn pm-btn--primary pm-btn--block woocommerce-form-register__submit" name="register" value="Üye ol"><?php echo esc_html( pm_txt( 'acc_register' ) ); ?></button>
					<?php do_action( 'woocommerce_register_form_end' ); ?>
				</form>
				<p class="pm-auth__alt"><?php echo esc_html( pm_txt( 'acc_have_account' ) ); ?> <button type="button" data-tab="login"><?php echo esc_html( pm_txt( 'acc_login' ) ); ?></button></p>
			</div>
		<?php endif; ?>
	</div>
	<?php
}

/*
 * Şifre: güç ölçer ve "İpucu: en az on iki karakter…" tavsiyesi kaldırılır; tek kural en az PM_PASS_MIN karakter
 * (üye olma, ödemede hesap açma, hesap bilgilerinde ve şifre sıfırlamada aynı).
 */
const PM_PASS_MIN = 6;

add_action( 'wp_enqueue_scripts', static fn() => wp_dequeue_script( 'wc-password-strength-meter' ), 100 );

/** Gönderilen şifre kısaysa hata ekler (boş şifre başka kontrollerin işi). */
function pm_pass_check( $errors, string $field ) {
	$pass = isset( $_POST[ $field ] ) && is_string( $_POST[ $field ] ) ? (string) wp_unslash( $_POST[ $field ] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification, WordPress.Security.ValidatedSanitizedInput -- yalnız uzunluk ölçülür.
	if ( '' !== $pass && mb_strlen( $pass ) < PM_PASS_MIN && $errors instanceof WP_Error ) {
		$errors->add( 'pm_pass_short', esc_html( pm_txt( 'acc_pass_short', array( 'adet' => PM_PASS_MIN ) ) ) );
	}
	return $errors;
}
add_filter( 'woocommerce_registration_errors', static fn( $e ) => pm_pass_check( pm_pass_check( $e, 'password' ), 'account_password' ), 9 );
add_action( 'woocommerce_save_account_details_errors', static fn( $e ) => pm_pass_check( $e, 'password_1' ) );
add_action( 'validate_password_reset', static fn( $e ) => pm_pass_check( $e, 'password_1' ) );

/** Üyelik avantajları paneli (ayarlardan; metinlerde {yer_tutucu} kullanılabilir). */
function pm_auth_benefits(): void {
	$items = (array) Settings::get( 'account.benefits', array() );
	if ( ! $items ) {
		return;
	}
	echo '<aside class="pm-auth-side"><h2 class="pm-auth-side__t">' . esc_html( Facts::text( (string) Settings::get( 'account.title', '' ) ) ) . '</h2><ul class="pm-auth-side__l">';
	foreach ( $items as $it ) {
		echo '<li>' . pm_icon( sanitize_key( $it['icon'] ?? 'check' ) ) . '<div><strong>' . esc_html( Facts::text( (string) ( $it['title'] ?? '' ) ) ) . '</strong><span>' . esc_html( Facts::text( (string) ( $it['text'] ?? '' ) ) ) . '</span></div></li>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</ul>';
	$tel = (string) Facts::get( 'telefon' );
	if ( $tel ) {
		echo '<p class="pm-auth-side__help">' . pm_icon( 'headset' ) . '<span>' . esc_html( pm_txt( 'acc_help' ) ) . ' <a href="tel:' . esc_attr( preg_replace( '/[^0-9+]/', '', $tel ) ) . '">' . esc_html( $tel ) . '</a></span></p>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</aside>';
}

/*
 * Üyelik sözleşmesi onayı: ayarda sözleşme sayfası seçiliyse kayıt formuna zorunlu onay kutusu, KVKK sayfası
 * seçiliyse aydınlatma bağlantısı eklenir (bilgilendirme; ayrı pazarlama izni İYS'ye tabidir, burada istenmez).
 */
add_action(
	'woocommerce_register_form',
	static function () {
		$terms = pm_account_page_link( 'terms_page', pm_txt( 'acc_terms_link' ) );
		$kvkk  = pm_account_page_link( 'kvkk_page', pm_txt( 'acc_kvkk_link' ) );
		if ( $terms ) {
			echo '<p class="form-row pm-auth__terms"><label class="pm-check"><input type="checkbox" name="pm_terms" value="1" required /> <span>' . pm_txt_html( 'acc_terms', array( 'sozlesme' => wp_kses_post( $terms ) ) ) . '</span></label></p>'; // phpcs:ignore WordPress.Security.EscapeOutput -- pm_txt_html ile.
		}
		$kvkk_txt = $kvkk ? pm_txt_html( 'acc_kvkk', array( 'kvkk' => wp_kses_post( $kvkk ) ) ) : '';
		if ( '' !== $kvkk_txt ) {
			echo '<p class="pm-auth__note">' . $kvkk_txt . '</p>'; // phpcs:ignore WordPress.Security.EscapeOutput -- pm_txt_html ile.
		}
	},
	15
);
// KVKK sayfası seçiliyse Woo'nun genel (çoğu sitede İngilizce kalan) gizlilik cümlesi yerine yukarıdaki satır yeter.
add_action(
	'woocommerce_register_form',
	static function () {
		if ( pm_account_page_link( 'kvkk_page', 'x' ) ) {
			remove_action( 'woocommerce_register_form', 'wc_registration_privacy_policy_text', 20 );
		}
	},
	1
);
add_filter(
	'woocommerce_registration_errors',
	static function ( $errors ) {
		// Yalnız Woo'nun hesap formu (nonce'u Woo doğrular); ödeme sayfasında hesap açma kendi sözleşme onayını kullanır.
		if ( isset( $_POST['woocommerce-register-nonce'] ) && pm_account_page_link( 'terms_page', 'x' ) && empty( $_POST['pm_terms'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$errors->add( 'pm_terms', esc_html( pm_txt( 'acc_terms_error' ) ) );
		}
		return $errors;
	}
);

/*
 * Çekmece formu: sayfa önbelleğinde bayat nonce olmasın diye çekmece ilk açıldığında sunucudan taze form gelir
 * (wc-ajax=pm_auth_form). Yanıt kişiye özel değildir ama nonce içerdiği için önbelleklenmez.
 */
add_action(
	'wc_ajax_pm_auth_form',
	static function () {
		nocache_headers();
		do_action( 'litespeed_control_set_nocache', 'pivomart auth form' );
		if ( is_user_logged_in() ) {
			wp_send_json( array( 'logged_in' => true ) );
		}
		$redirect = isset( $_GET['r'] ) ? wp_validate_redirect( esc_url_raw( wp_unslash( $_GET['r'] ) ), '' ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
		$tab      = isset( $_GET['tab'] ) && 'register' === $_GET['tab'] ? 'register' : 'login'; // phpcs:ignore WordPress.Security.NonceVerification
		ob_start();
		pm_auth_forms( 'drawer', $tab, $redirect );
		wp_send_json( array( 'html' => ob_get_clean() ) );
	}
);

/** Hesabım sayfası: ?kayit ile üye ol sekmesi açık gelir. */
function pm_auth_initial_tab(): string {
	// phpcs:ignore WordPress.Security.NonceVerification
	return isset( $_GET['kayit'] ) || isset( $_POST['register'] ) ? 'register' : 'login';
}

/*
 * Önbellekli sayfalardaki Woo formları için taze nonce (yalnız izin listesindeki form alanları).
 * Misafir nonce'u WooCommerce oturumuna bağlıdır; LiteSpeed'in sakladığı sayfadaki değer bu ziyaretçide geçersiz olabilir.
 */
add_action(
	'wc_ajax_pm_nonces',
	static function () {
		nocache_headers();
		do_action( 'litespeed_control_set_nocache', 'pivomart nonces' );
		$map = array(
			'woocommerce-order-tracking-nonce' => 'woocommerce-order_tracking',
			'woocommerce-login-nonce'          => 'woocommerce-login',
			'woocommerce-register-nonce'       => 'woocommerce-register',
		);
		$out = array();
		foreach ( $map as $field => $action ) {
			$out[ $field ] = wp_create_nonce( $action );
		}
		wp_send_json( $out );
	}
);

/*
 * Hesabım menüsü: indirilebilir ürün satılmıyorsa "İndirmeler" gizlenir; "Favorilerim" (tarayıcıdaki favoriler
 * sayfası) eklenir.
 */
add_filter(
	'woocommerce_account_menu_items',
	static function ( $items ) {
		if ( isset( $items['downloads'] ) && ! wc_get_customer_available_downloads( get_current_user_id() ) ) {
			unset( $items['downloads'] );
		}
		$wish = get_page_by_path( 'wishlist' );
		if ( $wish ) {
			$out = array();
			foreach ( $items as $k => $label ) {
				if ( 'customer-logout' === $k ) {
					$out['pm-wishlist'] = pm_txt( 'acc_menu_wishlist' );
				}
				$out[ $k ] = $label;
			}
			$items = $out;
		}
		return $items;
	}
);
// Favoriler sayfasında Hesabım menüsündeki "Favorilerim" etkin görünsün.
add_filter(
	'woocommerce_account_menu_item_classes',
	static function ( $classes, $endpoint ) {
		$wish = get_page_by_path( 'wishlist' );
		if ( 'pm-wishlist' === $endpoint && $wish && is_page( $wish->ID ) ) {
			$classes[] = 'is-active';
		}
		if ( 'dashboard' === $endpoint && $wish && is_page( $wish->ID ) ) {
			$classes = array_diff( $classes, array( 'is-active' ) );
		}
		return $classes;
	},
	10,
	2
);
add_filter(
	'woocommerce_get_endpoint_url',
	static function ( $url, $endpoint ) {
		if ( 'pm-wishlist' === $endpoint ) {
			$wish = get_page_by_path( 'wishlist' );
			return $wish ? get_permalink( $wish ) : $url;
		}
		return $url;
	},
	10,
	2
);

// Sipariş ayrıntısı (Hesabım + sipariş alındı): ürün adının yanında küçük görsel.
add_filter(
	'woocommerce_order_item_name',
	static function ( $name, $item ) {
		if ( ! ( is_account_page() || is_order_received_page() ) || ! $item instanceof WC_Order_Item_Product ) {
			return $name;
		}
		$p = $item->get_product();
		if ( ! $p || ! $p->get_image_id() ) {
			return $name;
		}
		return '<span class="pm-oi__img">' . $p->get_image( PM_IMG, array( 'loading' => 'lazy' ) ) . '</span><span class="pm-oi__n">' . $name . '</span>';
	},
	10,
	2
);
