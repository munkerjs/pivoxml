<?php
/**
 * Pivomart → Metinler: sitede görünen tüm sabit metinler (inc/texts/*.php).
 * Yalnız varsayılandan farklı olanlar kaydedilir (varsayılan güncellenirse değiştirilmemiş metinler de güncellenir).
 *
 * @package Pivomart
 */

use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

add_action(
	'admin_menu',
	static function () {
		add_submenu_page( 'pivomart', 'Metinler', 'Metinler', 'edit_theme_options', 'pm-texts', 'pm_texts_page' );
	},
	23
);

function pm_texts_page(): void {
	if ( ! current_user_can( 'edit_theme_options' ) ) {
		return;
	}
	$groups = array();
	foreach ( pm_texts() as $k => $d ) {
		$groups[ $d['g'] ][ $k ] = $d;
	}
	ksort( $groups, SORT_LOCALE_STRING );
	$own = (array) Settings::get( 'texts', array() );
	$msg = isset( $_GET['pm_msg'] ) ? sanitize_key( wp_unslash( $_GET['pm_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	?>
	<div class="wrap pm-texts">
		<h1>Metinler</h1>
		<?php if ( 'ok' === $msg ) : ?><div class="notice notice-success is-dismissible"><p>Kaydedildi. Sitedeki tüm sayfalar güncellendi.</p></div><?php endif; ?>
		<p class="description" style="max-width:860px;font-size:14px">Sitede müşterinin gördüğü sabit metinler. <b>{kalan}</b>, <b>{ucretsiz_kargo_esigi}</b> gibi süslü parantezli yerler otomatik dolar; silmeyin. Bir metni tamamen <b>boş bırakırsanız o yazı sitede gösterilmez</b>. Değiştirdiğiniz metinler mavi çizgiyle işaretlenir; "Varsayılan" düğmesi ilk haline döndürür.</p>
		<p><input type="search" id="pm-texts-q" class="regular-text" placeholder="Metinlerde ara… (ör. kargo, sepet, stok)"> <span id="pm-texts-n" class="description"></span></p>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="pm_texts_save">
			<?php wp_nonce_field( 'pm_texts_save' ); ?>
			<?php foreach ( $groups as $g => $items ) : ?>
				<details class="pm-tg" open>
					<summary><?php echo esc_html( $g ); ?> <span class="count">(<?php echo count( $items ); ?>)</span></summary>
					<div class="pm-tg__in">
						<?php foreach ( $items as $k => $d ) : ?>
							<?php
							$val = array_key_exists( $k, $own ) && is_string( $own[ $k ] ) ? $own[ $k ] : $d['d'];
							$chg = array_key_exists( $k, $own ) && $own[ $k ] !== $d['d'];
							?>
							<div class="pm-tr<?php echo $chg ? ' is-changed' : ''; ?>" data-q="<?php echo esc_attr( mb_strtolower( $g . ' ' . $d['l'] . ' ' . $val . ' ' . $d['d'] ) ); ?>">
								<label for="pmt-<?php echo esc_attr( $k ); ?>"><?php echo esc_html( $d['l'] ); ?></label>
								<?php if ( ! empty( $d['area'] ) ) : ?>
									<textarea id="pmt-<?php echo esc_attr( $k ); ?>" name="t[<?php echo esc_attr( $k ); ?>]" rows="3" class="large-text"><?php echo esc_textarea( $val ); ?></textarea>
								<?php else : ?>
									<input type="text" id="pmt-<?php echo esc_attr( $k ); ?>" name="t[<?php echo esc_attr( $k ); ?>]" value="<?php echo esc_attr( $val ); ?>" class="large-text">
								<?php endif; ?>
								<button type="button" class="button-link pm-tr__reset" data-def="<?php echo esc_attr( $d['d'] ); ?>"<?php echo $chg ? '' : ' hidden'; ?>>Varsayılan</button>
							</div>
						<?php endforeach; ?>
					</div>
				</details>
			<?php endforeach; ?>
			<p class="submit pm-texts__bar"><button class="button button-primary button-large">Metinleri kaydet</button></p>
		</form>
	</div>
	<style>
	.pm-tg{background:#fff;border:1px solid #dcdcde;border-radius:8px;margin:0 0 12px;max-width:1100px}
	.pm-tg>summary{cursor:pointer;padding:12px 16px;font-weight:600;font-size:14px}
	.pm-tg .count{color:#646970;font-weight:400}
	.pm-tg__in{padding:0 16px 8px}
	.pm-tr[hidden],.pm-tg[hidden]{display:none}.pm-tr{display:grid;grid-template-columns:300px 1fr auto;gap:12px;align-items:center;padding:8px 0 8px 10px;border-top:1px solid #f0f0f1;border-left:3px solid transparent}
	.pm-tr.is-changed{border-left-color:#2271b1}
	.pm-tr label{font-size:13px;color:#3c434a}
	.pm-tr__reset{white-space:nowrap}
	.pm-texts__bar{position:sticky;bottom:0;background:#f0f0f1;padding:12px 0;margin:0}
	@media (max-width:782px){.pm-tr{grid-template-columns:1fr}}
	</style>
	<script>
	(function(){
		var q=document.getElementById('pm-texts-q'),n=document.getElementById('pm-texts-n');
		q.addEventListener('input',function(){var v=q.value.trim().toLocaleLowerCase('tr'),c=0;document.querySelectorAll('.pm-tr').forEach(function(r){var ok=!v||r.getAttribute('data-q').indexOf(v)>-1;r.hidden=!ok;if(ok)c++;});document.querySelectorAll('.pm-tg').forEach(function(g){var any=g.querySelector('.pm-tr:not([hidden])');g.hidden=!any;if(v&&any)g.open=true;});n.textContent=v?c+' metin':'';});
		document.addEventListener('click',function(e){var b=e.target.closest('.pm-tr__reset');if(!b)return;var f=b.parentNode.querySelector('input,textarea');f.value=b.getAttribute('data-def');b.hidden=true;b.parentNode.classList.remove('is-changed');});
		document.addEventListener('input',function(e){var r=e.target.closest('.pm-tr');if(!r)return;var b=r.querySelector('.pm-tr__reset');var ch=e.target.value!==b.getAttribute('data-def');b.hidden=!ch;r.classList.toggle('is-changed',ch);});
	})();
	</script>
	<?php
}

add_action(
	'admin_post_pm_texts_save',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_texts_save' );
		$in   = (array) wp_unslash( $_POST['t'] ?? array() ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- aşağıda tek tek.
		$keep = array();
		foreach ( pm_texts() as $k => $d ) {
			if ( ! array_key_exists( $k, $in ) ) {
				continue;
			}
			$v = ! empty( $d['area'] ) ? sanitize_textarea_field( str_replace( "\r\n", "\n", (string) $in[ $k ] ) ) : sanitize_text_field( (string) $in[ $k ] ); // Tarayıcı satır sonunu \r\n gönderir; varsayılanla aynıysa kaydedilmez.
			if ( $v !== $d['d'] ) {
				$keep[ $k ] = $v; // Yalnız değiştirilenler (boş = gizle).
			}
		}
		$all          = (array) get_option( Settings::OPTION, array() );
		$all['texts'] = $keep;
		Settings::save( $all );
		\Pivomart\Cache::bump( 'settings' );
		do_action( 'litespeed_purge_all' );
		wp_safe_redirect( admin_url( 'admin.php?page=pm-texts&pm_msg=ok' ) );
		exit;
	}
);
