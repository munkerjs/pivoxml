<?php
/**
 * Bakım modu (Mağaza Kurucu kurulum sırasında açar, "Siteyi aç" kapatır). Ziyaretçiye 503 + Retry-After ile sade bekleme
 * sayfası (arama motorları geçici kapanma sayar). Yönetici siteyi normal görür. REST, admin-ajax ve wp-cron etkilenmez.
 *
 * Önizleme: pa_preview_token_new() süreli belirteç üretir (yalnız özeti saklanır); ?pa_preview=<belirteç> ile gelen
 * istek — ve aynı tarayıcıda çerez — bakım sayfasını aşar. Eklentinin `POST /pivoaffiliate/preview` ucu bunu çağırır.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

function pa_maintenance_on(): bool {
	return (bool) pa_opt( 'maintenance.enabled', false );
}

function pa_preview_token_new( int $ttl = HOUR_IN_SECONDS ): string {
	$t = wp_generate_password( 32, false, false );
	update_option( 'pa_preview', array( 'h' => hash( 'sha256', $t ), 'exp' => time() + max( 300, min( $ttl, DAY_IN_SECONDS ) ) ), false );
	return $t;
}

function pa_preview_ok(): bool {
	$p = get_option( 'pa_preview' );
	if ( ! is_array( $p ) || empty( $p['h'] ) || (int) ( $p['exp'] ?? 0 ) < time() ) {
		return false;
	}
	$q = isset( $_GET['pa_preview'] ) ? sanitize_text_field( wp_unslash( $_GET['pa_preview'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$c = isset( $_COOKIE['pa_preview'] ) ? sanitize_text_field( wp_unslash( $_COOKIE['pa_preview'] ) ) : '';
	foreach ( array( $q, $c ) as $t ) {
		if ( '' !== $t && hash_equals( (string) $p['h'], hash( 'sha256', $t ) ) ) {
			if ( $t === $q && ! headers_sent() ) {
				setcookie( 'pa_preview', $t, array( 'expires' => (int) $p['exp'], 'path' => '/', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => is_ssl() ? 'None' : 'Lax' ) );
			}
			return true;
		}
	}
	return false;
}

add_action(
	'template_redirect',
	static function () {
		if ( ! pa_maintenance_on() || current_user_can( 'edit_theme_options' ) ) {
			return;
		}
		do_action( 'litespeed_control_set_nocache', 'pivoaffiliate bakım modu' );
		nocache_headers();
		header( 'X-Robots-Tag: noindex' );
		if ( pa_preview_ok() ) {
			return;
		}
		status_header( 503 );
		header( 'Retry-After: 3600' );
		pa_maintenance_page();
		exit;
	},
	0
);

add_action(
	'admin_bar_menu',
	static function ( WP_Admin_Bar $bar ) {
		if ( pa_maintenance_on() && current_user_can( 'edit_theme_options' ) ) {
			$bar->add_node(
				array(
					'id'    => 'pa-maintenance',
					'title' => '<span style="display:inline-block;padding:0 8px;border-radius:4px;background:#d63638;color:#fff;font-weight:600">Bakım modu açık</span>',
					'href'  => admin_url( 'themes.php?page=pivoaffiliate' ),
				)
			);
		}
	},
	100
);

/** Kendi başına HTML (tema paketi yüklenmez — hızlı ve bağımsız). */
function pa_maintenance_page(): void {
	$site  = get_bloginfo( 'name' );
	$title = (string) pa_opt( 'maintenance.title', '' );
	$text  = (string) pa_opt( 'maintenance.text', '' );
	$title = '' !== $title ? $title : pa_t( 'mt_title' );
	$text  = '' !== $text ? $text : pa_t( 'mt_text' );
	$acc   = pa_color( pa_opt( 'tokens.primary', '' ) ) ?? '#2c428b';
	$logo  = (int) get_theme_mod( 'custom_logo' );
	?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title><?php echo esc_html( $title . ' — ' . $site ); ?></title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2433;background:#f5f6f8}
.m{width:min(560px,100%);padding:40px 28px;border-radius:20px;background:#fff;box-shadow:0 20px 60px rgb(16 24 40/12%);text-align:center;border-top:6px solid <?php echo esc_html( $acc ); ?>}
.m img{max-width:180px;max-height:56px;width:auto;height:auto;margin:0 auto 20px;display:block}.m b{display:block;font-size:20px;margin-bottom:16px}
h1{margin:0 0 12px;font-size:clamp(24px,5vw,34px);line-height:1.2}p{margin:0;line-height:1.6;color:#5b6475}
</style>
</head>
<body>
<main class="m">
	<?php
	if ( $logo ) {
		echo wp_get_attachment_image( $logo, 'medium', false, array( 'alt' => $site ) );
	} else {
		echo '<b>' . esc_html( $site ) . '</b>';
	}
	?>
	<h1><?php echo esc_html( $title ); ?></h1>
	<p><?php echo nl2br( esc_html( $text ) ); // phpcs:ignore WordPress.Security.EscapeOutput ?></p>
</main>
</body>
</html>
	<?php
}
