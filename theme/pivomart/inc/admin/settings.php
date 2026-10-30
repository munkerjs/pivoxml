<?php
/**
 * Pivomart yönetim ekranı: alan şemasından üretilen ayar formu (spec 4.9), düzen JSON düzenleyici (Parça 2'de
 * sürükle-bırak ile değişecek), önbellek temizleme. Tüm kayıtlar edit_theme_options + nonce ister; değerler
 * Schema ile temizlenir.
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Icons;
use Pivomart\Registry;
use Pivomart\Schema;
use Pivomart\Settings;
use Pivomart\Slots;

defined( 'ABSPATH' ) || exit;

/** Ayar ekranının şeması: sekme → [path, alan tanımı]. */
function pm_admin_schema(): array {
	$variants = static function ( string $c ): array {
		$m = Registry::get( $c );
		return $m ? array_map( static fn( $v ) => array( 'value' => $v['id'], 'label' => $v['title'] ), $m['variants'] ) : array();
	};
	$zones = array( array( 'value' => '0', 'label' => 'Otomatik (yöntemi olan ilk bölge)' ) );
	if ( class_exists( 'WC_Shipping_Zones' ) ) {
		foreach ( WC_Shipping_Zones::get_zones() as $z ) {
			$zones[] = array( 'value' => (string) $z['id'], 'label' => $z['zone_name'] );
		}
	}
	$pages = array( array( 'value' => '0', 'label' => '— Seçilmedi —' ) );
	foreach ( get_pages( array( 'sort_column' => 'post_title' ) ) as $pg ) {
		$pages[] = array( 'value' => (string) $pg->ID, 'label' => $pg->post_title );
	}
	$f = static fn( string $path, string $type, string $label, array $extra = array() ) => array_merge( array( 'path' => $path, 'key' => 'v', 'type' => $type, 'label' => $label ), $extra );
	return array(
		'facts'   => array(
			'title'  => 'Mağaza bilgileri',
			'intro'  => 'Sitedeki tüm kargo, iade ve iletişim metinleri buradan ve WooCommerce kargo ayarlarından otomatik doldurulur. Ücretsiz kargo eşiği ve kargo ücreti WooCommerce → Ayarlar → Gönderim\'den okunur.',
			'fields' => array(
				$f( 'facts.unvan', 'text', 'Ticari ünvan' ),
				$f( 'facts.adres', 'textarea', 'Açık adres' ),
				$f( 'facts.telefon', 'text', 'Telefon' ),
				$f( 'facts.eposta', 'text', 'E-posta' ),
				$f( 'facts.whatsapp', 'text', 'WhatsApp numarası (ülke koduyla, ör. 905xx…)' ),
				$f( 'facts.calisma_saatleri', 'text', 'Çalışma saatleri (ör. Pazartesi–Cuma 09:00–18:00)' ),
				$f( 'facts.mersis', 'text', 'MERSİS no' ),
				$f( 'facts.vergi', 'text', 'Vergi dairesi / no' ),
				$f( 'facts.kesim_saati', 'text', 'Kargo kesim saati (SS:DD, ör. 15:00 — boş bırakılırsa sayaç gösterilmez)' ),
				$f( 'facts.hazirlik_gunu', 'text', 'Kargoya veriliş süresi (iş günü)' ),
				$f( 'facts.iade_suresi', 'number', 'İade süresi (gün)', array( 'min' => 0, 'max' => 365 ) ),
				$f( 'facts.iade_kargo', 'select', 'İade kargo ücretini kim öder?', array( 'options' => array( array( 'value' => '', 'label' => 'Belirtme' ), array( 'value' => 'Alıcı', 'label' => 'Alıcı' ), array( 'value' => 'Satıcı', 'label' => 'Satıcı' ) ) ) ),
				$f( 'facts.zone_id', 'select', 'Esas alınacak kargo bölgesi', array( 'options' => $zones ) ),
			),
		),
		'brand'   => array(
			'title'  => 'Marka ve renkler',
			'fields' => array(
				$f( 'brand.logo', 'image', 'Logo' ),
				$f( 'brand.logo_width', 'number', 'Logo genişliği (px)', array( 'min' => 80, 'max' => 400 ) ),
				$f( 'tokens.primary', 'color', 'Ana renk' ),
				$f( 'tokens.secondary', 'color', 'İkincil renk' ),
				$f( 'tokens.text', 'color', 'Metin rengi' ),
				$f( 'tokens.radius', 'number', 'Köşe yuvarlaklığı (px)', array( 'min' => 0, 'max' => 32 ) ),
				$f( 'tokens.container', 'number', 'Sayfa genişliği (px)', array( 'min' => 960, 'max' => 2400 ) ),
				$f( 'tokens.content', 'number', 'Metin sayfaları okuma genişliği (px) — Hakkımızda, sözleşmeler, blog yazısı, ürün açıklaması', array( 'min' => 600, 'max' => 2400 ) ),
				$f( 'tokens.font', 'select', 'Yazı tipi', array( 'options' => array( array( 'value' => 'Inter', 'label' => 'Inter (kendi sunucumuzdan)' ), array( 'value' => 'system', 'label' => 'Sistem yazı tipi (en hızlı)' ) ) ) ),
			),
		),
		'header'  => array(
			'title'  => 'Header ve duyuru',
			'fields' => array(
				$f( 'header.variant', 'select', 'Header stili', array( 'options' => $variants( 'header' ) ) ),
				$f( 'header.props.sticky', 'toggle', 'Kaydırınca sabit kalsın' ),
				$f( 'header.props.search_cats', 'toggle', 'Aramada kategori seçici' ),
				$f( 'header.props.search_ph', 'text', 'Arama kutusu ipucu' ),
				$f( 'header.props.show_phone', 'toggle', 'Üst şeritte telefon' ),
				$f( 'header.props.cats_label', 'text', 'Kategori düğmesi metni' ),
				$f( 'header.props.promo', 'link', 'Neon kampanya düğmesi (ör. Kampanyalar → /kampanyalar/; boş = gizli)' ),
				$f( 'announcement.props.enabled', 'toggle', 'Duyuru şeridi' ),
				$f( 'announcement.props.text', 'text', 'Duyuru metni ({ucretsiz_kargo_esigi}, {kargo_ucreti}, {iade_suresi}… kullanılabilir)' ),
				$f( 'announcement.props.personal', 'toggle', 'Sepete göre kişiselleştir ("Ücretsiz kargoya X kaldı")' ),
				$f( 'mobile.props.bottom_nav', 'toggle', 'Mobil alt gezinme çubuğu' ),
			),
		),
		'catalog' => array(
			'title'  => 'Ürün kartı ve liste',
			'fields' => array(
				$f( 'card.variant', 'select', 'Kart stili', array( 'options' => $variants( 'product-card' ) ) ),
				$f( 'card.second_image', 'toggle', 'Üzerine gelince ikinci görsel' ),
				$f( 'card.show_brand', 'toggle', 'Marka göster' ),
				$f( 'card.quick_view', 'toggle', 'Hızlı bakış (göz) düğmesi' ),
				$f( 'card.qty', 'toggle', 'Kartta adet seçici (paketli üründe paket adediyle artar)' ),
				$f( 'card.new_days', 'number', '"Yeni" rozeti (gün)', array( 'min' => 0, 'max' => 365 ) ),
				$f( 'card.low_stock', 'number', '"Son N ürün" eşiği', array( 'min' => 0, 'max' => 50 ) ),
				$f( 'archive.variant', 'select', 'Filtre yerleşimi', array( 'options' => $variants( 'archive-body' ) ) ),
				$f( 'archive.per_page', 'number', 'Sayfa başına ürün', array( 'min' => 8, 'max' => 96 ) ),
				$f( 'archive.columns', 'number', 'Yan yana ürün — masaüstü', array( 'min' => 2, 'max' => 6 ) ),
				$f( 'archive.columns_tablet', 'number', 'Yan yana ürün — tablet', array( 'min' => 2, 'max' => 4 ) ),
				$f( 'archive.columns_mobile', 'number', 'Yan yana ürün — telefon', array( 'min' => 1, 'max' => 3 ) ),
				$f( 'archive.lists', 'repeater', 'Ürün listesi sayfaları (kategori gibi filtreli; adres: siteadi/adres)', array( 'max' => 10, 'fields' => array( array( 'key' => 'slug', 'type' => 'text', 'label' => 'Adres (ör. cok-satanlar)' ), array( 'key' => 'title', 'type' => 'text', 'label' => 'Başlık' ), array( 'key' => 'type', 'type' => 'select', 'options' => array( 'best', 'new', 'sale', 'bundle', 'freeship', 'campaign' ), 'default' => 'best' ), array( 'key' => 'text', 'type' => 'text', 'label' => 'Kısa açıklama' ) ) ) ),
				$f( 'archive.oos', 'select', 'Stokta olmayan ürünler', array( 'options' => array( array( 'value' => '', 'label' => 'WooCommerce ayarına göre' ), array( 'value' => 'show', 'label' => 'Normal sırada göster' ), array( 'value' => 'last', 'label' => 'Listenin sonuna at' ), array( 'value' => 'hide', 'label' => 'Gizle' ) ) ) ),
				$f( 'archive.pagination', 'select', 'Sayfalama', array( 'options' => array( array( 'value' => 'load_more', 'label' => 'Daha fazla yükle' ), array( 'value' => 'numbers', 'label' => 'Numaralı' ) ) ) ),
				$f( 'archive.desc_pos', 'select', 'Kategori açıklaması', array( 'options' => array( array( 'value' => 'after', 'label' => 'Listenin altında' ), array( 'value' => 'before', 'label' => 'Başlığın altında' ) ) ) ),
			),
		),
		'product' => array(
			'title'  => 'Ürün sayfası',
			'fields' => array(
				$f( 'product.variant', 'select', 'Galeri', array( 'options' => $variants( 'product-body' ) ) ),
				$f( 'product.gallery_max', 'number', 'Galeri en fazla genişlik (px, masaüstü; 0 = sütunu doldurur)', array( 'min' => 0, 'max' => 1200 ) ),
				$f( 'product.gallery_pad', 'number', 'Görselin etrafındaki boşluk (%)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.gallery_upscale', 'toggle', 'Küçük fotoğrafları kutuyu dolduracak kadar büyüt (kapalıysa kendi boyutunda, net gösterilir)' ),
				$f( 'product.sticky_bar', 'toggle', 'Yapışkan satın alma çubuğu' ),
				$f( 'product.buy_now', 'toggle', '"Hemen Al" düğmesi' ),
				$f( 'product.ship_line', 'toggle', 'Fiyat altında ücretsiz kargo satırı' ),
				$f( 'product.show_relations', 'toggle', 'Uyumlu ürünler kutusu (sepete ekle altında)' ),
				$f( 'product.show_alternatives', 'toggle', '"Bu ürünün alternatifleri" bölümü' ),
				$f( 'product.show_together', 'toggle', '"Sıkça birlikte alınanlar" bölümü' ),
				$f( 'product.show_related', 'toggle', '"Benzer ürünler" bölümü' ),
				$f( 'product.related_count', 'number', 'Benzer ürün sayısı', array( 'min' => 2, 'max' => 24 ) ),
				$f( 'product.related_order', 'select', 'Benzer ürünlerin sırası', array( 'options' => array( array( 'value' => 'best', 'label' => 'Çok satanlar önce' ), array( 'value' => 'new', 'label' => 'En yeniler önce' ), array( 'value' => 'price', 'label' => 'Ucuzdan pahalıya' ), array( 'value' => 'price-desc', 'label' => 'Pahalıdan ucuza' ), array( 'value' => 'random', 'label' => 'Karışık (WooCommerce)' ) ) ) ),
				$f( 'product.show_recent', 'toggle', '"Son baktığınız ürünler" bölümü' ),
				$f( 'product.payment_line', 'toggle', 'Fiyat altında "Ödeme seçenekleri" satırı' ),
				$f( 'product.social_min', 'number', '"Son 30 günde N adet satıldı" alt sınırı', array( 'min' => 1, 'max' => 1000 ) ),
				$f( 'product.low_stock', 'number', '"Son N ürün" eşiği', array( 'min' => 0, 'max' => 50 ) ),
				$f( 'product.campaign.text', 'text', 'Kampanya kutusu metni (boş = gizli)' ),
				$f( 'product.campaign.coupon', 'text', 'Kupon kodu (yalnız WooCommerce\'te geçerliyse gösterilir)' ),
				$f( 'product.show_bulk', 'toggle', '"Kurumsal / toplu alım" satırı' ),
				$f( 'product.bulk.label', 'text', 'Toplu alım bağlantı metni' ),
				$f( 'product.bulk.url', 'text', 'Toplu alım bağlantısı (boş = WhatsApp numarası kullanılır)' ),
				$f( 'product.compat_attr', 'text', 'Uyumlu modeller özniteliği (ör. pa_uyumlu-model; boş = ürün kutusu)' ),
				$f( 'product.delivery_tab', 'textarea', '"Teslimat ve iade" sekmesi (her satır ayrı; bilgisi eksik satır gizlenir)' ),
				$f( 'product.trust', 'repeater', 'Güven kutuları (ürün sayfası, sepet ve ödeme). {ucretsiz_kargo_esigi}, {kargo_firmasi}, {iade_suresi} gibi yer tutucular mağaza bilgilerinden dolar', array( 'max' => 6, 'fields' => array( array( 'key' => 'icon', 'type' => 'icon', 'default' => 'check' ), array( 'key' => 'title', 'type' => 'text' ), array( 'key' => 'text', 'type' => 'text' ) ) ) ),
			),
		),
		'cart'    => array(
			'title'  => 'Sepet ve ödeme',
			'fields' => array(
				$f( 'cart.page_suggest', 'number', 'Sepet sayfasında önerilen ürün sayısı ("Ücretsiz kargo için … kaldı", 0 = gizli)', array( 'min' => 0, 'max' => 12 ) ),
				$f( 'cart.drawer_suggest', 'number', 'Sağdan açılan sepette önerilen ürün sayısı (0 = gizli)', array( 'min' => 0, 'max' => 8 ) ),
				$f( 'cart.simple_shipping', 'toggle', 'Kargo ücretini adres sormadan göster ("Gönderim bedelini hesapla" gizli)' ),
				$f( 'cart.checkout_coupon_hidden', 'toggle', 'Ödeme sayfasında kupon kutusunu gizle (kupon sepette kullanılır)' ),
				$f( 'cart.bacs_cancel_days', 'number', 'Ödenmeyen havale siparişini kaç gün sonra otomatik iptal et (0 = kapalı; yalnız ayar açıldıktan sonraki siparişler, ödeme bildirimi yapılanlar iptal edilmez)', array( 'min' => 0, 'max' => 30 ) ),
			),
		),
		'tracking' => array(
			'title'  => 'Ölçüm (Google)',
			'intro'  => 'GTM olmadan GA4 e-ticaret olayları + Google Ads satın alma dönüşümü ve gelişmiş dönüşümler. GTM4WP gibi başka bir ölçüm eklentisi açıksa çift sayım olur — birini kapatın.',
			'fields' => array(
				$f( 'tracking.ga4', 'text', 'GA4 ölçüm kimliği (G-XXXXXXX)' ),
				$f( 'tracking.ads', 'text', 'Google Ads dönüşüm kimliği (AW-XXXXXXXXX)' ),
				$f( 'tracking.ads_label', 'text', 'Ads satın alma dönüşüm etiketi (AW-…/ sonrası kısım)' ),
				$f( 'tracking.enhanced', 'toggle', 'Gelişmiş dönüşümler (e-posta/telefon SHA-256 ile özetlenip gönderilir)' ),
				$f( 'tracking.consent', 'toggle', 'İzin Modu v2: çerez şeridinde "Kabul et" denene kadar reklam/analiz çerezleri kapalı' ),
			),
		),
		'push'    => array(
			'title'  => 'Bildirimler ve uygulama',
			'intro'  => 'Ana ekrana eklenebilen uygulama (PWA) ve tarayıcı bildirimleri. Uygulama simgesi için kare (en az 512×512) bir görsel seçin; boşsa Görünüm → Özelleştir → Site kimliği simgesi kullanılır. Bildirim göndermek için: Pivomart → Bildirim gönder. iPhone/iPad\'de bildirim yalnız siteyi ana ekrana ekleyenlere gider (Apple kuralı).',
			'fields' => array(
				$f( 'push.pwa', 'toggle', 'Uygulama olarak ana ekrana eklenebilsin (PWA)' ),
				$f( 'push.name', 'text', 'Uygulama adı (boş = site adı)' ),
				$f( 'push.short_name', 'text', 'Ana ekranda görünen kısa ad (en çok 12 karakter önerilir)' ),
				$f( 'push.icon', 'image', 'Uygulama simgesi (kare, en az 512×512)' ),
				$f( 'push.enabled', 'toggle', 'Bildirim izni sorulsun (sayfanın altında küçük kutu)' ),
				$f( 'push.title', 'text', 'Kutu başlığı' ),
				$f( 'push.text', 'text', 'Kutu metni' ),
				$f( 'push.yes', 'text', 'Kabul düğmesi' ),
				$f( 'push.no', 'text', 'Reddet düğmesi' ),
				$f( 'push.views', 'number', 'Kaçıncı sayfa görüntülemesinde sorulsun', array( 'min' => 1, 'max' => 10 ) ),
				$f( 'push.delay', 'number', 'Sayfada kaç saniye sonra sorulsun', array( 'min' => 0, 'max' => 120 ) ),
				$f( 'push.snooze', 'number', '"Şimdi değil" diyene kaç gün sonra tekrar sorulsun', array( 'min' => 1, 'max' => 365 ) ),
				$f( 'push.ios_hint', 'toggle', 'iPhone/iPad\'de "Ana ekrana ekleyin" ipucu göster' ),
			),
		),
		'account' => array(
			'title'  => 'Giriş ve üyelik',
			'intro'  => 'Header\'daki hesap simgesi sağdan açılan giriş/üye ol panelini açar. Üye olmayı WooCommerce → Ayarlar → Hesaplar ve gizlilik\'ten açıp kapatabilirsiniz.',
			'fields' => array(
				$f( 'account.terms_page', 'select', 'Üyelik sözleşmesi sayfası (seçilirse kayıtta onay kutusu zorunlu)', array( 'options' => $pages ) ),
				$f( 'account.kvkk_page', 'select', 'KVKK aydınlatma metni sayfası', array( 'options' => $pages ) ),
				$f( 'account.title', 'text', 'Avantajlar başlığı' ),
				$f( 'account.benefits', 'repeater', 'Üyelik avantajları (yalnız gerçekten sunduklarınızı yazın)', array( 'max' => 6, 'fields' => array( array( 'key' => 'icon', 'type' => 'icon', 'default' => 'check' ), array( 'key' => 'title', 'type' => 'text' ), array( 'key' => 'text', 'type' => 'text' ) ) ) ),
			),
		),
		'footer'  => array(
			'title'  => 'Footer',
			'fields' => array(
				$f( 'footer.variant', 'select', 'Footer stili', array( 'options' => $variants( 'footer' ) ) ),
				$f( 'footer.props.about', 'textarea', 'Kısa tanıtım' ),
				$f( 'footer.props.payments', 'text', 'Ödeme yöntemleri (virgülle)' ),
				$f( 'footer.props.social', 'repeater', 'Sosyal bağlantılar', array( 'max' => 6, 'fields' => array( array( 'key' => 'icon', 'type' => 'select', 'options' => array( 'brand-instagram', 'brand-facebook', 'brand-youtube', 'brand-x', 'brand-linkedin', 'brand-whatsapp' ), 'default' => 'brand-instagram' ), array( 'key' => 'url', 'type' => 'link' ) ) ) ),
			),
		),
	);
}

