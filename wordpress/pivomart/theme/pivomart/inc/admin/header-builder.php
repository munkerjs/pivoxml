<?php
/**
 * Header oluşturucu — yönetim ekranı (Pivomart → Header oluşturucu) ve kayıt ucu.
 * Kayıt: edit_theme_options + nonce; veri HeaderBuilder::validate ile temizlenir; Settings 'hb' olarak saklanır.
 *
 * @package Pivomart
 */

use Pivomart\HeaderBuilder;

defined( 'ABSPATH' ) || exit;

/** Öğe kataloğu (etiket, simge, cihazlar, seçenek alanları). */
function pm_hb_catalog(): array {
	$labels = array(
		'logo'     => array( 'Logo', 'format-image' ),
		'search'   => array( 'Arama kutusu', 'search' ),
		'msearch'  => array( 'Arama kutusu (mobil)', 'search' ),
		'menu'     => array( 'Ana menü', 'menu' ),
		'cats'     => array( 'Tüm Kategoriler (mega menü)', 'category' ),
		'topmenu'  => array( 'Üst şerit menüsü', 'menu-alt' ),
		'phone'    => array( 'Telefon', 'phone' ),
		'text'     => array( 'Metin / bağlantı', 'editor-textcolor' ),
		'account'  => array( 'Hesabım', 'admin-users' ),
		'wishlist' => array( 'Favoriler', 'heart' ),
		'compare'  => array( 'Karşılaştır', 'randomize' ),
		'cart'     => array( 'Sepet', 'cart' ),
		'promo'    => array( 'Kampanya düğmesi (neon)', 'megaphone' ),
		'social'   => array( 'Sosyal medya', 'share' ),
		'burger'   => array( 'Menü düğmesi (☰)', 'menu' ),
		'divider'  => array( 'Ayraç', 'minus' ),
	);
	$opt_labels = array(
		'cats'  => array( 'search' => 'Kategori seçici', 'cats' => '' ),
		'label' => array( 'cats' => 'Düğme metni (boş = Header ve duyuru ayarı)', 'account' => '"Giriş yap / Hesabım" yazısı' ),
		'total' => array( 'cart' => 'Sepet tutarı yazısı' ),
		'text'  => array( 'text' => 'Metin ({ucretsiz_kargo_esigi}, {telefon}… kullanılabilir)' ),
		'url'   => array( 'text' => 'Bağlantı (boş = bağlantısız)' ),
	);
	$out = array();
	foreach ( HeaderBuilder::TYPES as $t => $def ) {
		$opts = array();
		foreach ( $def[1] as $k => $kind ) {
			$opts[] = array( 'k' => $k, 'type' => $kind, 'label' => $opt_labels[ $k ][ $t ] ?? $k );
		}
		$out[] = array( 't' => $t, 'l' => $labels[ $t ][0] ?? $t, 'i' => $labels[ $t ][1] ?? 'marker', 'd' => $def[0], 'opts' => $opts );
	}
	return $out;
}

function pm_admin_hb(): void {
	$ver = PM_VERSION . '.' . (int) @filemtime( PM_DIR . '/assets/admin/header-builder.js' ) . '.' . (int) @filemtime( PM_DIR . '/assets/admin/header-builder.css' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
	wp_enqueue_style( 'pm-hb', PM_URI . '/assets/admin/header-builder.css', array(), $ver );
	wp_enqueue_script( 'pm-hb', PM_URI . '/assets/admin/header-builder.js', array(), $ver, true );
	$data = array(
		'hb'      => pm_hb(),
		'types'   => pm_hb_catalog(),
		'presets' => array(
			'default'  => array( 'n' => 'Ortada büyük arama (Lider düzeni)', 'v' => HeaderBuilder::preset( 'default' ) ),
			'centered' => array( 'n' => 'Ortada logo', 'v' => HeaderBuilder::preset( 'centered' ) ),
			'compact'  => array( 'n' => 'Kompakt tek satır', 'v' => HeaderBuilder::preset( 'compact' ) ),
		),
		'empty'   => array( 'desktop' => HeaderBuilder::rows( array(), 'd' ), 'mobile' => HeaderBuilder::rows( array(), 'm' ) ),
		'ajax'    => admin_url( 'admin-ajax.php' ),
		'nonce'   => wp_create_nonce( 'pm_hb_save' ),
		'site'    => home_url( '/' ),
	);
	wp_add_inline_script( 'pm-hb', 'window.PMHB=' . wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP ) . ';', 'before' );
	?>
	<div class="pm-p-card pm-hb-intro">
		<p>Masaüstü ve mobil için ayrı header tasarlayın: her satırın sol / orta / sağ bölgesine öğeleri <b>sürükleyip bırakın</b> (ya da bölgedeki <b>+</b> ile ekleyin). Birden fazla header kaydedip istediğinizi etkin yapabilirsiniz. <b>"Klasik"</b> seçiliyken site, Header ve duyuru ayarındaki hazır header'ı kullanır — mevcut görünüm değişmez.</p>
	</div>
	<div id="pm-hb" class="pm-hb-app"><p class="pm-p-loading">Header oluşturucu yükleniyor…</p></div>
	<noscript><div class="notice notice-error"><p>Bu ekran JavaScript gerektirir.</p></div></noscript>
	<?php
}

add_action(
	'wp_ajax_pm_hb_save',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_send_json_error( array( 'message' => 'Bu işlem için yetkiniz yok.' ), 403 );
		}
		if ( ! check_ajax_referer( 'pm_hb_save', 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'Oturumun süresi dolmuş. Sayfayı yenileyip tekrar deneyin.' ), 403 );
		}
		$in = json_decode( isset( $_POST['hb'] ) ? (string) wp_unslash( $_POST['hb'] ) : '', true ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- HeaderBuilder::validate ile temizlenir.
		if ( ! is_array( $in ) ) {
			wp_send_json_error( array( 'message' => 'Gönderilen veri okunamadı.' ), 400 );
		}
		$clean       = HeaderBuilder::validate( $in );
		$saved       = pm_admin_saved();
		$saved['hb'] = $clean;
		pm_admin_commit( $saved );
		wp_send_json_success( array( 'hb' => $clean ) );
	}
);
