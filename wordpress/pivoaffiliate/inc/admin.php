<?php
/**
 * Yönetim: Görünüm → PivoAffiliate. Form şemadan üretilir (inc/core/settings.php); kayıt pa_settings_update ile
 * (aynı doğrulama). Metinler sekmesi dil paketindeki her anahtarı gösterir; boş bırakılan = seçili dilin varsayılanı.
 * Yetki: edit_theme_options + nonce.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'admin_menu',
	static function () {
		add_theme_page( 'PivoAffiliate', 'PivoAffiliate', 'edit_theme_options', 'pivoaffiliate', 'pa_admin_page' );
	}
);

add_action(
	'admin_post_pa_save',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.', 403 );
		}
		check_admin_referer( 'pa_save' );
		$tab    = sanitize_key( wp_unslash( $_POST['tab'] ?? 'general' ) );
		$raw    = isset( $_POST['pa'] ) && is_array( $_POST['pa'] ) ? wp_unslash( $_POST['pa'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- pa_settings_apply temizler.
		$values = array();
		if ( 'texts' === $tab ) {
			foreach ( pa_text_keys() as $k ) {
				$values[ 'texts.' . $k ] = (string) ( $raw['texts'][ $k ] ?? '' );
			}
		} elseif ( 'backup' === $tab ) {
			// İçe aktarma: panelin indirdiği dosyanın içeriği ({type, values}) ya da düz { yol: değer }.
			$json = json_decode( (string) ( $raw['import'] ?? '' ), true );
			$in   = is_array( $json ) ? ( isset( $json['values'] ) && is_array( $json['values'] ) ? $json['values'] : $json ) : array();
			$ok   = pa_settings_fields();
			foreach ( $in as $path => $v ) {
				$path = (string) $path;
				$f    = $ok[ $path ] ?? null;
				if ( ( $f && 'stamp' !== $f['type'] && ( 'code' !== $f['type'] || current_user_can( 'unfiltered_html' ) ) ) || ( str_starts_with( $path, 'texts.' ) && in_array( substr( $path, 6 ), pa_text_keys(), true ) ) ) {
					$values[ $path ] = $v;
				}
			}
		} else {
			$schema = pa_settings_schema();
			foreach ( ( $schema[ $tab ]['fields'] ?? array() ) as $f ) {
				if ( 'stamp' === $f['type'] || ( 'code' === $f['type'] && ! current_user_can( 'unfiltered_html' ) ) ) {
					continue; // kod alanlarını yalnız unfiltered_html yetkisi olan yazabilir
				}
				$key = str_replace( '.', '__', $f['path'] );
				// İşaretsiz onay kutusu gönderilmez → false.
				$values[ $f['path'] ] = 'toggle' === $f['type'] ? ! empty( $raw[ $key ] ) : (string) ( $raw[ $key ] ?? '' );
			}
			if ( 'cache' === $tab && ! empty( $_POST['pa_flush'] ) ) {
				$values['cache.flush'] = time();
			}
		}
		$r    = pa_settings_update( $values );
		$args = array( 'page' => 'pivoaffiliate', 'tab' => $tab, 'pa_msg' => is_wp_error( $r ) ? 'err' : 'ok' );
		if ( is_wp_error( $r ) ) {
			set_transient( 'pa_admin_err_' . get_current_user_id(), $r->get_error_message(), 60 );
		}
		wp_safe_redirect( add_query_arg( $args, admin_url( 'themes.php' ) ) );
		exit;
	}
);

function pa_admin_page(): void {
	$schema = pa_settings_schema();
	$tabs   = array_map( static fn( $s ) => $s['title'], $schema );
	$tab    = sanitize_key( wp_unslash( $_GET['tab'] ?? 'general' ) ); // phpcs:ignore WordPress.Security.NonceVerification
	$tab    = isset( $tabs[ $tab ] ) ? $tab : 'general';
	$msg    = sanitize_key( wp_unslash( $_GET['pa_msg'] ?? '' ) ); // phpcs:ignore WordPress.Security.NonceVerification
	?>
	<div class="wrap">
		<h1>PivoAffiliate</h1>
		<p>Affiliate inceleme teması. Ürün içerikleri (karar, artı/eksi, teknik özellikler, SSS) PivoXML'den gelir; burada görünüm ve metinler ayarlanır.</p>
		<?php if ( 'ok' === $msg ) : ?>
			<div class="notice notice-success is-dismissible"><p>Kaydedildi.</p></div>
		<?php elseif ( 'err' === $msg ) : ?>
			<div class="notice notice-error"><p><?php echo esc_html( (string) get_transient( 'pa_admin_err_' . get_current_user_id() ) ); ?></p></div>
		<?php endif; ?>
		<nav class="nav-tab-wrapper">
			<?php foreach ( $tabs as $id => $title ) : ?>
				<a class="nav-tab<?php echo $id === $tab ? ' nav-tab-active' : ''; ?>" href="<?php echo esc_url( add_query_arg( array( 'page' => 'pivoaffiliate', 'tab' => $id ), admin_url( 'themes.php' ) ) ); ?>"><?php echo esc_html( $title ); ?></a>
			<?php endforeach; ?>
		</nav>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="pa_save">
			<input type="hidden" name="tab" value="<?php echo esc_attr( $tab ); ?>">
			<?php wp_nonce_field( 'pa_save' ); ?>
			<table class="form-table" role="presentation">
				<?php
				if ( ! empty( $schema[ $tab ]['description'] ) ) {
					echo '<tr><td colspan="2"><p class="description">' . esc_html( $schema[ $tab ]['description'] ) . '</p></td></tr>';
				}
				if ( 'backup' === $tab ) {
					$exp = array( 'type' => 'pivoaffiliate-settings', 'version' => PA_VERSION, 'exported_at' => gmdate( 'c' ), 'values' => array() );
					foreach ( pa_settings_fields() as $path => $f ) {
						if ( 'stamp' !== $f['type'] ) {
							$exp['values'][ $path ] = pa_opt( $path );
						}
					}
					foreach ( (array) pa_opt( 'texts', array() ) as $k => $t ) {
						$exp['values'][ 'texts.' . $k ] = $t;
					}
					echo '<tr><th scope="row">Dışa aktar</th><td><textarea class="large-text code" rows="8" readonly onclick="this.select()">' . esc_textarea( (string) wp_json_encode( $exp, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) ) . '</textarea><p class="description">Bu metni kopyalayıp başka bir PivoAffiliate sitesinde "İçe aktar" alanına yapıştırın.</p></td></tr>';
					echo '<tr><th scope="row"><label for="pa-import">İçe aktar</label></th><td><textarea class="large-text code" rows="8" id="pa-import" name="pa[import]" placeholder="{ &quot;type&quot;: &quot;pivoaffiliate-settings&quot;, &quot;values&quot;: { … } }"></textarea></td></tr>';
				} elseif ( 'texts' === $tab ) {
					$def = pa_texts_resolve( pa_lang_pack( pa_lang() ), pa_lang_pack( 'en' ), array() );
					$own = (array) pa_opt( 'texts', array() );
					echo '<tr><td colspan="2"><p class="description">Boş bırakılan metin seçili dilin varsayılanını kullanır. {platform}, {platform_dan}, {platform_da}, {tarih}, {sayi} gibi yer tutucuları koruyun.</p></td></tr>';
					foreach ( $def as $k => $d ) {
						echo '<tr><th scope="row"><label for="pa-t-' . esc_attr( $k ) . '"><code>' . esc_html( $k ) . '</code></label></th><td>'
							. '<input class="large-text" id="pa-t-' . esc_attr( $k ) . '" name="pa[texts][' . esc_attr( $k ) . ']" value="' . esc_attr( (string) ( $own[ $k ] ?? '' ) ) . '" placeholder="' . esc_attr( $d ) . '"></td></tr>';
					}
				} else {
					foreach ( $schema[ $tab ]['fields'] as $f ) {
						$name = 'pa[' . str_replace( '.', '__', $f['path'] ) . ']';
						$id   = 'pa-' . str_replace( '.', '-', $f['path'] );
						$v    = pa_opt( $f['path'] );
						echo '<tr><th scope="row"><label for="' . esc_attr( $id ) . '">' . esc_html( $f['label'] ) . '</label></th><td>';
						switch ( $f['type'] ) {
							case 'toggle':
								echo '<input type="checkbox" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="1"' . checked( (bool) $v, true, false ) . '>';
								break;
							case 'select':
								echo '<select id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '">';
								foreach ( $f['options'] as $o ) {
									echo '<option value="' . esc_attr( $o['value'] ) . '"' . selected( (string) $v, $o['value'], false ) . '>' . esc_html( $o['label'] ) . '</option>';
								}
								echo '</select>';
								break;
							case 'textarea':
								echo '<textarea class="large-text" rows="3" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '">' . esc_textarea( (string) $v ) . '</textarea>';
								break;
							case 'number':
								echo '<input type="number" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( (string) $v ) . '" min="' . esc_attr( (string) ( $f['min'] ?? '' ) ) . '" max="' . esc_attr( (string) ( $f['max'] ?? '' ) ) . '">';
								break;
							case 'order':
								// Sıra + görünürlük: işaretli = görünür; oklarla sıra. JS gizli alana "a,b,c" yazar (JS yoksa metin alanı).
								list( , $pa_ord ) = pa_sanitize_order( $f, (string) $v );
								$on               = '' === (string) $pa_ord ? array() : explode( ',', (string) $pa_ord );
								$keys = array_merge( $on, array_values( array_diff( array_keys( $f['options'] ), $on ) ) );
								echo '<div class="pa-order" data-pa-order>';
								echo '<input class="regular-text" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( (string) $v ) . '" data-pa-order-value>';
								echo '<ol style="margin:8px 0 0;max-width:640px">';
								foreach ( $keys as $k ) {
									echo '<li data-key="' . esc_attr( $k ) . '" style="display:flex;align-items:center;gap:8px;padding:6px 8px;margin:0 0 4px;background:#fff;border:1px solid #dcdcde;border-radius:4px">'
										. '<label style="flex:1"><input type="checkbox"' . checked( in_array( $k, $on, true ), true, false ) . '> ' . esc_html( $f['options'][ $k ] ) . ' <code>' . esc_html( $k ) . '</code></label>'
										. '<button type="button" class="button button-small" data-dir="-1" aria-label="Yukarı">↑</button>'
										. '<button type="button" class="button button-small" data-dir="1" aria-label="Aşağı">↓</button></li>';
								}
								echo '</ol><p class="description">İşaretli bölümler bu sırayla görünür; işareti kaldırılan gizlenir.</p></div>';
								break;
							case 'code':
								$ro = current_user_can( 'unfiltered_html' ) ? '' : ' readonly';
								echo '<textarea class="large-text code" rows="8" spellcheck="false" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '"' . $ro . ' placeholder="' . esc_attr( (string) ( $f['placeholder'] ?? '' ) ) . '">' . esc_textarea( (string) $v ) . '</textarea>'; // phpcs:ignore WordPress.Security.EscapeOutput
								break;
							case 'stamp':
								echo '<p>' . esc_html( (int) $v > 0 ? wp_date( 'j F Y H:i', (int) $v ) : '—' ) . '</p>';
								break;
							case 'color':
								echo '<input type="color" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( (string) $v ) . '">';
								break;
							default:
								echo '<input class="regular-text" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( (string) $v ) . '">';
						}
						echo '</td></tr>';
					}
				}
				?>
			</table>
			<?php
			submit_button( 'backup' === $tab ? 'İçe aktar ve kaydet' : 'Kaydet', 'primary', 'submit', false );
			if ( 'cache' === $tab ) {
				echo ' ';
				submit_button( 'Önbelleği temizle', 'secondary', 'pa_flush', false );
			}
			?>
		</form>
		<p class="description">Logo: Görünüm → Özelleştir → Site kimliği. Menüler: Görünüm → Menüler (Ana menü / Alt menü). Tüm kategoriler sayfası: yeni sayfa → Şablon "Tüm kategoriler".</p>
	</div>
	<script>
	document.querySelectorAll('[data-pa-order]').forEach(function (box) {
		var input = box.querySelector('[data-pa-order-value]');
		var list = box.querySelector('ol');
		input.type = 'hidden';
		var sync = function () {
			input.value = Array.prototype.filter.call(list.children, function (li) { return li.querySelector('input').checked; })
				.map(function (li) { return li.getAttribute('data-key'); }).join(',');
		};
		list.addEventListener('change', sync);
		list.addEventListener('click', function (ev) {
			var b = ev.target.closest('button[data-dir]');
			if (!b) return;
			var li = b.closest('li');
			if (b.getAttribute('data-dir') === '-1' && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
			if (b.getAttribute('data-dir') === '1' && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
			sync();
		});
	});
	</script>
	<?php
}
