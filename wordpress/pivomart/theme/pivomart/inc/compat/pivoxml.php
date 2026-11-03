<?php
/**
 * PivoXML (velocity-storefront) uyumu.
 * Eklenti Woodmart/velocity-theme'e göre ayrışan yerlerde tema tarafında eşdeğer kancaları sağlar; eklentiye dokunmaz.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

/**
 * Merchant uyumu (spec 7A): tükenmiş üründe "X iş günü içinde kargoda" tahmini gösterilmez.
 * PivoXML tahmini teslimatı öncelik 25'te basar; ürün stokta değilse o istekte kancayı kaldırırız.
 * Teslimat kutusu (product.delivery_box) bu üründe çiziliyorsa da kaldırılır: kutu aynı bilgiyi tek yerde verir.
 */
add_action(
	'woocommerce_single_product_summary',
	static function () {
		global $product;
		if ( ! $product instanceof WC_Product || ( $product->is_in_stock() && ! ( function_exists( 'pm_dbox_active' ) && pm_dbox_active( $product ) ) ) || ! class_exists( 'VST_Plugin' ) || ! method_exists( 'VST_Plugin', 'instance' ) ) {
			return;
		}
		$plugin = VST_Plugin::instance();
		if ( isset( $plugin->delivery ) && is_object( $plugin->delivery ) ) {
			remove_action( 'woocommerce_single_product_summary', array( $plugin->delivery, 'auto_render' ), 25 );
		}
	},
	24
);

/**
 * Yetkili Satıcı kartı (PivoXML, marka bazlı): eklentinin 36. sıradaki konumu yerine WhatsApp kartının (38) hemen
 * altında (39), onunla aynı görünümde (pastel sarı), yalnız bilgi kartı olarak gösterilir (yetki belgesi gösterilmez).
 * Kart yine eklentinin kendi kuralıyla üretilir (belgesi olmayan markada ve muadil üründe gösterilmez — Merchant).
 */
add_action(
	'woocommerce_single_product_summary',
	static function () {
		if ( ! class_exists( 'VST_Plugin' ) || ! method_exists( 'VST_Plugin', 'instance' ) ) {
			return;
		}
		$seller = VST_Plugin::instance()->authorized_seller ?? null;
		if ( ! is_object( $seller ) || ! method_exists( $seller, 'auto_render' ) || 36 !== has_action( 'woocommerce_single_product_summary', array( $seller, 'auto_render' ) ) ) {
			return;
		}
		remove_action( 'woocommerce_single_product_summary', array( $seller, 'auto_render' ), 36 );
		// auto_render eklentinin "otomatik göster" ayarına da uyar. Belge gösterilmez: bağlantı, belge penceresi ve
		// "aşağıdan görüntüleyebilirsiniz" cümlesi çıktıdan çıkarılır (eşleşmezse CSS de gizler).
		add_action(
			'woocommerce_single_product_summary',
			static function () use ( $seller ) {
				ob_start();
				$seller->auto_render();
				$html = (string) ob_get_clean();
				$html = (string) preg_replace( '#<a class="vst-auth-doc".*?</a>#s', '', $html );
				$html = (string) preg_replace( '#<div class="vst-auth-modal".*?</iframe></div></div></div>#s', '', $html );
				echo str_replace( ' Yetki belgesini aşağıdan görüntüleyebilirsiniz.', '', $html ); // phpcs:ignore WordPress.Security.EscapeOutput -- eklentinin kendi çıktısı.
			},
			39
		);
	},
	1
);

/**
 * Google Merchant tutarlılığı — besleme ve JSON-LD (PivoXML'in ortak verisi) sayfanın gösterdiğiyle aynı olsun:
 *  - İndirim: tema üstü çizili fiyatı yalnız 30 günlük en düşük fiyatla kanıtlanabiliyorsa gösterir. Kanıt yoksa
 *    beslemede de indirim yok (price = güncel fiyat, sale_price boş); varsa price = sayfadaki üstü çizili fiyat.
 *  - priceValidUntil geçmiş bir tarihse (bitmiş indirim) bir yıl sonrası (Google geçmiş tarihli teklifi göstermez).
 */
