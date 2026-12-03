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
use Pivomart\Provinces;
use Pivomart\Registry;
use Pivomart\Schema;
use Pivomart\SettingGroups;
use Pivomart\Settings;
use Pivomart\Slots;
use Pivomart\SummaryOrder;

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
	$il_opts = array( array( 'value' => '', 'label' => 'Mağaza bilgilerindeki adresten' ) );
	foreach ( Provinces::LIST as $i => $p ) {
		$il_opts[] = array( 'value' => (string) ( $i + 1 ), 'label' => sprintf( '%02d %s', $i + 1, $p[0] ) );
	}
	$rating_opts = array( array( 'value' => 'off', 'label' => 'Gösterme' ), array( 'value' => 'reviewed', 'label' => 'Yalnız değerlendirmesi olan ürünlerde' ), array( 'value' => 'always', 'label' => 'Her üründe (değerlendirme yoksa boş yıldız)' ) );
	$f = static fn( string $path, string $type, string $label, array $extra = array() ) => array_merge( array( 'path' => $path, 'key' => 'v', 'type' => $type, 'label' => $label ), $extra );
	// Alt temalar (ör. PivoAffiliate) kendi sekmelerini pm_admin_schema filtresiyle ekler; kayıt/temizleme aynı şemadan.
	return (array) apply_filters( 'pm_admin_schema', array(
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
				$f( 'facts.form_eposta', 'text', 'İletişim formu mesajlarının gideceği e-posta (boş = PivoXML ayarı, o da yoksa WooCommerce gönderen adresi)' ),
				$f( 'facts.mersis', 'text', 'MERSİS no' ),
				$f( 'facts.vergi', 'text', 'Vergi dairesi / no (ör. Şişli VD / 1234567890)' ),
				$f( 'facts.iade_firmalari', 'text', 'İade için anlaşmalı kargo firmaları (sözleşmelerde; ör. Hepsijet, Yurtiçi Kargo)' ),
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
				$f( 'brand.logo_mobile', 'image', 'Mobil logo (telefon başlığı; boş = masaüstü logosu)' ),
				$f( 'brand.logo_mobile_width', 'number', 'Mobil logo genişliği (px)', array( 'min' => 60, 'max' => 300 ) ),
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
				$f( 'header.variant', 'select', 'Header stili', array( 'options' => $variants( 'header' ), 'cards' => 'header' ) ),
				$f( 'header.props.sticky', 'toggle', 'Kaydırınca sabit kalsın' ),
				$f( 'header.props.search_cats', 'toggle', 'Aramada kategori seçici' ),
				$f( 'header.props.search_ph', 'text', 'Arama kutusu ipucu' ),
				$f( 'header.props.show_phone', 'toggle', 'Üst şeritte telefon' ),
				$f( 'header.props.cats_label', 'text', 'Kategori düğmesi metni' ),
				$f( 'header.props.promo', 'link', 'Neon kampanya düğmesi (ör. Kampanyalar → /kampanyalar/; boş = gizli)' ),
				$f( 'announcement.props.enabled', 'toggle', 'Duyuru şeridi' ),
				$f( 'announcement.props.text', 'text', 'Duyuru metni ({ucretsiz_kargo_esigi}, {kargo_ucreti}, {iade_suresi}… kullanılabilir)' ),
				$f( 'announcement.props.personal', 'toggle', 'Sepete göre kişiselleştir ("Ücretsiz kargoya X kaldı")' ),
				$f( 'announcement.props.link', 'link', 'Duyuru bağlantısı (boş = bağlantısız)' ),
				$f( 'mobile.props.bottom_nav', 'toggle', 'Mobil alt gezinme çubuğu' ),
			),
		),
		'catalog' => array(
			'title'  => 'Ürün kartı ve liste',
			'fields' => SettingGroups::assign( array(
				$f( 'card.variant', 'select', 'Kart stili', array( 'options' => $variants( 'product-card' ), 'cards' => 'product-card' ) ),
				$f( 'card.second_image', 'toggle', 'Üzerine gelince ikinci görsel' ),
				$f( 'card.show_brand', 'toggle', 'Marka göster' ),
				$f( 'card.rating', 'select', 'Müşteri puanı yıldızları (kategori, vitrinler, öneriler)', array( 'options' => $rating_opts ) ),
				$f( 'card.cart_btn', 'select', 'Sepete ekle düğmesi', array( 'options' => array( array( 'value' => 'always', 'label' => 'Her zaman görünür' ), array( 'value' => 'hover', 'label' => 'Kartın üzerine gelince görünür (telefonda her zaman)' ), array( 'value' => 'off', 'label' => 'Gösterme' ) ) ) ),
				$f( 'card.qty', 'toggle', 'Adet artır/azalt düğmeleri (paketli üründe paket adediyle artar)' ),
				$f( 'card.show_wish', 'toggle', 'Favori (kalp) düğmesi' ),
				$f( 'card.show_compare', 'toggle', 'Karşılaştır düğmesi (yalnız Mağaza modu → "Ürün karşılaştırma" AÇIKKEN görünür)' ),
				$f( 'card.quick_view', 'toggle', 'Hızlı bakış (göz) düğmesi' ),
				$f( 'card.show_cat', 'toggle', 'Kategori (ürün adının üstünde, bağlantılı)' ),
				$f( 'card.show_sku', 'toggle', 'Ürün kodu (SKU)' ),
				$f( 'card.show_barcode', 'toggle', 'Barkod (GTIN / EAN)' ),
				$f( 'card.show_excerpt', 'toggle', 'Kısa açıklama' ),
				$f( 'card.excerpt_lines', 'number', 'Kısa açıklama en fazla satır', array( 'min' => 1, 'max' => 3 ) ),
				$f( 'card.title_lines', 'number', 'Ürün adı en fazla satır', array( 'min' => 1, 'max' => 3 ) ),
				$f( 'card.show_tax', 'toggle', 'Fiyatın yanında "KDV dahil" etiketi' ),
				$f( 'card.show_stock', 'toggle', 'Stok durumu satırı (Stokta / Son N ürün / Tükendi)' ),
				$f( 'card.show_ship', 'toggle', 'Kargo süresi satırı ("N iş günü içinde kargoda")' ),
				$f( 'card.ratio', 'select', 'Görsel oranı', array( 'options' => array( array( 'value' => '1', 'label' => 'Kare (1:1)' ), array( 'value' => '4-5', 'label' => 'Dikey (4:5)' ), array( 'value' => '4-3', 'label' => 'Yatay (4:3)' ) ) ) ),
				$f( 'card.badge_sale', 'toggle', 'İndirim oranı etiketi (fiyatın başında %N)' ),
				$f( 'card.badge_new', 'toggle', '"Yeni" rozeti' ),
				$f( 'card.badge_low_stock', 'toggle', '"Son N ürün" rozeti' ),
				$f( 'card.badge_free_shipping', 'toggle', '"Kargo bedava" rozeti' ),
				$f( 'card.badge_best_seller', 'toggle', '"Çok satan" rozeti' ),
				$f( 'card.badge_price_drop', 'toggle', '"Fiyatı düştü" rozeti' ),
				$f( 'card.new_days', 'number', '"Yeni" rozeti (gün)', array( 'min' => 0, 'max' => 365 ) ),
				$f( 'card.low_stock', 'number', '"Son N ürün" eşiği', array( 'min' => 0, 'max' => 50 ) ),
				$f( 'archive.variant', 'select', 'Filtre yerleşimi', array( 'options' => $variants( 'archive-body' ), 'cards' => 'archive-body' ) ),
				$f( 'archive.per_page', 'number', 'Sayfa başına ürün', array( 'min' => 8, 'max' => 96 ) ),
				$f( 'archive.subcat_tiles', 'toggle', 'Kategori sayfasında alt kategori kutuları (WooCommerce "Görüntüleme türü" ayarına göre). Kapalıyken her kategoride ürünler listelenir; alt kategoriler üstteki çiplerde ve sol menüde' ),
				$f( 'archive.columns', 'number', 'Yan yana ürün — masaüstü', array( 'min' => 2, 'max' => 6 ) ),
				$f( 'archive.columns_tablet', 'number', 'Yan yana ürün — tablet', array( 'min' => 2, 'max' => 4 ) ),
				$f( 'archive.columns_mobile', 'number', 'Yan yana ürün — telefon', array( 'min' => 1, 'max' => 3 ) ),
				$f( 'archive.lists', 'repeater', 'Ürün listesi sayfaları (kategori gibi filtreli; adres: siteadi/adres)', array( 'max' => 10, 'fields' => array( array( 'key' => 'slug', 'type' => 'text', 'label' => 'Adres (ör. cok-satanlar)' ), array( 'key' => 'title', 'type' => 'text', 'label' => 'Başlık' ), array( 'key' => 'type', 'type' => 'select', 'options' => array( array( 'value' => 'best', 'label' => 'Çok satanlar' ), array( 'value' => 'new', 'label' => 'Yeni ürünler' ), array( 'value' => 'sale', 'label' => 'İndirimdekiler' ), array( 'value' => 'lowstock', 'label' => 'Son fırsatlar (az stok)' ), array( 'value' => 'bundle', 'label' => 'Çok Al Az Öde' ), array( 'value' => 'freeship', 'label' => 'Ücretsiz kargo' ), array( 'value' => 'campaign', 'label' => 'Kampanyalar (hepsi)' ) ), 'default' => 'best' ), array( 'key' => 'text', 'type' => 'text', 'label' => 'Kısa açıklama' ) ) ) ),
				$f( 'archive.oos', 'select', 'Stokta olmayan ürünler', array( 'options' => array( array( 'value' => '', 'label' => 'WooCommerce ayarına göre' ), array( 'value' => 'show', 'label' => 'Normal sırada göster' ), array( 'value' => 'last', 'label' => 'Listenin sonuna at' ), array( 'value' => 'hide', 'label' => 'Gizle' ) ) ) ),
				$f( 'archive.noimg_last', 'toggle', 'Fotoğrafı olmayan ürünleri sona at (kategori, arama, listeler, vitrinler, öneriler)' ),
				$f( 'archive.lowstock_max', 'number', '"Son fırsatlar" listesi ve vitrini: stoğu bu sayının altında olan ürünler', array( 'min' => 2, 'max' => 100 ) ),
				$f( 'archive.pagination', 'select', 'Sayfalama', array( 'options' => array( array( 'value' => 'load_more', 'label' => 'Daha fazla yükle' ), array( 'value' => 'numbers', 'label' => 'Numaralı' ) ) ) ),
				$f( 'archive.desc_pos', 'select', 'Kategori açıklaması', array( 'options' => array( array( 'value' => 'after', 'label' => 'Listenin altında' ), array( 'value' => 'before', 'label' => 'Başlığın altında' ) ) ) ),
			), SettingGroups::CATALOG ),
		),
		'product' => array(
			'title'  => 'Ürün sayfası',
			'fields' => SettingGroups::assign( array(
				$f( 'product.variant', 'select', 'Galeri', array( 'options' => $variants( 'product-body' ), 'cards' => 'product-body' ) ),
				$f( 'product.gallery_max', 'number', 'Galeri en fazla genişlik (px, masaüstü; 0 = sütunu doldurur)', array( 'min' => 0, 'max' => 1200 ) ),
				$f( 'product.gallery_pad', 'number', 'Görselin etrafındaki boşluk (%)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.gallery_upscale', 'toggle', 'Küçük fotoğrafları kutuyu dolduracak kadar büyüt (kapalıysa kendi boyutunda, net gösterilir)' ),
				$f( 'product.show_brand', 'toggle', 'Marka (ürün adının altında, logo ya da ad)' ),
				$f( 'product.show_sku', 'toggle', 'Ürün kodu (marka satırında)' ),
				$f( 'product.show_barcode', 'toggle', 'Barkod (marka satırında)' ),
				$f( 'product.show_excerpt', 'toggle', 'Kısa açıklama' ),
				$f( 'product.show_tax', 'toggle', 'Fiyatın yanında "KDV dahil" notu' ),
				$f( 'product.show_stock', 'toggle', 'Stok durumu satırı' ),
				$f( 'product.show_cutoff', 'toggle', '"Bugün kargoda — kalan süre" satırı (Mağaza bilgilerinde kesim saati varsa)' ),
				$f( 'product.delivery_box', 'toggle', 'Teslimat kutusu (Sepete Ekle altında: "1 sa 52 dk içinde sipariş verirsen bugün kargoda", tahmini teslim günü, teslimat ili seçimi) — açıkken PivoXML\'in "X iş günü içinde kargoda" satırı ve kesim saati sayacı gizlenir. Stokta olmayan, ön siparişli ve mağazadan uzun hazırlık süreli üründe kutu çıkmaz (eski satırlar kalır). Süreler Mağaza bilgilerindeki kesim saati ve kargoya veriliş süresinden; resmi tatiller ve bayramlar otomatik' ),
				$f( 'product.dbox.logo', 'image', '— Kargo firması logosu (yoksa kamyon simgesi)' ),
				$f( 'product.dbox.carrier', 'text', '— Kargo firması adı (logonun açıklaması)' ),
				$f( 'product.dbox.origin', 'select', '— Gönderim ili', array( 'options' => $il_opts ) ),
				$f( 'product.dbox.saturday', 'toggle', '— Cumartesi de kargoya verilir' ),
				$f( 'product.dbox.deliver_sat', 'toggle', '— Kargo cumartesi teslim eder (pazar hiç sayılmaz)' ),
				$f( 'product.dbox.closed', 'textarea', '— Ek kapalı günler — kargo çıkışı ve teslimat olmayan günler, her satıra bir tarih (YYYY-AA-GG, ör. 2026-12-31). Resmi tatiller ve bayram arifeleri zaten sayılır' ),
				$f( 'product.dbox.same_min', 'number', '— Yol süresi, aynı il: en az (gün)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.dbox.same_max', 'number', '— Yol süresi, aynı il: en çok (gün)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.dbox.region_min', 'number', '— Yol süresi, aynı bölge: en az (gün)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.dbox.region_max', 'number', '— Yol süresi, aynı bölge: en çok (gün)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.dbox.other_min', 'number', '— Yol süresi, diğer iller: en az (gün)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.dbox.other_max', 'number', '— Yol süresi, diğer iller: en çok (gün)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.dbox.far_min', 'number', '— Yol süresi, Doğu ve Güneydoğu Anadolu: en az (gün)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.dbox.far_max', 'number', '— Yol süresi, Doğu ve Güneydoğu Anadolu: en çok (gün)', array( 'min' => 0, 'max' => 15 ) ),
				$f( 'product.summary_order', 'order', 'Ürün özeti sırası (sağ sütun) — yukarı/aşağı oklarla sıralayın; "Varsayılan sıra" bugünkü düzene döner. PivoXML eklentisinin kartları (ücretsiz kargo rozeti, teslimat satırı, Yapay zekâya sor, WhatsApp, Yetkili satıcı) kendi yerlerinde kalır: hangi bileşenler arasında duruyorlarsa o sırada. Her satırdaki "Göster" anahtarı kapatılan bileşen ürün sayfasında hiç basılmaz; kendi ayrı ayarı olan bileşen (etiketinde yazar) İKİSİ DE açıkken görünür. Ürün adı, fiyat ve Sepete ekle formu gizlenemez (Google Merchant)', array( 'options' => SummaryOrder::options(), 'hide' => 'product.summary_hidden' ) ),
				// Göster/gizle listesi: kendi satırı çizilmez, "Ürün özeti sırası"nın satırlarındaki anahtarlarla düzenlenir ('in').
				// PivoXML paneli eşleşmeyi yol adından kurar: X_order ↔ X_hidden (eklenti şemada ek anahtar taşımaz).
				$f( 'product.summary_hidden', 'checks', 'Ürün özetinde gizlenen bileşenler', array( 'options' => SummaryOrder::hide_options(), 'in' => 'product.summary_order' ) ),
				$f( 'product.show_actions', 'toggle', 'Favori / karşılaştır / paylaş düğmeleri satırı' ),
				$f( 'product.act_wish', 'toggle', '— Favorilere ekle' ),
				$f( 'product.act_compare', 'toggle', '— Karşılaştır (yalnız Mağaza modu → "Ürün karşılaştırma" AÇIKKEN görünür)' ),
				$f( 'product.act_share', 'toggle', '— Paylaş' ),
				$f( 'product.act_whatsapp', 'toggle', '— WhatsApp\'ta gönder' ),
				$f( 'product.show_meta', 'toggle', 'Alt bilgi satırları (Stok kodu, Kategori, Etiketler, Marka)' ),
				$f( 'product.show_trust', 'toggle', 'Güven kutuları (güvenli ödeme, kargo, iade, fatura)' ),
				$f( 'product.rating', 'select', 'Ürün adının altında müşteri puanı yıldızları (tıklayınca Değerlendirmeler sekmesine gider)', array( 'options' => $rating_opts ) ),
				$f( 'product.stock_bar_max', 'number', 'Stok çubuğu: stok bu sayının altındaysa "Son N ürün" çubuğu (0 = gizli)', array( 'min' => 0, 'max' => 200 ) ),
				$f( 'product.sticky_bar', 'toggle', 'Yapışkan satın alma çubuğu' ),
				$f( 'product.buy_now', 'toggle', '"Hemen Al" düğmesi' ),
				$f( 'product.ship_line', 'toggle', 'Fiyat altında ücretsiz kargo satırı' ),
				$f( 'product.show_relations', 'toggle', 'Uyumlu ürünler kutusu (sepete ekle altında)' ),
				$f( 'product.show_colors', 'toggle', 'Renk seçenekleri (aynı ürünün diğer renkleri adından otomatik bulunur; yalnız adı tek renk kelimesiyle ayrılan, aynı marka ve kategorideki ürünler)' ),
				$f( 'product.color_style', 'select', 'Renk seçeneklerinin görünümü', array( 'options' => array( array( 'value' => 'photo', 'label' => 'Ürün fotoğrafı (kare)' ), array( 'value' => 'photo_round', 'label' => 'Ürün fotoğrafı (yuvarlak)' ), array( 'value' => 'photo_name', 'label' => 'Fotoğraf + renk adı' ), array( 'value' => 'dot', 'label' => 'Yuvarlak renk kutusu' ), array( 'value' => 'name', 'label' => 'Yalnız renk adı' ) ) ) ),
				$f( 'product.show_alternatives', 'toggle', '"Bu ürünün alternatifleri" bölümü (ürün stoktayken)' ),
				$f( 'product.show_alternatives_oos', 'toggle', '"Stokta olan alternatifler" kutusu (ürün tükendiğinde)' ),
				$f( 'product.show_together', 'toggle', '"Sıkça birlikte alınanlar" bölümü' ),
				$f( 'product.video_place', 'select', 'Galeride ürün videoları', array( 'options' => array( array( 'value' => 'button', 'label' => 'Görselin köşesinde "Videoyu İzle" düğmesi' ), array( 'value' => 'thumbs', 'label' => 'Küçük resimlerin sonunda video kutusu ("3 video")' ), array( 'value' => 'slide', 'label' => 'Görsellerin arasında (galeride oynar)' ) ) ) ),
				$f( 'product.member_box', 'toggle', '"Üye ol" kutusu (Kampanyalar\'da üyelik kampanyası varken: ilk sipariş indirimi / hediye kupon)' ),
				$f( 'product.video_gallery', 'select', '"Ürün videoları" galerisi (açıklamanın altında; PivoXML\'den gelen videolar)', array( 'options' => array( array( 'value' => 'multi', 'label' => 'Birden çok video varsa' ), array( 'value' => 'always', 'label' => 'Tek video olsa da' ), array( 'value' => 'off', 'label' => 'Gösterme (yalnız görseldeki "Videoyu İzle")' ) ) ) ),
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
				$f( 'product.delivery_tab', 'richtext', '"Teslimat ve iade" sekmesi — biçimli metin (kalın, liste, bağlantı). {kargo_firmasi}, {ucretsiz_kargo_esigi}, {hazirlik_gunu}, {iade_suresi} gibi yer tutucular mağaza bilgilerinden dolar; bilgisi eksik paragraf/madde gizlenir' ),
				$f( 'product.trust', 'repeater', 'Güven kutuları (ürün sayfası, sepet ve ödeme). Bağlantı verilirse kutu o sayfaya gider (ör. iade koşulları). {ucretsiz_kargo_esigi}, {kargo_firmasi}, {iade_suresi} gibi yer tutucular mağaza bilgilerinden dolar', array( 'max' => 6, 'fields' => array( array( 'key' => 'icon', 'type' => 'icon', 'default' => 'check' ), array( 'key' => 'title', 'type' => 'text' ), array( 'key' => 'text', 'type' => 'text' ), array( 'key' => 'url', 'type' => 'link' ) ) ) ),
			), SettingGroups::PRODUCT ),
		),
		'cart'    => array(
			'title'  => 'Sepet ve ödeme',
			'fields' => array(
				$f( 'cart.page_suggest', 'number', 'Sepet sayfasında önerilen ürün sayısı ("Ücretsiz kargo için … kaldı", 0 = gizli)', array( 'min' => 0, 'max' => 12 ) ),
				$f( 'cart.drawer_suggest', 'number', 'Sağdan açılan sepette önerilen ürün sayısı (0 = gizli)', array( 'min' => 0, 'max' => 8 ) ),
				$f( 'cart.featured', 'products', 'Sepet önerilerinde öne çıkan ürünler (sağdan açılan sepet ve sepet sayfası). Stokta olup sepette olmayanlar önce gösterilir; ücretsiz kargoya kalan tutarı tamamlayanlar öne alınır, kalan yerleri otomatik öneriler doldurur', array( 'max' => 24, 'placeholder' => 'Ürün kimlikleri, virgülle (ör. 120, 87)' ) ),
				$f( 'cart.drawer_freebar', 'toggle', 'Sağdan açılan sepette "Ücretsiz kargoya X kaldı" çubuğu' ),
				$f( 'cart.pop', 'toggle', 'Sepette ilgi mesajları — ürün satırında birkaç saniyede bir değişen "Son 7 günde N kişi sepetine ekledi", "Son 30 günde N adet satıldı", "N kişi favorilerine ekledi", "Stokta son N adet". Yalnız gerçek veri; sayaçlar açıldıktan sonra birikir' ),
				$f( 'cart.pop_min', 'number', 'İlgi mesajı en az sayı (altındaysa o mesaj gösterilmez)', array( 'min' => 1, 'max' => 100 ) ),
				$f( 'cart.pop_low', 'number', '"Stokta son N adet" eşiği', array( 'min' => 1, 'max' => 100 ) ),
				$f( 'texts.pop_adds', 'text', 'Mesaj: sepete ekleyenler ({kisi}, {gun})' ),
				$f( 'texts.pop_sold', 'text', 'Mesaj: satış ({adet})' ),
				$f( 'texts.pop_wish', 'text', 'Mesaj: favoriye ekleyenler ({kisi}, {gun})' ),
				$f( 'texts.pop_low', 'text', 'Mesaj: az stok ({adet})' ),
				$f( 'cart.empty_button', 'toggle', 'Sepet sayfasında "Sepeti boşalt" düğmesi' ),
				$f( 'cart.empty_text', 'textarea', 'Sepet boşken gösterilecek metin (sepet sayfası ve sağdan açılan sepet; boş = standart metin)' ),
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
		'perf'    => array(
			'title'  => 'Hız',
			'intro'  => 'Sayfa açılışını ve sayfalar arası geçişi hızlandıran ayarlar. Tema, sunucu ya da önbellek eklentisinden bağımsız çalışır (VPS de paylaşımlı hosting de).',
			'fields' => array(
				$f( 'perf.speculation', 'select', 'Sayfa geçişlerini hızlandır (fareyle üzerine gelinen sayfa önceden hazırlanır; sepet, ödeme ve hesap sayfaları hariç)', array( 'options' => array( array( 'value' => 'prefetch', 'label' => 'Önceden indir (önerilen — güvenli, hızlı)' ), array( 'value' => 'prerender', 'label' => 'Önceden çiz (anında açılır; sunucuya biraz daha yük, bazı ziyaret sayaçları önceden sayabilir)' ), array( 'value' => 'off', 'label' => 'Kapalı (WordPress varsayılanı: yalnız tıklarken)' ) ) ) ),
				$f( 'perf.delay_tags', 'toggle', 'Google etiketlerini (GA4, Ads) ziyaretçinin ilk dokunuşuna ya da 5 saniyeye kadar beklet — sipariş tamamlandı sayfasında hemen yüklenir' ),
			),
		),
		'account' => array(
			'title'  => 'Giriş ve üyelik',
			'intro'  => 'Header\'daki hesap simgesi sağdan açılan giriş/üye ol panelini açar. Üye olmayı WooCommerce → Ayarlar → Hesaplar ve gizlilik\'ten açıp kapatabilirsiniz.',
			'fields' => array(
				$f( 'account.terms_page', 'select', 'Üyelik sözleşmesi sayfası (seçilirse kayıtta onay kutusu zorunlu)', array( 'options' => $pages ) ),
				$f( 'account.kvkk_page', 'select', 'KVKK aydınlatma metni sayfası', array( 'options' => $pages ) ),
				$f( 'account.google_on', 'toggle', 'Google ile giriş — giriş ve üye ol formlarında "Google ile devam et" düğmesi (Client ID ve gizli anahtar girilince görünür)' ),
				$f( 'account.google_client_id', 'text', 'Google Client ID — Google Cloud Console → API\'ler ve Hizmetler → Kimlik bilgileri → OAuth istemci kimliği (Web uygulaması). Yetkili yönlendirme adresi: ' . ( function_exists( 'pm_google_redirect_uri' ) ? pm_google_redirect_uri() : '' ) ),
				$f( 'account.google_secret', 'text', 'Google Client Secret (gizli anahtar) — ayar yedeğine (dışa aktarma) dahil edilmez', array( 'secret' => true ) ),
				$f( 'account.title', 'text', 'Avantajlar başlığı' ),
				$f( 'account.benefits', 'repeater', 'Üyelik avantajları (yalnız gerçekten sunduklarınızı yazın)', array( 'max' => 6, 'fields' => array( array( 'key' => 'icon', 'type' => 'icon', 'default' => 'check' ), array( 'key' => 'title', 'type' => 'text' ), array( 'key' => 'text', 'type' => 'text' ) ) ) ),
			),
		),
		'shop'    => array(
			'title'  => 'Mağaza modu',
			'intro'  => 'Fiyat ve satın alma görünürlüğü ile karşılaştırma. Katalog modu ya da "üye girişi olmadan fiyat yok" açıkken Google Merchant ürün beslemesini durdurun (fiyatı görünmeyen ürün reklamda gösterilemez).',
			'fields' => array(
				$f( 'shop.catalog', 'toggle', 'Katalog modu — tüm fiyatlar, sepete ekle düğmeleri, sepet ve ödeme gizlenir (yöneticiler normal görür)' ),
				$f( 'shop.catalog_text', 'text', 'Katalog modunda fiyat yerine gösterilecek metin (ör. Fiyat için bizi arayın; boş = hiçbir şey)' ),
				$f( 'shop.login_prices', 'toggle', 'Üye girişi yapmadan fiyat gösterme — misafire fiyat ve sepete ekle yerine giriş çağrısı' ),
				$f( 'shop.login_text', 'text', 'Giriş çağrısı metni' ),
				$f( 'compare.enabled', 'toggle', 'Ürün karşılaştırma (ANA ANAHTAR) — açıkken ürün kartlarında, ürün sayfasında ve üst menüde "Karşılaştır" görünür (kart ve ürün sayfasındaki ayrı düğme ayarlarına göre); sağdan açılan liste, teknik özellik tablosu' ),
				$f( 'compare.max', 'number', 'En fazla karşılaştırılacak ürün', array( 'min' => 2, 'max' => 6 ) ),
				$f( 'compare.slug', 'text', 'Karşılaştırma sayfasının adresi (siteadi/adres)' ),
			),
		),
		'price'   => array(
			'title'  => 'Fiyat gösterimleri',
			'intro'  => 'En az adetle satılan ürünlerde (ör. en az 10 adet) fiyatın nasıl gösterileceği. "Adet fiyatı" seçeneğinde Google beslemesi adet fiyatıyla kalır; "Paket toplamı" seçeneğinde site, yapısal veri ve Google beslemesi aynı toplamı gösterir (Google kuralı: tek adet satılamıyorsa en az adedin toplam fiyatı gönderilir).',
			'fields' => array(
				$f( 'shop.pack', 'select', 'En az adetle satılan ürünler (ör. en az 10 adet)', array( 'options' => array( array( 'value' => 'off', 'label' => 'Ek gösterim yok' ), array( 'value' => 'unit', 'label' => 'Adet fiyatı + altında "En az 10 adet · Sepete 195,60 ₺ eklenir" (Google beslemesi değişmez)' ), array( 'value' => 'total', 'label' => 'Paket toplamı her yerde (site, yapısal veri ve Google beslemesi aynı toplam)' ) ) ) ),
				$f( 'texts.pack_unit_note', 'text', 'Adet fiyatı modu: kart/liste notu ({adet} = en az adet, {toplam} = sepete eklenecek tutar, {birim} = adet fiyatı)' ),
				$f( 'texts.pack_unit_note_pd', 'text', 'Adet fiyatı modu: ürün sayfası notu' ),
				$f( 'texts.pack_note', 'text', 'Paket toplamı modu: kart/liste notu ({paket} = 10\'lu, {birim} = adet fiyatı)' ),
				$f( 'texts.pack_note_pd', 'text', 'Paket toplamı modu: ürün sayfası notu' ),
				$f( 'texts.pack_title', 'text', 'Paket toplamı modu: Google ürün başlığına eklenen ek (boş = eklenmez)' ),
			),
		),
		'camp_page' => array(
			'title'  => 'Kampanyalar sayfası',
			'intro'  => 'siteadi/kampanyalar/ sayfası temanın kendi sayfasıdır (WordPress → Sayfalar listesinde yer almaz); kartlar Pazarlama → Kampanyalar\'daki yayındaki kampanyalardan ve Çok Al Az Öde / Ücretsiz kargo listelerinden oluşur.',
			'fields' => array(
				$f( 'texts.camp_archive_title', 'text', 'Sayfa başlığı' ),
				$f( 'texts.camp_archive_sub', 'textarea', 'Başlığın altındaki yazı (boş = gizli)' ),
				$f( 'camp_page.form', 'select', 'Bülten (e-posta kayıt) formu', array( 'options' => array( array( 'value' => 'top', 'label' => 'Kampanyaların üstünde' ), array( 'value' => 'bottom', 'label' => 'Kampanyaların altında' ), array( 'value' => 'off', 'label' => 'Gösterme' ) ) ) ),
				$f( 'camp_page.seo_title', 'text', 'SEO başlığı — Google\'da ve tarayıcı sekmesinde görünen başlık (boş = "Kampanyalar – site adı")' ),
				$f( 'camp_page.seo_desc', 'textarea', 'Meta açıklama — Google sonuçlarında başlığın altındaki yazı (ideal 120–160 karakter; boş = SEO eklentisinin ayarı)' ),
			),
		),
		'cookie'  => array(
			'title'  => 'Çerez yönetimi',
			'intro'  => 'Çerez izin şeridi/kutusu. "Kabul et", "Yalnız gerekli" ve (açıksa) "Tercihler" ile analiz/reklam ayrı ayrı seçilir; seçim Google İzin Modu v2\'ye iletilir. İçeriği örten tam ekran pencere kullanılmaz (Google Merchant). Ziyaretçi seçimini sonradan footer\'daki "Gizlilik tercihleri" bağlantısından değiştirebilir.',
			'fields' => array(
				$f( 'cookie-notice.props.enabled', 'toggle', 'Çerez bildirimi göster' ),
				$f( 'cookie-notice.variant', 'select', 'Görünüm', array( 'options' => array( array( 'value' => 'bar', 'label' => 'Alt şerit' ), array( 'value' => 'box', 'label' => 'Köşe kutusu' ) ) ) ),
				$f( 'cookie-notice.props.position', 'select', 'Konum', array( 'options' => array( array( 'value' => 'center', 'label' => 'Ortada' ), array( 'value' => 'left', 'label' => 'Solda' ), array( 'value' => 'right', 'label' => 'Sağda' ) ) ) ),
				$f( 'cookie-notice.props.title', 'text', 'Başlık (boş = başlıksız)' ),
				$f( 'cookie-notice.props.text', 'textarea', 'Metin' ),
				$f( 'cookie-notice.props.link', 'link', 'Çerez politikası bağlantısı (boş = WordPress gizlilik sayfası)' ),
				$f( 'texts.cookie_accept', 'text', '"Kabul et" düğmesi' ),
				$f( 'texts.cookie_necessary', 'text', '"Yalnız gerekli" düğmesi' ),
				$f( 'cookie-notice.props.prefs', 'toggle', '"Tercihler" düğmesi (analiz ve reklam çerezlerini ayrı ayrı seçme)' ),
				$f( 'texts.cookie_prefs', 'text', '"Tercihler" düğmesi metni' ),
				$f( 'texts.cookie_save', 'text', '"Seçimi kaydet" düğmesi' ),
				$f( 'texts.cookie_necessary_t', 'text', 'Zorunlu çerezler başlığı' ),
				$f( 'texts.cookie_necessary_d', 'text', 'Zorunlu çerezler açıklaması' ),
				$f( 'texts.cookie_analytics_t', 'text', 'Analiz çerezleri başlığı' ),
				$f( 'cookie-notice.props.analytics', 'text', 'Analiz çerezleri açıklaması' ),
				$f( 'texts.cookie_marketing_t', 'text', 'Reklam çerezleri başlığı' ),
				$f( 'cookie-notice.props.marketing', 'text', 'Reklam çerezleri açıklaması' ),
				$f( 'cookie-notice.props.bg', 'color', 'Arka plan rengi' ),
				$f( 'cookie-notice.props.fg', 'color', 'Yazı rengi' ),
			),
		),
		'blog'    => array(
			'title'  => 'Blog',
			'intro'  => 'Blog listesi (yazılar sayfası, kategori/etiket arşivleri) ve tek yazı sayfası. Sayfa başına yazı sayısı: Ayarlar → Okuma.',
			'fields' => array(
				$f( 'blog.layout', 'select', 'Liste düzeni', array( 'options' => array( array( 'value' => 'grid', 'label' => 'Izgara' ), array( 'value' => 'list', 'label' => 'Liste (görsel solda)' ), array( 'value' => 'magazine', 'label' => 'Dergi (ilk yazı büyük)' ) ) ) ),
				$f( 'blog.columns', 'number', 'Izgarada yan yana yazı (masaüstü)', array( 'min' => 2, 'max' => 4 ) ),
				$f( 'blog.card', 'select', 'Kart stili', array( 'options' => array( array( 'value' => 'shadow', 'label' => 'Gölgeli' ), array( 'value' => 'border', 'label' => 'Çerçeveli' ), array( 'value' => 'plain', 'label' => 'Sade' ), array( 'value' => 'overlay', 'label' => 'Görsel üstünde yazı' ) ) ) ),
				$f( 'blog.ratio', 'select', 'Kart görsel oranı', array( 'options' => array( array( 'value' => '16/10', 'label' => '16:10' ), array( 'value' => '16/9', 'label' => '16:9' ), array( 'value' => '4/3', 'label' => '4:3' ), array( 'value' => '1/1', 'label' => 'Kare' ) ) ) ),
				$f( 'blog.cats', 'toggle', 'Listenin üstünde kategori çipleri' ),
				$f( 'blog.excerpt', 'toggle', 'Kartta özet' ),
				$f( 'blog.date', 'toggle', 'Kartta tarih' ),
				$f( 'blog.author', 'toggle', 'Kartta yazar' ),
				$f( 'blog.read_time', 'toggle', 'Okuma süresi' ),
				$f( 'blog.single_image', 'select', 'Yazı sayfası: öne çıkan görsel', array( 'options' => array( array( 'value' => 'contained', 'label' => 'Metin genişliğinde' ), array( 'value' => 'wide', 'label' => 'Geniş' ), array( 'value' => 'hidden', 'label' => 'Gösterme' ) ) ) ),
				$f( 'blog.font_size', 'number', 'Yazı sayfası: metin boyutu (px)', array( 'min' => 15, 'max' => 22 ) ),
				$f( 'blog.single_toc', 'toggle', 'Yazı sayfası: içindekiler (H2/H3 başlıklardan)' ),
				$f( 'blog.single_progress', 'toggle', 'Yazı sayfası: üstte okuma ilerleme çubuğu' ),
				$f( 'blog.single_author', 'toggle', 'Yazı sayfası: yazar kutusu' ),
				$f( 'blog.single_tags', 'toggle', 'Yazı sayfası: etiketler' ),
				$f( 'blog.single_share', 'toggle', 'Yazı sayfası: paylaş düğmesi' ),
				$f( 'blog.single_sidebar', 'select', 'Yazı sayfası: kenar çubuğu (kategoriler, son yazılar)', array( 'options' => array( array( 'value' => 'right', 'label' => 'Sağda' ), array( 'value' => 'none', 'label' => 'Gösterme' ) ) ) ),
				$f( 'blog.single_related', 'number', 'Yazı sayfası: "Diğer yazılar" sayısı (0 = gizli)', array( 'min' => 0, 'max' => 6 ) ),
			),
		),
		'maintenance' => array(
			'title'  => 'Bakım modu',
			'intro'  => 'Açıkken ziyaretçiler bakım sayfasını görür (arama motorlarına "geçici olarak kapalı" — 503 — bildirilir, sıralama etkilenmez). Giriş yapmış yöneticiler siteyi normal görür. Ödeme bildirimleri, ürün beslemesi ve yönetim paneli çalışmaya devam eder.',
			'fields' => array(
				$f( 'maintenance.enabled', 'toggle', 'Bakım modu' ),
				$f( 'maintenance.title', 'text', 'Başlık' ),
				$f( 'maintenance.text', 'textarea', 'Açıklama' ),
				$f( 'maintenance.until', 'text', 'Geri sayım: açılış zamanı (GG.AA.YYYY SS:DD, ör. 01.11.2026 09:00; boş = sayaç yok)' ),
				$f( 'maintenance.contact', 'toggle', 'İletişim bilgileri (telefon, WhatsApp, e-posta — Mağaza bilgilerinden)' ),
				$f( 'maintenance.social', 'toggle', 'Sosyal medya bağlantıları (Footer stili → Sosyal bağlantılar)' ),
				$f( 'maintenance.image', 'image', 'Arka plan görseli (boş = renk)' ),
				$f( 'maintenance.bg', 'color', 'Arka plan rengi' ),
				$f( 'maintenance.accent', 'color', 'Vurgu rengi (boş = ana renk)' ),
			),
		),
		'code'    => array(
			'title'  => 'Özel kod (CSS/JS)',
			'intro'  => 'Yalnız ne yaptığınızı biliyorsanız. CSS etiketsiz yazılır (<style> gerekmez), JavaScript de etiketsiz (<script> gerekmez). Cihaz alanları ekran genişliğine göre uygulanır: masaüstü ≥ 1024 px, tablet 768–1023 px, telefon < 768 px, yatay telefon = telefon boyutunda yatay ekran. Kaydetmek için tam yönetici yetkisi (HTML düzenleme) gerekir.',
			'fields' => array(
				$f( 'code.css_global', 'code', 'CSS — tüm cihazlar' ),
				$f( 'code.css_desktop', 'code', 'CSS — masaüstü' ),
				$f( 'code.css_tablet', 'code', 'CSS — tablet' ),
				$f( 'code.css_landscape', 'code', 'CSS — yatay telefon' ),
				$f( 'code.css_mobile', 'code', 'CSS — telefon' ),
				$f( 'code.css_admin', 'code', 'CSS — yönetim paneli' ),
				$f( 'code.js_head', 'code', 'JavaScript — sayfa başında (<head>, ör. doğrulama kodları)' ),
				$f( 'code.js_footer', 'code', 'JavaScript — sayfa sonunda (tüm cihazlar)' ),
				$f( 'code.js_desktop', 'code', 'JavaScript — yalnız masaüstü (≥ 1024 px)' ),
				$f( 'code.js_mobile', 'code', 'JavaScript — yalnız telefon ve tablet (< 1024 px)' ),
				$f( 'code.js_admin', 'code', 'JavaScript — yönetim paneli' ),
			),
		),
		'footer'  => array(
			'title'  => 'Footer stili',
			'fields' => array(
				$f( 'footer.variant', 'select', 'Footer stili', array( 'options' => $variants( 'footer' ), 'cards' => 'footer' ) ),
				$f( 'footer.props.about', 'textarea', 'Kısa tanıtım' ),
				$f( 'footer.props.payments', 'text', 'Ödeme yöntemleri (virgülle; görsel seçilirse görsel gösterilir)' ),
				$f( 'footer.pay_image', 'image', 'Ödeme yöntemleri görseli (kart logoları; ör. Visa/Mastercard/Troy şeridi)' ),
				$f( 'footer.copyright', 'text', 'Telif satırı ({yil} = bu yıl, {unvan} = ticari ünvan, {site} = site adı)' ),
				$f( 'footer.credit', 'link', 'İmza / "Design by" bağlantısı (ör. Design by Pivo → https://…; boş = gizli)' ),
				$f( 'footer.props.social', 'repeater', 'Sosyal bağlantılar', array( 'max' => 6, 'fields' => array( array( 'key' => 'icon', 'type' => 'select', 'options' => array( 'brand-instagram', 'brand-facebook', 'brand-youtube', 'brand-x', 'brand-linkedin', 'brand-whatsapp' ), 'default' => 'brand-instagram' ), array( 'key' => 'url', 'type' => 'link' ) ) ) ),
			),
		),
	) );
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
			$submenu['pivomart'][] = array( $title, 'edit_theme_options', 'admin.php?page=pivomart&tab=' . $k . ( 'layouts' === $k ? '&slot=other' : '' ) ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride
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
			if ( 'layouts' === $tab ) {
				return 'admin.php?page=pivomart&tab=layouts&slot=' . ( in_array( $slot, array( '', 'home', 'footer' ), true ) ? ( '' === $slot ? 'home' : $slot ) : 'other' );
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

/** Ayar ekranının görünümü: şema sekmesi, layouts, backup ya da cache. */
function pm_admin_view(): string {
	$tab = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : 'facts'; // phpcs:ignore WordPress.Security.NonceVerification
	if ( in_array( $tab, array( 'layouts', 'backup', 'cache', 'hb' ), true ) || isset( pm_admin_schema()[ $tab ] ) ) {
		return $tab;
	}
	return 'facts';
}

/** Tüm sekmelerin alanları: path → array( tab, fd ). */
/** Panelde dolu gizli alanın yerine gösterilen maske (değeri değiştirmek için üzerine yazılır). */
const PM_SECRET_MASK = '••••••••';

function pm_admin_fields( ?array $schema = null ): array {
	$out = array();
	foreach ( $schema ?? pm_admin_schema() as $tab => $t ) {
		foreach ( $t['fields'] as $fd ) {
			$out[ $fd['path'] ] = array( 'tab' => $tab, 'fd' => $fd );
		}
	}
	return $out;
}

/** Alanın varsayılanı (defaults.php; orada yoksa türün boş değeri — Schema ile aynı). */
function pm_admin_default( array $fd ) {
	if ( 0 === strpos( $fd['path'], 'texts.' ) && function_exists( 'pm_texts' ) ) { // Metin alanı: varsayılanı metin kaydından.
		return (string) ( pm_texts()[ substr( $fd['path'], 6 ) ]['d'] ?? '' );
	}
	$d = pm_get_path( Settings::defaults(), $fd['path'] );
	if ( null !== $d ) {
		return $d;
	}
	switch ( $fd['type'] ) {
		case 'number':
			return isset( $fd['min'] ) ? max( 0, $fd['min'] ) : 0;
		case 'toggle':
			return false;
		case 'image':
			return 0;
		case 'link':
			return array( 'url' => '', 'label' => '', 'new_tab' => false );
		case 'repeater':
			return array();
		default:
			return '';
	}
}

/**
 * Tek alanın temizlenmiş değeri — eski form (POST), panelden kayıt (AJAX) ve içe aktarma aynı kuralı kullanır.
 * Tekrarlayıcı eski formda JSON metni olarak gelir; panelden dizi olarak.
 */
function pm_admin_clean( array $fd, $v ) {
	if ( 'repeater' === $fd['type'] && ! is_array( $v ) ) {
		$v = json_decode( is_scalar( $v ) ? (string) $v : '', true );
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
	return $val;
}

/** Girdideki bilinen yolları temizleyip $saved'e yazar; yazılan yolları döndürür. Bilinmeyen yollar yok sayılır. */
function pm_admin_apply( array &$saved, array $input, array $fields ): array {
	$done = array();
	foreach ( $input as $path => $v ) {
		$path = (string) $path;
		if ( ! isset( $fields[ $path ] ) || ( ! empty( $fields[ $path ]['fd']['secret'] ) && PM_SECRET_MASK === $v ) ) {
			continue; // Maske geri geldiyse kayıtlı gizli değer korunur.
		}
		pm_set_path( $saved, $path, pm_admin_clean( $fields[ $path ]['fd'], $v ) );
		$done[] = $path;
	}
	return $done;
}

/** Kayıt + önbellek: pm_settings_saved (Settings::save), Cache::bump, LiteSpeed temizliği. */
function pm_admin_commit( array $saved ): void {
	Settings::save( $saved );
	Cache::bump( 'settings' );
	do_action( 'litespeed_purge_all' );
}

/** Kayıtlı (ham) ayar seçeneği. */
function pm_admin_saved(): array {
	$saved = get_option( Settings::OPTION, array() );
	return is_array( $saved ) ? $saved : array();
}

/** Google Merchant için ünvan/adres/telefon dolu mu. */
function pm_admin_merchant_ok(): bool {
	return Settings::get( 'facts.unvan' ) && Settings::get( 'facts.adres' ) && Settings::get( 'facts.telefon' );
}

/** Panelin istemci tarafı değerleri: path → güncel değer (varsayılanlarla birleşik). */
function pm_admin_values( array $fields ): array {
	$all = Settings::all();
	$out = array();
	foreach ( $fields as $path => $x ) {
		$v = pm_get_path( $all, $path );
		$v = null === $v ? pm_admin_default( $x['fd'] ) : $v;
		// Gizli alanlar (ör. Google gizli anahtarı) tarayıcıya gönderilmez: doluysa yalnız maske görünür.
		$out[ $path ] = ! empty( $x['fd']['secret'] ) && '' !== (string) $v ? PM_SECRET_MASK : $v;
	}
	return $out;
}

function pm_admin_page(): void {
	if ( ! current_user_can( 'edit_theme_options' ) ) {
		return;
	}
	$schema = pm_admin_schema();
	$view   = pm_admin_view();
	$msg    = isset( $_GET['pm_msg'] ) ? sanitize_key( wp_unslash( $_GET['pm_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$slot   = isset( $_GET['slot'] ) ? sanitize_text_field( wp_unslash( $_GET['slot'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$titles = array(
		'layouts' => 'home' === $slot || '' === $slot ? 'Anasayfa düzeni' : ( 'footer' === $slot ? 'Footer düzeni' : 'Diğer sayfa düzenleri' ),
		'backup'  => 'Yedekle / taşı',
		'cache'   => 'Önbellek',
		'hb'      => 'Header oluşturucu',
	);
	$title  = $titles[ $view ] ?? $schema[ $view ]['title'];
	$is_set = isset( $schema[ $view ] );
	$msgs   = array(
		'ok'      => array( 'success', 'Kaydedildi. Sitedeki tüm sayfalar güncellendi.' ),
		'err'     => array( 'error', 'Düzen kaydedilemedi: geçerli bir JSON değil.' ),
		'flushed' => array( 'success', 'Önbellek temizlendi. Site bir sonraki ziyarette yeniden oluşturulur.' ),
	);
	?>
	<div class="wrap pm-p" id="pm-p">
		<div class="pm-p-bar" id="pm-p-bar">
			<h1 class="pm-p-bar__t" id="pm-p-title"><?php echo esc_html( $title ); ?></h1>
			<a class="button pm-p-bar__site" href="<?php echo esc_url( home_url( '/' ) ); ?>" target="_blank" rel="noopener" title="Siteyi yeni sekmede aç"><span class="dashicons dashicons-external" aria-hidden="true"></span> Siteyi aç</a>
			<?php if ( $is_set ) : ?>
				<span class="pm-p-bar__st" id="pm-p-status" aria-live="polite"></span>
				<button type="button" class="button" id="pm-p-discard" hidden>Vazgeç</button>
				<button type="button" class="button button-primary" id="pm-p-save" disabled>Kaydet</button>
			<?php elseif ( 'layouts' === $view && 'other' !== $slot ) : ?>
				<button type="button" class="button button-primary" data-pm-submit="pm-le-form">Düzeni kaydet</button>
			<?php endif; ?>
		</div>
		<hr class="wp-header-end">
		<?php if ( isset( $msgs[ $msg ] ) ) : ?>
			<div class="notice notice-<?php echo esc_attr( $msgs[ $msg ][0] ); ?> is-dismissible"><p><?php echo esc_html( $msgs[ $msg ][1] ); ?></p></div>
		<?php endif; ?>
		<?php foreach ( Registry::errors() as $e ) : ?>
			<div class="notice notice-warning"><p><?php echo esc_html( 'Bileşen yüklenemedi — ' . $e ); ?></p></div>
		<?php endforeach; ?>
		<div class="notice notice-warning pm-p-merchant" id="pm-p-merchant"<?php echo pm_admin_merchant_ok() ? ' style="display:none"' : ''; ?>><p>Google Merchant uyumu için ticari ünvan, adres ve telefon "Mağaza bilgileri" bölümünde dolu olmalı.</p></div>
		<?php if ( $is_set ) : ?>
			<div id="pm-p-sections" class="pm-p-secs" data-view="<?php echo esc_attr( $view ); ?>"><p class="pm-p-loading">Ayarlar yükleniyor…</p></div>
			<noscript><div class="notice notice-error"><p>Bu ekran JavaScript gerektirir.</p></div></noscript>
		<?php elseif ( 'layouts' === $view ) : ?>
			<?php pm_admin_layouts(); ?>
		<?php elseif ( 'backup' === $view ) : ?>
			<?php pm_panel_backup_view(); ?>
		<?php elseif ( 'hb' === $view ) : ?>
			<?php pm_admin_hb(); ?>
		<?php else : ?>
			<div class="pm-p-card">
				<h2>Pivomart önbelleği</h2>
				<p>Tema, sayfaların bazı parçalarını (menüler, vitrinler, kategori listeleri) hızlı açılsın diye saklar. Ayar kaydettiğinizde ilgili parçalar zaten kendiliğinden yenilenir. Bir değişiklik sitede görünmüyorsa buradan tüm önbelleği temizleyebilirsiniz; LiteSpeed önbelleği de birlikte temizlenir.</p>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="pm_flush">
					<?php wp_nonce_field( 'pm_flush' ); ?>
					<?php submit_button( 'Önbelleği temizle', 'primary', 'submit', false ); ?>
				</form>
			</div>
		<?php endif; ?>
	</div>
	<?php
}

/* Eski form kaydı (admin-post). Panel AJAX ile kaydeder; bu uç geriye dönük uyumluluk için duruyor ve aynı temizliği kullanır. */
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
		$raw   = isset( $_POST['pm'] ) && is_array( $_POST['pm'] ) ? wp_unslash( $_POST['pm'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- pm_admin_clean ile temizlenir.
		$saved = pm_admin_saved();
		pm_admin_apply( $saved, $raw, pm_admin_fields( array( $tab => $schema[ $tab ] ) ) );
		pm_admin_commit( $saved );
		wp_safe_redirect( add_query_arg( array( 'page' => 'pivomart', 'tab' => $tab, 'pm_msg' => 'ok' ), admin_url( 'admin.php' ) ) );
		exit;
	}
);

/**
 * Sayfa düzenleri: form tabanlı düzenleyici (bölümler, bileşenler, alanlar; görsel seçici, kategori seçimi, ürün kaynağı).
 * Kaydetme pm_save_layout ile (Layout::validate + çizimde Schema temizliği). Ham JSON "Gelişmiş" altında durur.
 */
function pm_admin_layouts(): void {
	$slot  = isset( $_GET['slot'] ) ? sanitize_text_field( wp_unslash( $_GET['slot'] ) ) : 'home'; // phpcs:ignore WordPress.Security.NonceVerification
	$other = 'other' === $slot;
	if ( ! $other && ! Slots::valid_slot( $slot ) ) {
		$slot = 'home';
	}
	$name  = static function ( string $s ): string {
		$fixed = array( 'home' => 'Anasayfa', 'footer' => 'Footer', 'archive_top' => 'Kategori sayfası üstü', 'archive_bottom' => 'Kategori sayfası altı', 'product_bottom' => 'Ürün sayfası altı' );
		if ( isset( $fixed[ $s ] ) ) {
			return $fixed[ $s ];
		}
		if ( preg_match( '/^campaign:(.+)$/', $s, $m ) ) {
			return 'Kampanya: ' . $m[1];
		}
		return preg_match( '/^page:(\d+)$/', $s, $m ) ? 'Sayfa: ' . get_the_title( (int) $m[1] ) : $s;
	};
	// Anasayfa ve footer sol menüde; burada yalnız diğer düzenler (sayfalar, kategori/ürün sayfası ekleri) listelenir.
	if ( $other || ! in_array( $slot, array( 'home', 'footer' ), true ) ) {
		$slots = array();
		$used  = array();
		foreach ( get_posts( array( 'post_type' => Slots::TYPE, 'post_status' => 'publish', 'posts_per_page' => 100 ) ) as $p ) {
			$s = (string) get_post_meta( $p->ID, '_pm_slot', true );
			if ( Slots::valid_slot( $s ) && ! in_array( $s, array( 'home', 'footer' ), true ) ) {
				$slots[ $s ] = $name( $s );
				if ( preg_match( '/^page:(\d+)$/', $s, $m ) ) {
					$used[] = (int) $m[1];
				}
			}
		}
		asort( $slots, SORT_LOCALE_STRING );
		echo '<div class="pm-p-card pm-le-other"><p class="description">Bir sayfanın içeriğini bölümlerle (banner, vitrin, metin…) kurmak için düzenini seçin. Düzeni olan sayfalarda bu düzen sayfa içeriğinin yerine gösterilir.</p>';
		if ( $slots ) {
			echo '<p class="pm-le-slots">';
			foreach ( $slots as $s => $label ) {
				echo '<a class="button' . ( $s === $slot ? ' button-primary' : '' ) . '" href="' . esc_url( add_query_arg( array( 'page' => 'pivomart', 'tab' => 'layouts', 'slot' => $s ), admin_url( 'admin.php' ) ) ) . '">' . esc_html( $label ) . '</a> ';
			}
			echo '</p>';
		} else {
			echo '<p>Henüz başka sayfa düzeni yok.</p>';
		}
		$pages = get_pages( array( 'sort_column' => 'post_title', 'exclude' => $used ) );
		if ( $pages ) {
			echo '<form method="get" action="' . esc_url( admin_url( 'admin.php' ) ) . '" class="pm-le-new"><input type="hidden" name="page" value="pivomart"><input type="hidden" name="tab" value="layouts">';
			echo '<label for="pm-le-newpage">Yeni sayfa düzeni: </label><select id="pm-le-newpage" name="slot">';
			foreach ( $pages as $pg ) {
				echo '<option value="' . esc_attr( 'page:' . $pg->ID ) . '">' . esc_html( $pg->post_title ) . '</option>';
			}
			echo '</select> <button class="button">Düzeni oluştur</button></form>';
		}
		echo '</div>';
		if ( $other ) {
			return;
		}
		echo '<h2 class="pm-le-cur">' . esc_html( $name( $slot ) ) . '</h2>';
	}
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
		$comps[ $id ] = array( 'title' => $c['title'], 'category' => $c['category'], 'description' => (string) ( $c['description'] ?? '' ), 'variants' => $c['variants'], 'fields' => $fields );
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
	// Elle seçilen ürünlerin (ürün listesi + tek ürün alanı, ör. "görsel için ürün") adı/görseli: seçim çiplerinde gösterilir.
	// Şemaya göre gezilir (pm_panel_walk_ids); kopya üzerinde, düzen değişmez.
	$prods  = array();
	$pm_cpy = array( $layout );
	pm_panel_walk_ids(
		$pm_cpy,
		static function ( string $kind, string $tax, &$v ) use ( &$prods ) {
			if ( 'products' !== $kind || ! function_exists( 'wc_get_product' ) ) {
				return;
			}
			foreach ( array_slice( (array) $v, 0, 48 ) as $id ) {
				$p = wc_get_product( (int) $id );
				if ( $p ) {
					$prods[ (int) $id ] = array( wp_strip_all_tags( $p->get_name() ), (string) wp_get_attachment_image_url( $p->get_image_id(), 'thumbnail' ), 'instock' === $p->get_stock_status(), 'publish' === $p->get_status() );
				}
			}
		}
	);
	$data = array(
		'layout'  => $layout,
		'prods'   => (object) $prods,
		'search'  => rest_url( 'wc/store/v1/products' ),
		'comps'   => $comps,
		'terms'   => array( 'product_cat' => $terms( 'product_cat' ), 'product_brand' => $terms( 'product_brand' ) ),
		'menus'   => array_map( static fn( $m ) => array( (int) $m->term_id, $m->name ), wp_get_nav_menus() ),
		'icons'   => Icons::names(),
		'imgs'    => $imgs,
		'sources' => array( 'latest' => 'En yeniler', 'best_selling' => 'Çok satanlar', 'most_viewed' => 'Çok ziyaret edilenler (son 30 gün)', 'low_stock' => 'Son fırsatlar (az stok)', 'on_sale' => 'İndirimdekiler', 'featured' => 'Öne çıkanlar', 'category' => 'Bir kategoriden', 'brand' => 'Bir markadan', 'tag' => 'Bir etiketten', 'ids' => 'Elle seçilen ürünler', 'related' => 'Benzer ürünler', 'upsells' => 'Yukarı satış', 'cross_sells' => 'Çapraz satış' ),
	);
	wp_enqueue_media();
	wp_enqueue_editor(); // Zengin metin alanları WordPress editörüyle (TinyMCE + Metin sekmesi).
	$ver = PM_VERSION . '.' . (int) @filemtime( PM_DIR . '/assets/admin/layout-editor.js' );
	wp_enqueue_script( 'pm-layout-editor', PM_URI . '/assets/admin/layout-editor.js', array(), $ver, true );
	wp_enqueue_style( 'pm-layout-editor', PM_URI . '/assets/admin/layout-editor.css', array(), PM_VERSION . '.' . (int) @filemtime( PM_DIR . '/assets/admin/layout-editor.css' ) );
	wp_add_inline_script( 'pm-layout-editor', 'window.PMLE=' . wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG ) . ';', 'before' );
	$json = wp_json_encode( $layout, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
	?>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="pm-le-form">
		<input type="hidden" name="action" value="pm_save_layout">
		<input type="hidden" name="slot" value="<?php echo esc_attr( $slot ); ?>">
		<?php wp_nonce_field( 'pm_save_layout' ); ?>
		<div id="pm-le" class="pm-le"><p>Düzenleyici yükleniyor…</p></div>
		<p class="pm-le-bar"><span class="pm-le-status" id="pm-le-status" aria-live="polite"></span><button class="button button-primary button-large">Düzeni kaydet</button> <a class="button" target="_blank" rel="noopener" href="<?php echo esc_url( preg_match( '/^page:(\d+)$/', $slot, $pm_m ) ? (string) get_permalink( (int) $pm_m[1] ) : home_url( '/' ) ); ?>">Sitede gör</a></p>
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
		wp_safe_redirect( add_query_arg( array( 'page' => 'pivomart', 'tab' => 'cache', 'pm_msg' => 'flushed' ), admin_url( 'admin.php' ) ) );
		exit;
	}
);

/*
 * Metinler (tam liste): inc/texts/*.php kaydındaki TÜM metinler şemada "Metinler" sekmesi olarak — PivoXML paneli Pivomart
 * ayarlarını bu şemadan çizer; yeni bir özellik metin eklediğinde panelde de kendiliğinden çıkar (elle şemaya eklemeye gerek
 * yok). Temanın kendi menüsünde bu sekme yoktur (gezinme listesi elle; WordPress'te Pivomart → Metinler sayfası var).
 * Başka sekmede zaten bulunan metin (ör. sosyal kanıt mesajları) tekrar eklenmez.
 */
add_filter(
	'pm_admin_schema',
	static function ( $schema ) {
		if ( ! is_array( $schema ) || ! function_exists( 'pm_texts' ) ) {
			return $schema;
		}
		$seen = array();
		foreach ( $schema as $t ) {
			foreach ( (array) ( $t['fields'] ?? array() ) as $fd ) {
				$seen[ (string) ( $fd['path'] ?? '' ) ] = true;
			}
		}
		$rows = array();
		foreach ( pm_texts() as $k => $d ) {
			$path = 'texts.' . $k;
			if ( isset( $seen[ $path ] ) ) {
				continue;
			}
			$rows[] = array( 'g' => (string) $d['g'], 'fd' => array( 'path' => $path, 'key' => 'v', 'type' => ! empty( $d['area'] ) ? 'textarea' : 'text', 'label' => $d['g'] . ' — ' . $d['l'], 'default' => (string) $d['d'], 'placeholder' => (string) $d['d'] ) );
		}
		usort( $rows, static fn( $a, $b ) => strcoll( $a['g'], $b['g'] ) );
		$schema['texts_all'] = array(
			'title'  => 'Metinler',
			'intro'  => 'Sitede müşterinin gördüğü sabit metinler (grup — yer). {süslü parantezli} yerler otomatik dolar, silmeyin. Boş bırakılan metin sitede gösterilmez.',
			'fields' => array_column( $rows, 'fd' ),
		);
		return $schema;
	},
	99
);
