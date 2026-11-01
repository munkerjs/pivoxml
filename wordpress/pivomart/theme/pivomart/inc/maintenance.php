<?php
/**
 * Bakım modu (Pivomart → Bakım modu). Ziyaretçiye 503 + Retry-After ile bekleme sayfası (arama motorları geçici kapanma
 * olarak görür, sıralama düşmez). Tema/mağaza yöneticisi siteyi normal görür (üst çubukta uyarı). REST, admin-ajax,
 * WooCommerce ödeme bildirimleri (wc-api) ve sipariş tamamlandı sayfası etkilenmez.
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

function pm_maintenance_on(): bool {
	return (bool) Settings::get( 'maintenance.enabled', false );
}

/** "GG.AA.YYYY SS:DD" (site saat diliminde) → zaman damgası; geçersiz/boş → 0. */
function pm_maintenance_until(): int {
	$v = trim( (string) Settings::get( 'maintenance.until', '' ) );
	if ( '' === $v ) {
		return 0;
	}
	foreach ( array( 'd.m.Y H:i', 'd.m.Y', 'Y-m-d H:i', 'Y-m-d\TH:i', 'Y-m-d' ) as $fmt ) {
		$d = DateTimeImmutable::createFromFormat( '!' . $fmt, $v, wp_timezone() );
		if ( $d ) {
			return $d->getTimestamp();
		}
	}
	return 0;
}

/**
 * Önizleme belirteci (PivoXML Mağaza Kurucu): bakım modundaki siteyi panelden göstermek için. Belirteç yalnız özetiyle
 * saklanır (pm_preview), süreli (varsayılan 1 sa). ?pm_preview=<belirteç> ile gelen istek — ve aynı tarayıcıda çerez
 * (SameSite=None; üçüncü taraf çerezine izin veren tarayıcılarda gezinme de çalışır) — bakım sayfasını aşar.
 */
function pm_preview_token_new( int $ttl = HOUR_IN_SECONDS ): string {
	$t = wp_generate_password( 32, false, false );
	update_option( 'pm_preview', array( 'h' => hash( 'sha256', $t ), 'exp' => time() + max( 300, min( $ttl, DAY_IN_SECONDS ) ) ), false );
	return $t;
}