add_filter(
	'vst_merchant_payload',
	static function ( $d, $product ) {
		if ( ! is_array( $d ) || ! $product instanceof WC_Product ) {
			return $d;
		}
		if ( '' !== (string) ( $d['sale_price'] ?? '' ) && function_exists( 'pm_reference_price' ) ) {
			$ref = pm_reference_price( $product );
			if ( null === $ref ) {
				$d['price']      = $d['sale_price'];
				$d['sale_price'] = '';
			} else {
				$d['price'] = number_format( $ref, 2, '.', '' );
			}
		}
		if ( ! empty( $d['price_valid_until'] ) && (string) $d['price_valid_until'] < gmdate( 'Y-m-d' ) ) {
			$d['price_valid_until'] = gmdate( 'Y-m-d', time() + YEAR_IN_SECONDS );
		}
		// Paket fiyatı (Mağaza modu → "Paket toplamı" seçiliyse; "adet fiyatı" modunda besleme değişmez): Google "tek adet satılamıyorsa en az adedin toplam fiyatını gönder" der.
		// Sayfadaki fiyat, JSON-LD ve besleme aynı toplamı taşır; başlığa "10'lu Paket" eklenir (çoklu paket önerisi).
		$n = function_exists( 'pm_pack_mode' ) && 'total' === pm_pack_mode() && '' !== (string) ( $d['price'] ?? '' ) ? pm_pack_qty( $product ) : 1;
		if ( $n > 1 ) {
			foreach ( array( 'price', 'sale_price' ) as $k ) {
				if ( '' !== (string) ( $d[ $k ] ?? '' ) ) {
					$d[ $k ] = number_format( round( (float) $d[ $k ] * $n, 2 ), 2, '.', '' );
				}
			}
			$suffix = pm_txt( 'pack_title', array( 'paket' => \Pivomart\Qty::pack_label( $n ), 'adet' => $n ) );
			if ( '' !== $suffix && isset( $d['title'] ) && false === mb_stripos( (string) $d['title'], $suffix ) ) {
				$d['title'] = mb_substr( rtrim( (string) $d['title'] ), 0, 150 - mb_strlen( $suffix ) - 3 ) . ' - ' . $suffix;
			}
		}
		return $d;
	},
	10,
	2
);

/**
 * Tek kaynak: satıcı kimliği PivoXML ayarında (vst_settings['seller']) tutuluyorsa, temanın Mağaza bilgilerinde
 * BOŞ bırakılan ünvan/adres/telefon/e-posta/MERSİS/vergi oradan alınır (sözleşmeler ve site aynı bilgiyi gösterir).
 * Temada doldurulmuş alan önceliklidir. ("iade_kargo" eşlenmez: temada "kim öder", PivoXML'de "kargo firmaları".)
 */
add_filter(
	'pm_facts',
	static function ( array $f ): array {
		$s = get_option( 'vst_settings', array() );
		$s = is_array( $s ) && isset( $s['seller'] ) && is_array( $s['seller'] ) ? $s['seller'] : array();
		if ( ! $s ) {
			return $f;
		}
		$v    = static fn( string $k ): string => trim( (string) ( $s[ $k ] ?? '' ) );
		$map  = array( 'unvan' => $v( 'unvan' ), 'adres' => $v( 'adres' ), 'telefon' => $v( 'telefon' ), 'eposta' => $v( 'eposta' ), 'mersis' => $v( 'mersis' ), 'vergi' => trim( $v( 'vergi_dairesi' ) . ( $v( 'vergi_dairesi' ) && $v( 'vergi_no' ) ? ' / ' : '' ) . $v( 'vergi_no' ) ) );
		foreach ( $map as $k => $val ) {
			if ( ( null === ( $f[ $k ] ?? null ) || '' === $f[ $k ] ) && '' !== $val ) {
				$f[ $k ] = $val;
			}
		}
		return $f;
	}
);

/** PivoXML'in sözleşme motorunun yönettiği sayfa mı (Mesafeli Satış, Ön Bilgilendirme…)? */
function pm_pivoxml_contract_page( int $id ): bool {
	if ( ! $id || ! class_exists( 'VST_Contracts' ) || ! method_exists( 'VST_Contracts', 'docs' ) ) {
		return false;
	}
	return in_array( (string) get_post_field( 'post_name', $id ), array_column( ( new VST_Contracts() )->docs(), 'slug' ), true );
}

/**
 * Sözleşme sayfası PivoXML'in şablonunu gösterir (tek kaynak: Velocity → Sözleşmeler). Satıcı bilgileri PivoXML'in
 * public_view filtresiyle (öncelik 20) dolar; alıcı/sipariş alanları "sipariş sırasında doldurulur" olur.
 * Elementor'un içerik filtresinden (9) sonra çalışır; şablon boşsa sayfanın kendi içeriği kalır.
 */
add_filter(
	'the_content',
	static function ( $content ) {
		$id = (int) get_the_ID();
		if ( is_admin() || ! is_singular( 'page' ) || $id !== (int) get_queried_object_id() || ! pm_pivoxml_contract_page( $id ) || ! class_exists( 'VST_Contract_Templates' ) ) {
			return $content;
		}
		$tpl = (string) VST_Contract_Templates::get( (string) get_post_field( 'post_name', $id ) );
		return '' !== trim( wp_strip_all_tags( $tpl ) ) ? wp_kses_post( $tpl ) : $content;
	},
	15
);