add_action(
	'admin_menu',
	static function () {
		add_menu_page( 'Pivomart', 'Pivomart', 'edit_theme_options', 'pivomart', 'pm_admin_page', 'dashicons-store', 59 );
		// Sekmeler sol menüde de görünsün (Pivomart → Mağaza bilgileri, Marka ve renkler…).
		global $submenu;
		$tabs = array_map( static fn( $t ) => $t['title'], pm_admin_schema() ) + array( 'layouts' => 'Diğer sayfa düzenleri' );
		$submenu['pivomart'] = array( // phpcs:ignore WordPress.WP.GlobalVariablesOverride -- kendi menümüz.
			// En çok kullanılanlar en üstte: anasayfa (bannerlar, kategoriler, vitrinler) ve footer.
			array( 'Anasayfa düzeni', 'edit_theme_options', 'admin.php?page=pivomart&tab=layouts&slot=home' ),
			array( 'Footer düzeni', 'edit_theme_options', 'admin.php?page=pivomart&tab=layouts&slot=footer' ),
		);
		foreach ( $tabs as $k => $title ) {
			$submenu['pivomart'][] = array( $title, 'edit_theme_options', 'admin.php?page=pivomart&tab=' . $k ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride
		}
	},
	5
);
// Açık sekme sol menüde seçili görünsün.
add_filter(
	'submenu_file',
	static function ( $file, $parent ) {
		if ( 'pivomart' === $parent && isset( $_GET['page'] ) && 'pivomart' === $_GET['page'] ) { // phpcs:ignore WordPress.Security.NonceVerification
			$tab  = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : 'facts'; // phpcs:ignore WordPress.Security.NonceVerification
			$slot = isset( $_GET['slot'] ) ? sanitize_text_field( wp_unslash( $_GET['slot'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
			if ( 'layouts' === $tab && in_array( $slot, array( '', 'home', 'footer' ), true ) ) {
				return 'admin.php?page=pivomart&tab=layouts&slot=' . ( '' === $slot ? 'home' : $slot );
			}
			return 'admin.php?page=pivomart&tab=' . $tab;
		}
		return $file;
	},
	10,
	2
);

function pm_get_path( array $a, string $path ) {
	foreach ( explode( '.', $path ) as $p ) {
		if ( ! is_array( $a ) || ! array_key_exists( $p, $a ) ) {
			return null;
		}
		$a = $a[ $p ];
	}
	return $a;
}

function pm_set_path( array &$a, string $path, $value ): void {
	$ref = &$a;
	foreach ( explode( '.', $path ) as $p ) {
		if ( ! isset( $ref[ $p ] ) || ! is_array( $ref[ $p ] ) ) {
			$ref[ $p ] = array();
		}
		$ref = &$ref[ $p ];
	}
	$ref = $value;
}

function pm_admin_page(): void {
	if ( ! current_user_can( 'edit_theme_options' ) ) {
		return;
	}
	$schema = pm_admin_schema();
	$tab    = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : 'facts'; // phpcs:ignore WordPress.Security.NonceVerification
	$msg    = isset( $_GET['pm_msg'] ) ? sanitize_key( wp_unslash( $_GET['pm_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$all    = Settings::all();
	wp_enqueue_media();
	?>
	<div class="wrap pm-admin">
		<h1>Pivomart</h1>
		<?php if ( $msg ) : ?>
			<div class="notice notice-<?php echo 'err' === $msg ? 'error' : 'success'; ?> is-dismissible"><p><?php echo esc_html( 'err' === $msg ? 'Düzen kaydedilemedi: geçerli bir JSON değil.' : 'Kaydedildi. Sitedeki tüm sayfalar güncellendi.' ); ?></p></div>
		<?php endif; ?>
		<?php foreach ( Registry::errors() as $e ) : ?>
			<div class="notice notice-warning"><p><?php echo esc_html( 'Bileşen yüklenemedi — ' . $e ); ?></p></div>
		<?php endforeach; ?>
		<?php if ( ! Settings::get( 'facts.unvan' ) || ! Settings::get( 'facts.adres' ) || ! Settings::get( 'facts.telefon' ) ) : ?>
			<div class="notice notice-warning"><p>Google Merchant uyumu için ticari ünvan, adres ve telefon "Mağaza bilgileri" sekmesinde dolu olmalı.</p></div>
		<?php endif; ?>
		<nav class="nav-tab-wrapper">
			<?php foreach ( $schema as $k => $t ) : ?>
				<a class="nav-tab<?php echo $k === $tab ? ' nav-tab-active' : ''; ?>" href="<?php echo esc_url( add_query_arg( array( 'page' => 'pivomart', 'tab' => $k ), admin_url( 'admin.php' ) ) ); ?>"><?php echo esc_html( $t['title'] ); ?></a>
			<?php endforeach; ?>
			<a class="nav-tab<?php echo 'layouts' === $tab ? ' nav-tab-active' : ''; ?>" href="<?php echo esc_url( add_query_arg( array( 'page' => 'pivomart', 'tab' => 'layouts' ), admin_url( 'admin.php' ) ) ); ?>">Sayfa düzenleri</a>
		</nav>
		<?php if ( 'layouts' === $tab ) : ?>
			<?php pm_admin_layouts(); ?>
		<?php elseif ( isset( $schema[ $tab ] ) ) : ?>
			<?php if ( ! empty( $schema[ $tab ]['intro'] ) ) : ?>
				<p class="description" style="max-width:780px"><?php echo esc_html( $schema[ $tab ]['intro'] ); ?></p>
			<?php endif; ?>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="pm_save_settings">
				<input type="hidden" name="tab" value="<?php echo esc_attr( $tab ); ?>">
				<?php wp_nonce_field( 'pm_save_settings' ); ?>
				<table class="form-table" role="presentation"><tbody>
					<?php foreach ( $schema[ $tab ]['fields'] as $i => $fd ) : ?>
						<?php pm_admin_field( $fd, pm_get_path( $all, $fd['path'] ), 'f' . $i ); ?>
					<?php endforeach; ?>
				</tbody></table>
				<?php submit_button( 'Kaydet' ); ?>
			</form>
		<?php endif; ?>
		<hr>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="pm_flush">
			<?php wp_nonce_field( 'pm_flush' ); ?>
			<?php submit_button( 'Pivomart önbelleğini temizle', 'secondary', 'submit', false ); ?>
		</form>
	</div>
	<script>
	document.addEventListener('click', function (e) {
		var b = e.target.closest('[data-pm-media]');
		if (!b || !window.wp || !wp.media) return;
		e.preventDefault();
		var input = document.getElementById(b.getAttribute('data-pm-media'));
		var frame = wp.media({ title: 'Görsel seç', multiple: false, library: { type: 'image' } });
		frame.on('select', function () { var a = frame.state().get('selection').first().toJSON(); input.value = a.id; var p = b.parentNode.querySelector('img'); if (p) p.src = a.url; });
		frame.open();
	});
	</script>
	<?php
}

function pm_admin_field( array $fd, $value, string $id ): void {
	$name = 'pm[' . $fd['path'] . ']';
	echo '<tr><th scope="row"><label for="' . esc_attr( $id ) . '">' . esc_html( $fd['label'] ) . '</label></th><td>';
	switch ( $fd['type'] ) {
		case 'textarea':
			echo '<textarea id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" rows="4" class="large-text">' . esc_textarea( (string) $value ) . '</textarea>';
			break;
		case 'number':
			echo '<input type="number" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( (string) $value ) . '" class="small-text">';
			break;
		case 'toggle':
			echo '<input type="hidden" name="' . esc_attr( $name ) . '" value="0"><label><input type="checkbox" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="1"' . checked( ! empty( $value ), true, false ) . '> Açık</label>';
			break;
		case 'select':
			echo '<select id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '">';
			foreach ( (array) $fd['options'] as $o ) {
				$v = is_array( $o ) ? (string) $o['value'] : (string) $o;
				$l = is_array( $o ) ? (string) $o['label'] : (string) $o;
				echo '<option value="' . esc_attr( $v ) . '"' . selected( (string) $value, $v, false ) . '>' . esc_html( $l ) . '</option>';
			}
			echo '</select>';
			break;
		case 'color':
			echo '<input type="color" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( (string) ( Schema::color( $value ) ?? '#000000' ) ) . '">';
			break;
		case 'image':
			$url = $value ? wp_get_attachment_image_url( (int) $value, 'medium' ) : '';
			echo '<img src="' . esc_url( (string) $url ) . '" alt="" style="max-height:60px;display:block;margin-bottom:6px">';
			echo '<input type="number" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( (string) $value ) . '" class="small-text"> <button type="button" class="button" data-pm-media="' . esc_attr( $id ) . '">Medyadan seç</button>';
			break;
		case 'repeater':
			echo '<textarea id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" rows="8" class="large-text code">' . esc_textarea( (string) wp_json_encode( is_array( $value ) ? $value : array(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) ) . '</textarea><p class="description">JSON listesi. Sürükle-bırak düzenleyici (Parça 2) gelince görsel olarak düzenlenecek.</p>';
			break;
		default:
			echo '<input type="text" id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( (string) $value ) . '" class="regular-text">';
	}
	echo '</td></tr>';
}

add_action(
	'admin_post_pm_save_settings',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_save_settings' );
		$tab    = isset( $_POST['tab'] ) ? sanitize_key( wp_unslash( $_POST['tab'] ) ) : '';
		$schema = pm_admin_schema();
		if ( ! isset( $schema[ $tab ] ) ) {
			wp_die( 'Geçersiz sekme.' );
		}
		$raw   = isset( $_POST['pm'] ) && is_array( $_POST['pm'] ) ? wp_unslash( $_POST['pm'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- aşağıda Schema ile temizlenir.
		$saved = get_option( Settings::OPTION, array() );
		$saved = is_array( $saved ) ? $saved : array();
		foreach ( $schema[ $tab ]['fields'] as $fd ) {
			if ( ! array_key_exists( $fd['path'], $raw ) ) {
				continue;
			}
			$v = $raw[ $fd['path'] ];
			if ( 'repeater' === $fd['type'] ) {
				$v = json_decode( (string) $v, true );
				$v = is_array( $v ) ? $v : array();
			}
			if ( 'select' === $fd['type'] ) {
				$fd['options'] = array_map( static fn( $o ) => is_array( $o ) ? $o['value'] : $o, (array) $fd['options'] );
			}
			$clean = Schema::sanitize( array( $fd ), array( 'v' => $v ), Schema::wp_ctx() );
			$val   = $clean['v'] ?? null;
			if ( 'facts.kesim_saati' === $fd['path'] && '' !== $val && ! preg_match( '/^([01]\d|2[0-3]):[0-5]\d$/', (string) $val ) ) {
				$val = '';
			}
			pm_set_path( $saved, $fd['path'], $val );
		}
		Settings::save( $saved );
		Cache::bump( 'settings' );
		do_action( 'litespeed_purge_all' );
		wp_safe_redirect( add_query_arg( array( 'page' => 'pivomart', 'tab' => $tab, 'pm_msg' => 'ok' ), admin_url( 'admin.php' ) ) );
		exit;
	}
);

/**
 * Sayfa düzenleri: form tabanlı düzenleyici (bölümler, bileşenler, alanlar; görsel seçici, kategori seçimi, ürün kaynağı).
 * Kaydetme pm_save_layout ile (Layout::validate + çizimde Schema temizliği). Ham JSON "Gelişmiş" altında durur.
 */
function pm_admin_layouts(): void {
	$slot = isset( $_GET['slot'] ) ? sanitize_text_field( wp_unslash( $_GET['slot'] ) ) : 'home'; // phpcs:ignore WordPress.Security.NonceVerification
	if ( ! Slots::valid_slot( $slot ) ) {
		$slot = 'home';
	}
	$name  = static function ( string $s ): string {
		if ( 'home' === $s ) {
			return 'Anasayfa';
		}
		if ( 'footer' === $s ) {
			return 'Footer';
		}
		return preg_match( '/^page:(\d+)$/', $s, $m ) ? 'Sayfa: ' . get_the_title( (int) $m[1] ) : $s;
	};
	$slots = array();
	foreach ( get_posts( array( 'post_type' => Slots::TYPE, 'post_status' => 'publish', 'posts_per_page' => 50 ) ) as $p ) {
		$s = (string) get_post_meta( $p->ID, '_pm_slot', true );
		if ( Slots::valid_slot( $s ) ) {
			$slots[ $s ] = $name( $s );
		}
	}
	$slots += array( 'home' => 'Anasayfa', 'footer' => 'Footer' );
	echo '<p class="pm-le-slots">';
	foreach ( $slots as $s => $label ) {
		echo '<a class="button' . ( $s === $slot ? ' button-primary' : '' ) . '" href="' . esc_url( add_query_arg( array( 'page' => 'pivomart', 'tab' => 'layouts', 'slot' => $s ), admin_url( 'admin.php' ) ) ) . '">' . esc_html( $label ) . '</a> ';
	}
	echo '</p>';
	$layout = Slots::get( $slot ) ?? array( 'schema' => 1, 'sections' => array() );
	$lists  = Registry::lists();
	$comps  = array();
	foreach ( Registry::all() as $id => $c ) {
		if ( 'system' === $c['category'] ) {
			continue;
		}
		$fields = array_map(
			static function ( $f ) use ( $lists ) {
				if ( isset( $f['options'] ) && is_string( $f['options'] ) && str_starts_with( $f['options'], '@' ) ) {
					$f['options'] = $lists[ substr( $f['options'], 1 ) ] ?? array();
				}
				return $f;
			},
			(array) $c['fields']
		);
		$comps[ $id ] = array( 'title' => $c['title'], 'category' => $c['category'], 'variants' => $c['variants'], 'fields' => $fields );
	}
	$terms = static function ( string $tax ): array {
		if ( ! taxonomy_exists( $tax ) ) {
			return array();
		}
		$out = array();
		foreach ( get_terms( array( 'taxonomy' => $tax, 'hide_empty' => false, 'orderby' => 'name' ) ) as $t ) {
			$path = $t->name;
			$par  = $t->parent;
			for ( $i = 0; $par && $i < 4; $i++ ) {
				$pt = get_term( $par, $tax );
				if ( ! $pt instanceof WP_Term ) {
					break;
				}
				$path = $pt->name . ' › ' . $path;
				$par  = $pt->parent;
			}
			$out[] = array( (int) $t->term_id, $path );
		}
		usort( $out, static fn( $a, $b ) => strcmp( $a[1], $b[1] ) );
		return $out;
	};
	// Düzende kullanılan görsellerin önizlemeleri.
	$imgs = array();
	array_walk_recursive(
		$layout,
		static function ( $v, $k ) use ( &$imgs ) {
			if ( in_array( $k, array( 'image', 'image_mobile', 'logo' ), true ) && is_numeric( $v ) && (int) $v > 0 ) {
				$u = wp_get_attachment_image_url( (int) $v, 'thumbnail' );
				if ( $u ) {
					$imgs[ (int) $v ] = $u;
				}
			}
		}
	);
	$data = array(
		'layout'  => $layout,
		'comps'   => $comps,
		'terms'   => array( 'product_cat' => $terms( 'product_cat' ), 'product_brand' => $terms( 'product_brand' ) ),
		'menus'   => array_map( static fn( $m ) => array( (int) $m->term_id, $m->name ), wp_get_nav_menus() ),
		'icons'   => Icons::names(),
		'imgs'    => $imgs,
		'sources' => array( 'latest' => 'En yeniler', 'best_selling' => 'Çok satanlar', 'on_sale' => 'İndirimdekiler', 'featured' => 'Öne çıkanlar', 'category' => 'Bir kategoriden', 'brand' => 'Bir markadan', 'tag' => 'Bir etiketten', 'ids' => 'Elle seçilen ürünler (kimlik)', 'related' => 'Benzer ürünler', 'upsells' => 'Yukarı satış', 'cross_sells' => 'Çapraz satış' ),
	);
	wp_enqueue_media();
	$ver = PM_VERSION . '.' . (int) @filemtime( PM_DIR . '/assets/admin/layout-editor.js' );
	wp_enqueue_script( 'pm-layout-editor', PM_URI . '/assets/admin/layout-editor.js', array(), $ver, true );
	wp_enqueue_style( 'pm-layout-editor', PM_URI . '/assets/admin/layout-editor.css', array(), $ver );
	wp_add_inline_script( 'pm-layout-editor', 'window.PMLE=' . wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG ) . ';', 'before' );
	$json = wp_json_encode( $layout, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
	?>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="pm-le-form">
		<input type="hidden" name="action" value="pm_save_layout">
		<input type="hidden" name="slot" value="<?php echo esc_attr( $slot ); ?>">
		<?php wp_nonce_field( 'pm_save_layout' ); ?>
		<p class="pm-le-top"><button type="button" class="button" data-pm-le-all="1">Tümünü aç</button> <button type="button" class="button" data-pm-le-all="0">Tümünü kapat</button></p>
		<p class="description" style="max-width:860px"><b>Bannerlar</b> anasayfanın 1. bölümünde, <b>kategoriler</b> "Kategori vitrini" bölümünde. Bölümün adına tıklayınca açılır. Sayfa bölümlerden, bölümler bileşenlerden (banner, kategori vitrini, ürün vitrini…) oluşur. Bölümleri ↑ ↓ ile sıralayın, bileşen ekleyin ya da kaldırın. Görseller medya kütüphanesinden seçilir. Kaydettiğinizde site hemen güncellenir.</p>
		<div id="pm-le" class="pm-le"><p>Düzenleyici yükleniyor…</p></div>
		<p class="pm-le-bar"><button class="button button-primary button-large">Düzeni kaydet</button> <a class="button" target="_blank" rel="noopener" href="<?php echo esc_url( 'home' === $slot || 'footer' === $slot ? home_url( '/' ) : (string) get_permalink( (int) substr( $slot, 5 ) ) ); ?>">Sitede gör</a></p>
		<details class="pm-le-raw"><summary>Gelişmiş: ham düzen verisi (JSON)</summary>
			<textarea name="layout" id="pm-le-json" rows="20" class="large-text code" spellcheck="false"><?php echo esc_textarea( (string) $json ); ?></textarea>
		</details>
	</form>
	<?php
}

add_action(
	'admin_post_pm_save_layout',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_save_layout' );
		$slot = isset( $_POST['slot'] ) ? sanitize_text_field( wp_unslash( $_POST['slot'] ) ) : '';
		$data = json_decode( isset( $_POST['layout'] ) ? (string) wp_unslash( $_POST['layout'] ) : '', true ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- Layout::validate + Schema ile temizlenir.
		$msg  = ( is_array( $data ) && Slots::valid_slot( $slot ) && Slots::save( $slot, $data ) ) ? 'ok' : 'err';
		wp_safe_redirect( add_query_arg( array( 'page' => 'pivomart', 'tab' => 'layouts', 'slot' => $slot, 'pm_msg' => $msg ), admin_url( 'admin.php' ) ) );
		exit;
	}
);

add_action(
	'admin_post_pm_flush',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_flush' );
		foreach ( Cache::GROUPS as $g ) {
			Cache::bump( $g );
		}
		$up = wp_upload_dir( null, false );
		foreach ( glob( $up['basedir'] . '/pivomart/cache/*' ) ?: array() as $f ) {
			@unlink( $f ); // phpcs:ignore
		}
		wp_cache_flush();
		do_action( 'litespeed_purge_all' );
		wp_safe_redirect( add_query_arg( array( 'page' => 'pivomart', 'pm_msg' => 'ok' ), admin_url( 'admin.php' ) ) );
		exit;
	}
);
