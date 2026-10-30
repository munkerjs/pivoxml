<?php
/**
 * Pivomart → Demo Kurulum ekranı.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'admin_menu',
	static function () {
		add_submenu_page( 'pivomart', 'Demo Kurulum', 'Demo Kurulum', 'edit_theme_options', 'pm-demos', 'pm_demos_page' );
	},
	22
);

function pm_demos_page(): void {
	if ( ! current_user_can( 'edit_theme_options' ) ) {
		return;
	}
	$demos  = pm_demos();
	$cur    = (string) get_option( 'pm_demo_current', '' );
	$backup = get_option( 'pm_demo_backup' );
	$msg    = isset( $_GET['pm_msg'] ) ? sanitize_key( wp_unslash( $_GET['pm_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	?>
	<div class="wrap pm-demos">
		<h1>Demo Kurulum</h1>
		<?php if ( 'ok' === $msg ) : ?><div class="notice notice-success is-dismissible"><p>Demo kuruldu. <a href="<?php echo esc_url( home_url( '/' ) ); ?>" target="_blank" rel="noopener">Siteyi görüntüle</a></p></div><?php endif; ?>
		<?php if ( 'undo' === $msg ) : ?><div class="notice notice-success is-dismissible"><p>Önceki tasarıma geri dönüldü.</p></div><?php endif; ?>
		<?php if ( 'err' === $msg ) : ?><div class="notice notice-error is-dismissible"><p>İşlem yapılamadı.</p></div><?php endif; ?>
		<p class="description" style="max-width:820px;font-size:14px">Bir demo yalnız tasarımı kurar: renkler, köşeler, header/kart/footer stilleri, kategori sayfası düzeni, anasayfa ve footer düzeni. Anasayfa vitrinleri ve footer'daki kategoriler bu sitenin en çok ürünlü kategorilerinden, sözleşme bağlantıları sitedeki sayfalardan otomatik dolar. <b>Mağaza bilgileri, ölçüm kodları, ödeme, üyelik, bildirim ayarları ve logo değişmez.</b> Kurulumdan önce mevcut tasarım yedeklenir.</p>
		<?php if ( is_array( $backup ) ) : ?>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:12px 0 4px">
				<input type="hidden" name="action" value="pm_demo_undo"><?php wp_nonce_field( 'pm_demo_undo' ); ?>
				<button class="button" onclick="return confirm('Son demo kurulumundan önceki tasarıma dönülsün mü?')">Geri al: <?php echo esc_html( wp_date( 'd.m.Y H:i', (int) $backup['time'] ) ); ?> kurulumundan önceki hale dön</button>
			</form>
		<?php endif; ?>
		<div class="pm-demos__grid">
			<?php foreach ( $demos as $d ) : ?>
				<?php
				$t  = $d['tokens'];
				$pr = esc_attr( (string) ( $t['primary'] ?? '#df352e' ) );
				$se = esc_attr( (string) ( $t['secondary'] ?? '#2c428b' ) );
				$s2 = esc_attr( (string) ( $t['surface2'] ?? '#f5f6f8' ) );
				$tx = esc_attr( (string) ( $t['text'] ?? '#242424' ) );
				$r  = (int) ( $t['radius'] ?? 10 );
				$rl = (int) ( $t['radius_lg'] ?? 16 );
				$card_border = 'bordered' === $d['card'] ? 'border:1px solid #e2e8f0;box-shadow:none' : ( 'minimal' === $d['card'] ? 'box-shadow:none;background:transparent' : 'box-shadow:0 2px 8px rgba(16,24,40,.08)' );
				?>
				<div class="pm-demo<?php echo $cur === $d['id'] ? ' is-current' : ''; ?>">
					<div class="pm-demo__prev" aria-hidden="true" style="background:<?php echo $s2; ?>">
						<div style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:#fff;border-bottom:1px solid #e6e8ec">
							<span style="width:42px;height:10px;border-radius:3px;background:<?php echo $tx; ?>"></span>
							<span style="flex:1;height:16px;border:2px solid <?php echo $pr; ?>;border-radius:<?php echo (int) min( $r, 10 ); ?>px;background:#fff"></span>
							<span style="width:34px;height:16px;border-radius:<?php echo (int) min( $r, 10 ); ?>px;background:<?php echo 'two-row' === $d['header'] ? $pr : $se; ?>"></span>
						</div>
						<div style="margin:10px;height:58px;border-radius:<?php echo (int) min( $rl, 18 ); ?>px;background:<?php echo 'elektronik' === $d['id'] ? $se : $pr; ?>;display:flex;align-items:center;padding:0 14px">
							<span style="display:block;width:46%;height:9px;border-radius:3px;background:rgba(255,255,255,.9)"></span>
						</div>
						<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0 10px 10px">
							<?php for ( $i = 0; $i < 4; $i++ ) : ?>
								<span style="display:block;padding:6px;border-radius:<?php echo (int) min( $rl, 18 ); ?>px;background:#fff;<?php echo $card_border; // phpcs:ignore WordPress.Security.EscapeOutput -- sabit. ?>"><span style="display:block;height:30px;border-radius:<?php echo (int) min( $r, 10 ); ?>px;background:#eef0f3"></span><span style="display:block;height:5px;margin-top:6px;width:80%;background:#d5d8de;border-radius:2px"></span><span style="display:block;height:6px;margin-top:5px;width:45%;background:<?php echo $pr; ?>;border-radius:2px"></span></span>
							<?php endfor; ?>
						</div>
					</div>
					<div class="pm-demo__body">
						<h2><?php echo esc_html( $d['title'] ); ?><?php echo $cur === $d['id'] ? ' <span class="pm-demo__tag">Kurulu</span>' : ''; ?></h2>
						<p><?php echo esc_html( $d['text'] ); ?></p>
						<p class="pm-demo__sw"><?php foreach ( array( 'primary', 'secondary', 'surface2', 'text' ) as $k ) : ?><span title="<?php echo esc_attr( $k ); ?>" style="background:<?php echo esc_attr( (string) ( $t[ $k ] ?? '#fff' ) ); ?>"></span><?php endforeach; ?></p>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
							<input type="hidden" name="action" value="pm_demo_apply"><input type="hidden" name="demo" value="<?php echo esc_attr( $d['id'] ); ?>">
							<?php wp_nonce_field( 'pm_demo_apply' ); ?>
							<p class="pm-demo__parts">
								<label><input type="checkbox" name="parts[]" value="design" checked> Renkler ve stiller</label>
								<label><input type="checkbox" name="parts[]" value="home" checked> Anasayfa düzeni</label>
								<label><input type="checkbox" name="parts[]" value="footer" checked> Footer düzeni</label>
							</p>
							<button class="button button-primary" onclick="return confirm('<?php echo esc_js( $d['title'] ); ?> demosu kurulsun mu? Mevcut tasarım yedeklenir, Geri al ile dönebilirsiniz.')">Bu demoyu kur</button>
						</form>
					</div>
				</div>
			<?php endforeach; ?>
		</div>
	</div>
	<style>
	.pm-demos__grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px;margin-top:16px;max-width:1400px}
	.pm-demo{background:#fff;border:1px solid #dcdcde;border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
	.pm-demo.is-current{border-color:#2271b1;box-shadow:0 0 0 1px #2271b1}
	.pm-demo__prev{border-bottom:1px solid #dcdcde}
	.pm-demo__body{padding:14px 16px 16px;display:flex;flex-direction:column;flex:1}
	.pm-demo__body h2{margin:0 0 6px;font-size:16px}
	.pm-demo__body p{margin:0 0 10px;color:#50575e}
	.pm-demo__body form{margin-top:auto}
	.pm-demo__tag{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:10px;background:#2271b1;color:#fff;font-size:11px;vertical-align:middle}
	.pm-demo__sw span{display:inline-block;width:22px;height:22px;margin-right:4px;border-radius:50%;border:1px solid rgba(0,0,0,.12)}
	.pm-demo__parts{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px}
	</style>
	<?php
}

add_action(
	'admin_post_pm_demo_apply',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_demo_apply' );
		$parts = array_values( array_intersect( array_map( 'sanitize_key', (array) wp_unslash( $_POST['parts'] ?? array() ) ), array( 'design', 'home', 'footer' ) ) );
		$err   = $parts ? pm_demo_apply( sanitize_key( wp_unslash( $_POST['demo'] ?? '' ) ), $parts ) : 'Hiçbir bölüm seçilmedi.';
		wp_safe_redirect( admin_url( 'admin.php?page=pm-demos&pm_msg=' . ( '' === $err ? 'ok' : 'err' ) ) );
		exit;
	}
);

add_action(
	'admin_post_pm_demo_undo',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_demo_undo' );
		$err = pm_demo_undo();
		wp_safe_redirect( admin_url( 'admin.php?page=pm-demos&pm_msg=' . ( '' === $err ? 'undo' : 'err' ) ) );
		exit;
	}
);