/**
 * En az adet stoktan büyükse (ör. kural 24, stok 12) mağazada stok kadar sayılır: PivoXML'in adet kutusu, sepete ekleme
 * ve sepet doğrulaması, yuvarlama (snap) hepsi `_vst_min_qty` metasını okur → tek noktadan tutarlı olur; müşteri kalan
 * 12'yi sepete ekleyebilir, hata görmez. Stok yenilenince kural kendiliğinden geri gelir. Yönetim ekranında ve PivoXML'in
 * kendi REST uçlarında gerçek değer okunur (yanlışlıkla 12 kaydedilmesin). Kalıcı çözüm PivoXML'de: entegrasyon §11.
 */
add_filter(
	'get_post_metadata',
	static function ( $value, $object_id, $meta_key, $single ) {
		static $busy = false;
		if ( '_vst_min_qty' !== $meta_key || $busy || ( is_admin() && ! wp_doing_ajax() ) ) {
			return $value;
		}
		if ( defined( 'REST_REQUEST' ) && REST_REQUEST && false === strpos( (string) ( $_SERVER['REQUEST_URI'] ?? '' ), '/wc/store/' ) ) { // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
			return $value; // Eklentinin yönetim uçları (ör. /vst/…) gerçek kuralı görsün.
		}
		$busy = true;
		$min  = (int) get_post_meta( (int) $object_id, '_vst_min_qty', true );
		$p    = $min > 1 && function_exists( 'wc_get_product' ) ? wc_get_product( (int) $object_id ) : null;
		$busy = false;
		if ( ! $p || ! $p->managing_stock() ) {
			return $value;
		}
		$cap = \Pivomart\Qty::cap_min( $min, null === $p->get_stock_quantity() ? null : (int) $p->get_stock_quantity(), $p->backorders_allowed() );
		return $cap === $min ? $value : array( (string) $cap ); // get_metadata tekilde [0] alır.
	},
	10,
	4
);

/**
 * Ters yön: PivoXML'in sözleşme motoru satıcıyı yalnız vst_settings['seller']'dan okur ({{satici_*}}). Orada BOŞ
 * kalan alanlar temanın Mağaza bilgilerinden doldurulur (sözleşmede "—" görünmesin). PivoXML'de dolu alan önceliklidir.
 * Temanın kendi kaydı okunur (Facts değil) → pm_facts köprüsüyle döngü olmaz. Vergi "Daire / No" biçiminde bölünür.
 */
add_filter(
	'option_vst_settings',
	static function ( $v ) {
		$f = (array) \Pivomart\Settings::get( 'facts', array() );
		if ( ! $f ) {
			return $v;
		}
		$v      = is_array( $v ) ? $v : array();
		$s      = isset( $v['seller'] ) && is_array( $v['seller'] ) ? $v['seller'] : array();
		$t      = static fn( string $k ): string => trim( (string) ( $f[ $k ] ?? '' ) );
		$vergi  = array_map( 'trim', explode( '/', $t( 'vergi' ), 2 ) );
		$daire  = count( $vergi ) > 1 ? $vergi[0] : '';
		$no     = count( $vergi ) > 1 ? $vergi[1] : ( preg_match( '/^\d{10,11}$/', $vergi[0] ) ? $vergi[0] : '' );
		$daire  = '' === $daire && 1 === count( $vergi ) && '' === $no ? $vergi[0] : $daire;
		$from   = array( 'unvan' => $t( 'unvan' ), 'adres' => $t( 'adres' ), 'telefon' => $t( 'telefon' ), 'eposta' => $t( 'eposta' ), 'mersis' => $t( 'mersis' ), 'vergi_dairesi' => $daire, 'vergi_no' => $no, 'iade_kargo' => $t( 'iade_firmalari' ) );
		$change = false;
		foreach ( $from as $k => $val ) {
			if ( '' !== $val && '' === trim( (string) ( $s[ $k ] ?? '' ) ) ) {
				$s[ $k ] = $val;
				$change  = true;
			}
		}
		if ( $change ) {
			$v['seller'] = $s;
		}
		return $v;
	}
);

/**
 * İletişim formu alıcısı: Mağaza bilgileri → "İletişim formu mesajlarının gideceği e-posta" doluysa PivoXML formu
 * (VST_Contact::recipient, vst_settings['contact_email']) oraya gönderir. Boşsa PivoXML'in kendi ayarı geçerli.
 */
add_filter(
	'option_vst_settings',
	static function ( $v ) {
		$to = sanitize_email( (string) \Pivomart\Settings::get( 'facts.form_eposta', '' ) );
		if ( is_array( $v ) && '' !== $to && is_email( $to ) ) {
			$v['contact_email'] = $to;
		}
		return $v;
	},
	20
);
