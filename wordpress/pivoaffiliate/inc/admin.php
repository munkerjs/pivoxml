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
		} else {
			$schema = pa_settings_schema();
			foreach ( ( $schema[ $tab ]['fields'] ?? array() ) as $f ) {
				$key = str_replace( '.', '__', $f['path'] );
				// İşaretsiz onay kutusu gönderilmez → false.
				$values[ $f['path'] ] = 'toggle' === $f['type'] ? ! empty( $raw[ $key ] ) : (string) ( $raw[ $key ] ?? '' );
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
	$tabs   = array_map( static fn( $s ) => $s['title'], $schema ) + array( 'texts' => 'Metinler' );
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
				if ( 'texts' === $tab ) {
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
			<?php submit_button( 'Kaydet' ); ?>
		</form>
		<p class="description">Logo: Görünüm → Özelleştir → Site kimliği. Menüler: Görünüm → Menüler (Ana menü / Alt menü).</p>
	</div>
	<?php
}