function pm_preview_ok(): bool {
	$p = get_option( 'pm_preview' );
	if ( ! is_array( $p ) || empty( $p['h'] ) || (int) ( $p['exp'] ?? 0 ) < time() ) {
		return false;
	}
	$q = isset( $_GET['pm_preview'] ) ? sanitize_text_field( wp_unslash( $_GET['pm_preview'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$c = isset( $_COOKIE['pm_preview'] ) ? sanitize_text_field( wp_unslash( $_COOKIE['pm_preview'] ) ) : '';
	foreach ( array( $q, $c ) as $t ) {
		if ( '' !== $t && hash_equals( (string) $p['h'], hash( 'sha256', $t ) ) ) {
			if ( $t === $q && ! headers_sent() ) {
				setcookie( 'pm_preview', $t, array( 'expires' => (int) $p['exp'], 'path' => '/', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => is_ssl() ? 'None' : 'Lax' ) );
			}
			return true;
		}
	}
	return false;
}

add_action(
	'template_redirect',
	static function () {
		if ( ! pm_maintenance_on() || current_user_can( 'edit_theme_options' ) || current_user_can( 'manage_woocommerce' ) ) {
			return;
		}
		if ( pm_preview_ok() ) {
			do_action( 'litespeed_control_set_nocache', 'pivomart önizleme' );
			nocache_headers();
			header( 'X-Robots-Tag: noindex' );
			return;
		}
		if ( function_exists( 'is_wc_endpoint_url' ) && is_wc_endpoint_url( 'order-received' ) ) {
			return; // Bankadan dönen müşteri siparişini görsün.
		}
		$until = pm_maintenance_until();
		$retry = $until > time() ? $until - time() : HOUR_IN_SECONDS;
		do_action( 'litespeed_control_set_nocache', 'pivomart bakım modu' );
		nocache_headers();
		status_header( 503 );
		header( 'Retry-After: ' . (int) min( $retry, 7 * DAY_IN_SECONDS ) );
		header( 'X-Robots-Tag: noindex' );
		pm_maintenance_page( $until );
		exit;
	},
	0
);

// Yöneticiye üst çubukta hatırlatma.
add_action(
	'admin_bar_menu',
	static function ( WP_Admin_Bar $bar ) {
		if ( pm_maintenance_on() && current_user_can( 'edit_theme_options' ) ) {
			$bar->add_node(
				array(
					'id'    => 'pm-maintenance',
					'title' => '<span style="display:inline-block;padding:0 8px;border-radius:4px;background:#d63638;color:#fff;font-weight:600">Bakım modu açık</span>',
					'href'  => admin_url( 'admin.php?page=pivomart&tab=maintenance' ),
				)
			);
		}
	},
	100
);

/** Bekleme sayfası (kendi başına HTML; tema paketleri yüklenmez — hızlı ve bağımsız). */
function pm_maintenance_page( int $until ): void {
	$s       = (array) Settings::get( 'maintenance', array() );
	$accent  = ! empty( $s['accent'] ) ? (string) $s['accent'] : (string) Settings::get( 'tokens.primary', '#df352e' );
	$bg      = ! empty( $s['bg'] ) ? (string) $s['bg'] : '#0f172a';
	$img     = ! empty( $s['image'] ) ? (string) wp_get_attachment_image_url( (int) $s['image'], 'full' ) : '';
	$site    = get_bloginfo( 'name' );
	$tel     = ! empty( $s['contact'] ) ? (string) Facts::get( 'telefon' ) : '';
	$wa      = ! empty( $s['contact'] ) ? preg_replace( '/\D/', '', (string) Facts::get( 'whatsapp' ) ) : '';
	$mail    = ! empty( $s['contact'] ) ? (string) Facts::get( 'eposta' ) : '';
	$social  = ! empty( $s['social'] ) ? array_filter( (array) Settings::get( 'footer.props.social', array() ), static fn( $x ) => ! empty( $x['url']['url'] ) ) : array();
	$names   = array( 'brand-instagram' => 'Instagram', 'brand-facebook' => 'Facebook', 'brand-youtube' => 'YouTube', 'brand-x' => 'X', 'brand-linkedin' => 'LinkedIn', 'brand-whatsapp' => 'WhatsApp' );
	$logo_id = (int) get_theme_mod( 'custom_logo' ) ?: (int) Settings::get( 'brand.logo', 0 );
	$logo    = $logo_id ? wp_get_attachment_image( $logo_id, 'medium', false, array( 'class' => 'mt-logo', 'alt' => $site, 'loading' => 'eager', 'fetchpriority' => 'high' ) ) : '<span class="mt-name">' . esc_html( $site ) . '</span>';
	$t       = array(
		'd' => pm_txt( 'mt_days' ),
		'h' => pm_txt( 'mt_hours' ),
		'm' => pm_txt( 'mt_min' ),
		's' => pm_txt( 'mt_sec' ),
	);
	?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title><?php echo esc_html( (string) $s['title'] . ' — ' . $site ); ?></title>
<?php if ( has_site_icon() ) : ?><link rel="icon" href="<?php echo esc_url( get_site_icon_url( 64 ) ); ?>"><?php endif; ?>
<style>
:root { --mt-bg: <?php echo esc_html( $bg ); ?>; --mt-acc: <?php echo esc_html( $accent ); ?>; }
* { box-sizing: border-box; }
html, body { margin: 0; min-height: 100%; }
body { min-height: 100vh; display: grid; place-items: center; padding: 24px 16px; font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #fff; background: radial-gradient(1200px 600px at 15% 10%, color-mix(in srgb, var(--mt-acc) 35%, transparent), transparent 60%), radial-gradient(900px 500px at 90% 90%, color-mix(in srgb, var(--mt-acc) 22%, transparent), transparent 60%), var(--mt-bg); <?php echo $img ? 'background-image: linear-gradient(rgb(0 0 0 / 55%), rgb(0 0 0 / 70%)), url(' . esc_url( $img ) . '); background-size: cover; background-position: center;' : ''; ?> }
.mt { width: min(640px, 100%); text-align: center; }
.mt-card { padding: 40px 28px; border: 1px solid rgb(255 255 255 / 12%); border-radius: 24px; background: rgb(255 255 255 / 6%); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); box-shadow: 0 30px 80px rgb(0 0 0 / 35%); }
.mt-logo { display: block; box-sizing: content-box; max-width: 180px; max-height: 52px; width: auto; height: auto; margin: 0 auto 24px; padding: 12px 18px; border-radius: 16px; background: #fff; box-shadow: 0 8px 24px rgb(0 0 0 / 25%); }
.mt-name { display: block; margin-bottom: 20px; font-size: 22px; font-weight: 800; }
.mt-badge { display: inline-flex; align-items: center; gap: 8px; margin-bottom: 16px; padding: 6px 14px; border-radius: 999px; background: color-mix(in srgb, var(--mt-acc) 22%, transparent); color: #fff; font-size: 13px; font-weight: 600; letter-spacing: .02em; }
.mt-badge i { width: 8px; height: 8px; border-radius: 50%; background: var(--mt-acc); box-shadow: 0 0 0 0 var(--mt-acc); animation: mt-pulse 1.8s infinite; }
@keyframes mt-pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--mt-acc) 70%, transparent); } 70% { box-shadow: 0 0 0 10px transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
h1 { margin: 0 0 12px; font-size: clamp(26px, 5vw, 40px); line-height: 1.15; letter-spacing: -.01em; }
.mt-text { margin: 0 auto; max-width: 480px; font-size: 16px; line-height: 1.6; color: rgb(255 255 255 / 78%); }
.mt-count { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 28px auto 0; max-width: 440px; }
.mt-count div { padding: 14px 6px; border-radius: 16px; background: rgb(255 255 255 / 8%); border: 1px solid rgb(255 255 255 / 10%); }
.mt-count b { display: block; font-size: clamp(24px, 6vw, 34px); font-variant-numeric: tabular-nums; line-height: 1.1; }
.mt-count small { display: block; margin-top: 4px; font-size: 12px; color: rgb(255 255 255 / 65%); text-transform: uppercase; letter-spacing: .06em; }
.mt-contact { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 28px; }
.mt-contact a { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 18px; border-radius: 999px; background: rgb(255 255 255 / 10%); color: #fff; font-weight: 600; font-size: 14px; text-decoration: none; transition: background .15s; }
.mt-contact a:hover { background: rgb(255 255 255 / 18%); }
.mt-contact a.is-acc { background: var(--mt-acc); }
.mt-contact svg, .mt-social svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; }
.mt-social { display: flex; justify-content: center; gap: 10px; margin: 22px 0 0; padding: 0; list-style: none; }
.mt-social a { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: rgb(255 255 255 / 10%); color: #fff; }
.mt-social a:hover { background: var(--mt-acc); }
.mt-foot { margin-top: 20px; font-size: 13px; color: rgb(255 255 255 / 55%); }
@media (prefers-reduced-motion: reduce) { .mt-badge i { animation: none; } }
</style>
</head>
<body>
<main class="mt">
	<div class="mt-card">
		<?php echo $logo; // phpcs:ignore WordPress.Security.EscapeOutput -- wp_get_attachment_image / kaçışlı ad. ?>
		<span class="mt-badge"><i aria-hidden="true"></i><?php echo esc_html( pm_txt( 'mt_badge' ) ); ?></span>
		<h1><?php echo esc_html( (string) $s['title'] ); ?></h1>
		<?php if ( ! empty( $s['text'] ) ) : ?><p class="mt-text"><?php echo nl2br( esc_html( (string) $s['text'] ) ); // phpcs:ignore WordPress.Security.EscapeOutput ?></p><?php endif; ?>
		<?php if ( $until > time() ) : ?>
			<div class="mt-count" data-until="<?php echo (int) $until; ?>" role="timer" aria-live="off">
				<div><b data-k="d">0</b><small><?php echo esc_html( $t['d'] ); ?></small></div>
				<div><b data-k="h">0</b><small><?php echo esc_html( $t['h'] ); ?></small></div>
				<div><b data-k="m">0</b><small><?php echo esc_html( $t['m'] ); ?></small></div>
				<div><b data-k="s">0</b><small><?php echo esc_html( $t['s'] ); ?></small></div>
			</div>
		<?php endif; ?>
		<?php if ( $tel || $wa || $mail ) : ?>
			<div class="mt-contact">
				<?php if ( $wa ) : ?><a class="is-acc" href="<?php echo esc_url( 'https://wa.me/' . $wa ); ?>" target="_blank" rel="noopener"><?php echo pm_icon( 'brand-whatsapp', '' ); // phpcs:ignore ?>WhatsApp</a><?php endif; ?>
				<?php if ( $tel ) : ?><a href="<?php echo esc_url( 'tel:' . preg_replace( '/[^0-9+]/', '', $tel ) ); ?>"><?php echo pm_icon( 'phone', '' ); // phpcs:ignore ?><?php echo esc_html( $tel ); ?></a><?php endif; ?>
				<?php if ( $mail ) : ?><a href="<?php echo esc_url( 'mailto:' . $mail ); ?>"><?php echo pm_icon( 'mail', '' ); // phpcs:ignore ?><?php echo esc_html( $mail ); ?></a><?php endif; ?>
			</div>
		<?php endif; ?>
		<?php if ( $social ) : ?>
			<ul class="mt-social">
				<?php foreach ( $social as $x ) : ?>
					<li><a href="<?php echo esc_url( $x['url']['url'] ); ?>" target="_blank" rel="noopener" aria-label="<?php echo esc_attr( $names[ $x['icon'] ] ?? $x['icon'] ); ?>"><?php echo pm_icon( (string) $x['icon'], '' ); // phpcs:ignore ?></a></li>
				<?php endforeach; ?>
			</ul>
		<?php endif; ?>
	</div>
	<p class="mt-foot">© <?php echo esc_html( wp_date( 'Y' ) . ' ' . ( Facts::get( 'unvan' ) ?: $site ) ); ?></p>
</main>
<?php if ( $until > time() ) : ?>
<script>
(function () {
	var box = document.querySelector('.mt-count'); if (!box) return;
	var end = Number(box.getAttribute('data-until')) * 1000, el = {};
	box.querySelectorAll('[data-k]').forEach(function (b) { el[b.getAttribute('data-k')] = b; });
	var pad = function (n) { return n < 10 ? '0' + n : String(n); };
	var tick = function () {
		var s = Math.max(0, Math.floor((end - Date.now()) / 1000));
		el.d.textContent = Math.floor(s / 86400); el.h.textContent = pad(Math.floor(s % 86400 / 3600)); el.m.textContent = pad(Math.floor(s % 3600 / 60)); el.s.textContent = pad(s % 60);
		if (s === 0) { clearInterval(iv); setTimeout(function () { location.reload(); }, 15000); }
	};
	var iv = setInterval(tick, 1000); tick();
})();
</script>
<?php endif; ?>
</body>
</html>
	<?php
}
