<?php
/**
 * Sözleşme motoru (Hezarfen tarzı) — dinamik/parametrik sözleşme üretimi.
 *
 * - Şablon = WordPress sayfası (mesafeli-satis-sozlesmesi / on-bilgilendirme) içinde {{degisken}}'ler.
 * - Checkout'ta sözleşmeler MODAL'da gösterilir (bkz. VST_Checkout::sozlesme_checkboxes — sayfa içeriği gömülü).
 * - Sipariş verilince: değişkenler GERÇEK sipariş verisiyle değiştirilir → yazdırılabilir belge üretilir →
 *   uploads/velocity-contracts/ altında HASH'li dosya olarak saklanır → MÜŞTERİ sipariş e-postasına EK yapılır.
 *
 * NOT (PDF): sunucuda composer/dompdf yok → şu an EK olarak yazdırılabilir HTML belge gönderilir (tarayıcıdan
 * PDF'e basılabilir). dompdf eklenirse write_file() PDF üretecek şekilde genişletilir (dosya adı/eki değişir).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Contracts
 */
class VST_Contracts {

	const SUBDIR = 'velocity-contracts';

	/** Sözleşme tanımları (şablon = WP sayfası). */
	public function docs() {
		return array(
			'mesafeli' => array( 'slug' => 'mesafeli-satis-sozlesmesi', 'title' => __( 'Mesafeli Satış Sözleşmesi', 'velocity-storefront' ) ),
			'onbilgi'  => array( 'slug' => 'on-bilgilendirme', 'title' => __( 'Ön Bilgilendirme Formu', 'velocity-storefront' ) ),
		);
	}

	public function hooks() {
		add_filter( 'woocommerce_email_attachments', array( $this, 'attach_contracts' ), 10, 3 );
	}

	/**
	 * WordPress'te ilgili sayfa (mesafeli-satis-sozlesmesi / on-bilgilendirme) YOKSA kullanılacak
	 * GÖMÜLÜ varsayılan şablon (self-heal). legalPages.ts (SaaS üretici) ile birebir aynı metin;
	 * {{degisken}}'ler render_with + variables/cart_variables ile doldurulur. Böylece yasal-sayfa
	 * fazı kısmen başarısız olsa bile checkout sözleşme modalı asla boş ("henüz oluşturulmadı") kalmaz.
	 */
	public function default_doc( $slug ) {
		$seller = '<table style="width:100%;border-collapse:collapse">'
			. '<tr><td style="width:220px"><strong>Unvan</strong></td><td>{{satici_unvan}}</td></tr>'
			. '<tr><td><strong>Adres</strong></td><td>{{satici_adres}}</td></tr>'
			. '<tr><td><strong>Telefon</strong></td><td>{{satici_telefon}}</td></tr>'
			. '<tr><td><strong>MERSİS No</strong></td><td>{{satici_mersis}}</td></tr>'
			. '<tr><td><strong>Vergi Dairesi / No</strong></td><td>{{satici_vergi_dairesi}} / {{satici_vergi_no}}</td></tr>'
			. '<tr><td><strong>E-Posta</strong></td><td>{{satici_eposta}}</td></tr>'
			. '<tr><td><strong>Web Sitesi</strong></td><td>{{satici_web}}</td></tr>'
			. '<tr><td><strong>Çağrı Merkezi</strong></td><td>{{satici_cagri_merkezi}}</td></tr>'
			. '<tr><td><strong>İade Kargo Firmaları</strong></td><td>{{satici_iade_kargo}}</td></tr>'
			. '</table>';
		$buyer = '<table style="width:100%;border-collapse:collapse">'
			. '<tr><td style="width:220px"><strong>Adı Soyadı / Unvanı</strong></td><td>{{fatura_adi}} {{fatura_soyadi}} {{fatura_sirket}}</td></tr>'
			. '<tr><td><strong>Adres</strong></td><td>{{fatura_adres_1}} {{fatura_ilce}} / {{fatura_il}}</td></tr>'
			. '<tr><td><strong>Telefon</strong></td><td>{{fatura_telefon}}</td></tr>'
			. '<tr><td><strong>E-Posta</strong></td><td>{{fatura_eposta}}</td></tr>'
			. '</table>';
		$order = '{{urun_tablosu}}'
			. '<table style="width:100%;border-collapse:collapse;margin-top:10px">'
			. '<tr><td style="width:60%"><strong>Ara Toplam (KDV Dahil)</strong></td><td style="text-align:right">{{ara_toplam}}</td></tr>'
			. '<tr><td><strong>Kargo Bedeli</strong></td><td style="text-align:right">{{kargo_ucreti}}</td></tr>'
			. '<tr><td><strong>Toplam Satış Tutarı (KDV Dahil)</strong></td><td style="text-align:right"><strong>{{toplam_tutar}}</strong></td></tr>'
			. '<tr><td><strong>Ödeme Şekli</strong></td><td style="text-align:right">{{odeme_yontemi}}</td></tr>'
			. '</table>';

		if ( 'mesafeli-satis-sozlesmesi' === $slug ) {
			return '<h3>1. TARAFLAR</h3>'
				. '<p>İşbu sözleşme, aşağıda unvanı ve bilgileri belirtilen <strong>Satıcı</strong> ile işbu sözleşmeyi elektronik ortamda onaylayan <strong>Alıcı</strong> arasında, 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği hükümleri gereğince akdedilmiştir.</p>'
				. '<h4>SATICI</h4>' . $seller . '<h4>ALICI</h4>' . $buyer
				. '<h3>2. SÖZLEŞMENİN KONUSU VE KAPSAMI</h3>'
				. '<p>İşbu sözleşmenin konusu, Alıcı\'nın Satıcı\'ya ait {{satici_web}} internet sitesi üzerinden elektronik ortamda sipariş verdiği, aşağıda nitelikleri ve satış fiyatı belirtilen ürün/ürünlerin satışı ve teslimi ile ilgili tarafların hak ve yükümlülüklerinin belirlenmesidir. Alıcı, ürünlerin temel nitelikleri, satış fiyatı, ödeme şekli, teslimat koşulları ve cayma hakkı gibi tüm ön bilgileri okuyup bilgi sahibi olduğunu ve elektronik ortamda teyit ettiğini kabul ve beyan eder.</p>'
				. '<h3>3. SÖZLEŞME KONUSU ÜRÜN/ÜRÜNLERİN NİTELİKLERİ VE FİYATI</h3>' . $order
				. '<p>Satışı yapılan ürünler için ilan edilen fiyatlar KDV dahil satış fiyatlarıdır ve güncelleme yapılana kadar geçerlidir.</p>'
				. '<h3>4. GENEL HÜKÜMLER</h3>'
				. '<p>4.1. Alıcı, sözleşme konusu ürünü inceleyerek aldığını, tüm özellik ve niteliklerine vakıf olduğunu ve oluşabilecek ek hizmet bedellerini ödemeyi kabul ve beyan eder.</p>'
				. '<p>4.2. Alıcı, beyan ettiği tüm bilgilerin doğru olduğunu, bilgilerin yanlış çıkması durumunda Satıcı\'nın sorumluluğunun olmadığını kabul eder.</p>'
				. '<p>4.3. Satıcı, siparişin kendisine ulaştığı andan itibaren edimini her hâlükârda 30 (otuz) günü geçmeyecek şekilde yerine getirir. Bu süre içinde edim yerine getirilemezse Alıcı sözleşmeyi feshedebilir.</p>'
				. '<p>4.4. Alıcı, 14 (on dört) gün içinde herhangi bir gerekçe göstermeksizin ve cezai şart ödemeksizin sözleşmeden cayma hakkına sahiptir.</p>'
				. '<h3>5. TESLİMAT VE ÖDEME</h3>'
				. '<p>5.1. Alıcı, ürünü teslim almadan önce kontrol edecek; hasarlı/ayıplı ürünü kargo şirketinden teslim almayacaktır. Teslim alınan ürünün hasarsız ve sağlam olduğu kabul edilir.</p>'
				. '<p>5.2. Satıcı, ürünü sağlam, eksiksiz, siparişte belirtilen niteliklere uygun, varsa garanti belgeleriyle teslim etmekten sorumludur.</p>'
				. '<p>5.3. Teslimat için işbu sözleşmenin elektronik onayı ve bedelin Alıcı\'nın tercih ettiği ödeme şekliyle ödenmiş olması gerekir.</p>'
				. '<p>5.4. Ürün bedeline kargo ücreti dahil değildir; ağır/desi oranı yüksek ürünlerde ek kargo ücreti talep edilebilir ve sipariş özetinde görünür.</p>'
				. '<p>5.5. Alıcı 18 yaşından büyük olduğunu beyan eder.</p>'
				. '<p>5.6. İade taleplerinde nakit iade yapılmaz; iade, ödemenin yapıldığı karta/hesaba banka üzerinden yapılır.</p>'
				. '<h3>6. CAYMA HAKKI</h3>'
				. '<p>6.1. Alıcı, ürünün tesliminden itibaren 14 (on dört) gün içinde hiçbir gerekçe göstermeksizin cayma hakkına sahiptir. İade teslimat masrafları Alıcı\'ya aittir.</p>'
				. '<p>6.2. Cayma hakkının kullanılması için aynı süre içinde Satıcı\'ya bildirimde bulunulması ve ürünün kullanılmamış, tekrar satılabilir durumda olması şarttır. Fatura aslı ile birlikte iade edilmelidir.</p>'
				. '<p>6.3. Cayma hakkı; kişiye özel hazırlanan ürünlerde, çabuk bozulabilen ürünlerde, ambalajı/mührü açılmış hijyenik ürünlerde, kopyalanabilir dijital ürünlerde ve mevzuatça istisna tanınan hallerde kullanılamaz.</p>'
				. '<h3>7. UYUŞMAZLIKLARIN ÇÖZÜMÜ</h3>'
				. '<p>İşbu sözleşmeden doğan uyuşmazlıklarda, ilgili Bakanlıkça ilan edilen parasal sınırlar dâhilinde Alıcı\'nın yerleşim yerindeki veya ürünün satın alındığı yerdeki Tüketici Hakem Heyetleri veya Tüketici Mahkemeleri yetkilidir.</p>'
				. '<h3>8. ONAY</h3>'
				. '<p>Alıcı, işbu Mesafeli Satış Sözleşmesi\'ni okuduğunu, anladığını ve tüm hükümleriyle kabul ettiğini elektronik ortamda onaylamakla beyan eder. <strong>Tarih:</strong> {{siparis_tarihi}}</p>';
		}

		// on-bilgilendirme
		return '<h3>SATICI BİLGİLERİ</h3>' . $seller . '<h3>ALICI BİLGİLERİ</h3>' . $buyer
			. '<h3>SÖZLEŞME KONUSU ÜRÜN/ÜRÜNLER VE FİYAT</h3>' . $order
			. '<p>Satışa sunulan ürünlerin fiyatları KDV dahildir. Fiyatlar güncelleme yapılana kadar geçerlidir.</p>'
			. '<h3>TESLİMAT VE ÖDEME</h3>'
			. '<p>Ürünler, sipariş onayının (ödeme onayı) ardından yasal süre içinde (en geç 30 gün) Alıcı\'nın bildirdiği adrese kargo ile teslim edilir. Ürün bedeline kargo ücreti dahil değildir; ağır ürünlerde ek kargo ücreti sipariş özetinde belirtilir.</p>'
			. '<h3>CAYMA HAKKI</h3>'
			. '<p>Alıcı, teslim tarihinden itibaren 14 (on dört) gün içinde hiçbir gerekçe göstermeksizin cayma hakkını kullanabilir. Cayma bildirimi Satıcı\'nın yukarıdaki iletişim bilgilerine yapılır. İade teslimat masrafları Alıcı\'ya aittir.</p>'
			. '<h3>ŞİKÂYET VE İTİRAZ</h3>'
			. '<p>Alıcı, şikâyet ve itirazlarını yukarıdaki iletişim kanallarından Satıcı\'ya iletebilir; ayrıca yasal parasal sınırlar dâhilinde yerleşim yerindeki Tüketici Hakem Heyeti veya Tüketici Mahkemesi\'ne başvurabilir.</p>'
			. '<p>İşbu Ön Bilgilendirme Formu, Alıcı tarafından elektronik ortamda okunup onaylanmıştır. <strong>Tarih:</strong> {{bugunun_tarihi}}</p>';
	}

	/** SATICI (firma) bilgileri — vst_settings['seller'] (panelden/store-setup ile girilir). {{satici_*}} değişkenleri. */
	public function seller_vars() {
		$s = get_option( 'vst_settings', array() );
		$s = ( is_array( $s ) && isset( $s['seller'] ) && is_array( $s['seller'] ) ) ? $s['seller'] : array();
		$g = static function ( $k, $fallback = '' ) use ( $s ) {
			return ( isset( $s[ $k ] ) && '' !== trim( (string) $s[ $k ] ) ) ? (string) $s[ $k ] : $fallback;
		};
		return array(
			'satici_unvan'         => $g( 'unvan', get_bloginfo( 'name' ) ),
			'satici_adres'         => $g( 'adres' ),
			'satici_telefon'       => $g( 'telefon' ),
			'satici_mersis'        => $g( 'mersis' ),
			'satici_vergi_no'      => $g( 'vergi_no' ),
			'satici_vergi_dairesi' => $g( 'vergi_dairesi' ),
			'satici_eposta'        => $g( 'eposta', get_option( 'admin_email' ) ),
			'satici_web'           => $g( 'web', home_url() ),
			'satici_cagri_merkezi' => $g( 'cagri_merkezi', $g( 'telefon' ) ),
			'satici_iade_kargo'    => $g( 'iade_kargo' ),
		);
	}

	/**
	 * Ürün satırlarını hem basit liste ({{urunler}}) hem detay TABLO ({{urun_tablosu}}) olarak üretir.
	 * $items: WC_Order_Item[] (sipariş) veya cart item dizisi. $is_cart true ise sepet formatı.
	 * @return array{urunler:string,urun_tablosu:string}
	 */
	private function product_html( $items, $is_cart ) {
		$p    = static function ( $amount ) {
			return trim( wp_strip_all_tags( wc_price( (float) $amount ) ) );
		};
		$rows_list = array();
		$rows_tbl  = array();
		foreach ( $items as $it ) {
			if ( $is_cart ) {
				$prod = ! empty( $it['data'] ) ? $it['data'] : null;
				if ( ! $prod ) { continue; }
				$name = $prod->get_name();
				$sku  = $prod->get_sku();
				$qty  = (int) $it['quantity'];
				$line = (float) $it['line_total'] + (float) $it['line_tax'];
			} else {
				$prod = $it->get_product();
				$name = $it->get_name();
				$sku  = $prod ? $prod->get_sku() : '';
				$qty  = (int) $it->get_quantity();
				$line = (float) $it->get_total() + (float) $it->get_total_tax();
			}
			$unit = $qty > 0 ? $line / $qty : $line;
			$rows_list[] = esc_html( $name ) . ' × ' . $qty . ' — ' . esc_html( $p( $line ) );
			$rows_tbl[]  = '<tr><td>' . esc_html( $sku ) . '</td><td>' . esc_html( $name ) . '</td><td style="text-align:center">' . $qty . '</td><td style="text-align:right">' . esc_html( $p( $unit ) ) . '</td><td style="text-align:right">' . esc_html( $p( $line ) ) . '</td></tr>';
		}
		$urunler = $rows_list ? '<ul><li>' . implode( '</li><li>', $rows_list ) . '</li></ul>' : '';
		$tablo   = $rows_tbl
			? '<table style="width:100%;border-collapse:collapse"><thead><tr><th>Ürün Kodu</th><th>Ürün Adı</th><th>Miktar</th><th>Birim Fiyat (KDV Dahil)</th><th>Tutar (KDV Dahil)</th></tr></thead><tbody>' . implode( '', $rows_tbl ) . '</tbody></table>'
			: '';
		return array( 'urunler' => $urunler, 'urun_tablosu' => $tablo );
	}

	/**
	 * Sipariş için {{degisken}} => değer haritası (Hezarfen değişken listesiyle birebir).
	 *
	 * @param WC_Order $order Sipariş.
	 * @return array<string,string>
	 */
	public function variables( $order ) {
		if ( ! $order instanceof WC_Order ) {
			return array();
		}
		$cur = $order->get_currency();
		$p   = static function ( $amount ) use ( $cur ) {
			return trim( wp_strip_all_tags( wc_price( (float) $amount, array( 'currency' => $cur ) ) ) );
		};
		$meta    = static function ( $k ) use ( $order ) {
			return (string) $order->get_meta( $k );
		};
		$country = static function ( $code ) {
			$list = ( WC()->countries ) ? WC()->countries->get_countries() : array();
			return isset( $list[ $code ] ) ? $list[ $code ] : $code;
		};
		$state   = static function ( $code ) {
			$list = ( WC()->countries ) ? WC()->countries->get_states( 'TR' ) : array();
			return ( '' !== (string) $code && isset( $list[ $code ] ) ) ? $list[ $code ] : (string) $code;
		};

		// Ürün listesi + tablo ({{urunler}}, {{urun_tablosu}}).
		$ph = $this->product_html( $order->get_items(), false );

		$created = $order->get_date_created();

		// Teslimat boşsa faturaya düş (WC "aynı adres" ise shipping alanları dolu gelmeyebilir).
		$ship_first = $order->get_shipping_first_name() ?: $order->get_billing_first_name();
		$ship_last  = $order->get_shipping_last_name() ?: $order->get_billing_last_name();

		return array_merge( $this->seller_vars(), array(
			// Sipariş
			'siparis_no'         => $order->get_order_number(),
			'siparis_tarihi'     => $created ? $created->date_i18n( 'd.m.Y' ) : '',
			'siparis_saati'      => $created ? $created->date_i18n( 'H:i' ) : '',
			'toplam_tutar'       => $p( $order->get_total() ),
			'ara_toplam'         => $p( $order->get_subtotal() ),
			'toplam_vergi_tutar' => $p( $order->get_total_tax() ),
			'kargo_ucreti'       => $p( $order->get_shipping_total() ),
			'urunler'            => $ph['urunler'],
			'urun_tablosu'       => $ph['urun_tablosu'],
			'odeme_yontemi'      => $order->get_payment_method_title(),
			'indirim_toplami'    => $p( $order->get_total_discount() ),
			// Fatura adresi
			'fatura_adi'         => $order->get_billing_first_name(),
			'fatura_soyadi'      => $order->get_billing_last_name(),
			'fatura_sirket'      => $order->get_billing_company(),
			'fatura_adres_1'     => $order->get_billing_address_1(),
			'fatura_adres_2'     => $order->get_billing_address_2(),
			'fatura_ilce'        => $meta( '_billing_ilce' ),
			'fatura_il'          => $state( $order->get_billing_state() ),
			'fatura_sehir'       => $order->get_billing_city(),
			'fatura_posta_kodu'  => $order->get_billing_postcode(),
			'fatura_ulke'        => $country( $order->get_billing_country() ),
			'fatura_telefon'     => $order->get_billing_phone(),
			'fatura_eposta'      => $order->get_billing_email(),
			// Teslimat adresi (boşsa faturaya düşer)
			'teslimat_adi'       => $ship_first,
			'teslimat_soyadi'    => $ship_last,
			'teslimat_sirket'    => $order->get_shipping_company() ?: $order->get_billing_company(),
			'teslimat_adres_1'   => $order->get_shipping_address_1() ?: $order->get_billing_address_1(),
			'teslimat_adres_2'   => $order->get_shipping_address_2() ?: $order->get_billing_address_2(),
			'teslimat_ilce'      => $meta( '_shipping_ilce' ) ?: ( $order->get_shipping_address_1() ? '' : $meta( '_billing_ilce' ) ),
			'teslimat_il'        => $state( $order->get_shipping_state() ?: $order->get_billing_state() ),
			'teslimat_sehir'     => $order->get_shipping_city() ?: $order->get_billing_city(),
			'teslimat_posta_kodu' => $order->get_shipping_postcode() ?: $order->get_billing_postcode(),
			'teslimat_ulke'      => $country( $order->get_shipping_country() ?: $order->get_billing_country() ),
			// Site
			'site_adi'           => get_bloginfo( 'name' ),
			'site_url'           => home_url(),
			// Tarih
			'bugunun_tarihi'     => date_i18n( 'd.m.Y' ),
			'su_an'              => date_i18n( 'd.m.Y H:i' ),
			// Hezarfen fatura alanları (bizim checkout meta'sı)
			'hezarfen_kurumsal_vergi_daire' => $meta( '_billing_vergi_dairesi' ),
			'hezarfen_kurumsal_vergi_no'    => $meta( '_billing_vergi_no' ),
			'hezarfen_bireysel_tc'          => $meta( '_billing_tckn' ),
		) );
	}

	/**
	 * Sipariş ÖNCESİ (checkout modalı) için değişkenler — SEPET + (varsa) girilmiş fatura alanlarından.
	 * Sipariş yok; ürün/fiyat/satıcı bilgisi sepetten, alıcı bilgisi checkout session'dan (JS canlı doldurur).
	 * Sipariş sonrası `variables($order)` ile AYNI anahtarları üretir → aynı şablon her iki yerde çalışır.
	 */
	public function cart_variables( $posted = array() ) {
		if ( ! function_exists( 'WC' ) || ! WC()->cart ) {
			return array();
		}
		$cart = WC()->cart;
		$p    = static function ( $amount ) {
			return trim( wp_strip_all_tags( wc_price( (float) $amount ) ) );
		};
		$ph  = $this->product_html( $cart->get_cart(), true );
		$chk = WC()->checkout();
		// Değer önceliği: canlı POST verisi (modal açılışında serialize edilir) > checkout session/customer.
		$posted = is_array( $posted ) ? $posted : array();
		$g   = static function ( $k ) use ( $chk, $posted ) {
			if ( isset( $posted[ $k ] ) && '' !== trim( (string) $posted[ $k ] ) ) {
				return sanitize_text_field( (string) $posted[ $k ] );
			}
			return $chk ? (string) $chk->get_value( $k ) : '';
		};
		// Seçili ödeme yöntemi: POST'tan (canlı) veya session'daki chosen_payment_method → gateway başlığı.
		$pm = ! empty( $posted['payment_method'] ) ? sanitize_text_field( (string) $posted['payment_method'] ) : ( WC()->session ? (string) WC()->session->get( 'chosen_payment_method' ) : '' );
		$odeme = '';
		if ( '' !== $pm && WC()->payment_gateways() ) {
			$gws = WC()->payment_gateways()->get_available_payment_gateways();
			if ( isset( $gws[ $pm ] ) ) {
				$odeme = $gws[ $pm ]->get_title();
			}
		}
		return array_merge( $this->seller_vars(), array(
			// Sipariş (henüz yok → tarih bugün, no boş)
			'siparis_no'         => '',
			'siparis_tarihi'     => date_i18n( 'd.m.Y' ),
			'siparis_saati'      => date_i18n( 'H:i' ),
			'toplam_tutar'       => $p( $cart->get_total( 'edit' ) ),
			'ara_toplam'         => $p( $cart->get_subtotal() ),
			'toplam_vergi_tutar' => $p( $cart->get_total_tax() ),
			'kargo_ucreti'       => $p( $cart->get_shipping_total() ),
			'urunler'            => $ph['urunler'],
			'urun_tablosu'       => $ph['urun_tablosu'],
			'odeme_yontemi'      => $odeme,
			'indirim_toplami'    => $p( $cart->get_discount_total() ),
			// Fatura (girilmişse session'dan; boşsa JS canlı doldurur)
			'fatura_adi'         => $g( 'billing_first_name' ),
			'fatura_soyadi'      => $g( 'billing_last_name' ),
			'fatura_sirket'      => $g( 'billing_company' ),
			'fatura_adres_1'     => $g( 'billing_address_1' ),
			'fatura_adres_2'     => $g( 'billing_address_2' ),
			'fatura_ilce'        => $g( 'billing_ilce' ),
			'fatura_il'          => $g( 'billing_state' ),
			'fatura_sehir'       => $g( 'billing_city' ),
			'fatura_posta_kodu'  => $g( 'billing_postcode' ),
			'fatura_ulke'        => 'Türkiye',
			'fatura_telefon'     => $g( 'billing_phone' ),
			'fatura_eposta'      => $g( 'billing_email' ),
			// Teslimat = fatura (checkout öncesi ayrı bilinmez)
			'teslimat_adi'       => $g( 'billing_first_name' ),
			'teslimat_soyadi'    => $g( 'billing_last_name' ),
			'teslimat_adres_1'   => $g( 'billing_address_1' ),
			'teslimat_ilce'      => $g( 'billing_ilce' ),
			'teslimat_il'        => $g( 'billing_state' ),
			'teslimat_sehir'     => $g( 'billing_city' ),
			// Site
			'site_adi'           => get_bloginfo( 'name' ),
			'site_url'           => home_url(),
			// Tarih
			'bugunun_tarihi'     => date_i18n( 'd.m.Y' ),
			'su_an'              => date_i18n( 'd.m.Y H:i' ),
			// Fatura vergi/tc
			'hezarfen_kurumsal_vergi_daire' => $g( 'billing_vergi_dairesi' ),
			'hezarfen_kurumsal_vergi_no'    => $g( 'billing_vergi_no' ),
			'hezarfen_bireysel_tc'          => $g( 'billing_tckn' ),
		) );
	}

	/** Şablondaki {{degisken}}'leri VERİLEN değer haritasıyla değiştir (sipariş veya sepet). */
	public function render_with( $template, $vars ) {
		$out = (string) $template;
		foreach ( (array) $vars as $k => $v ) {
			$out = str_replace( array( '{{' . $k . '}}', '{{ ' . $k . ' }}' ), (string) $v, $out );
		}
		return $out;
	}

	/** Şablondaki {{degisken}}'leri sipariş değerleriyle değiştir. */
	public function render( $template, $order ) {
		return $this->render_with( $template, $this->variables( $order ) );
	}

	/**
	 * MÜŞTERİYE giden sipariş e-postalarına üretilen sözleşme belgelerini EK yap.
	 *
	 * @param array    $attachments Ek yollar.
	 * @param string   $email_id    E-posta türü.
	 * @param mixed    $order       Nesne (sipariş e-postalarında WC_Order).
	 * @return array
	 */
	public function attach_contracts( $attachments, $email_id, $order ) {
		if ( ! $order instanceof WC_Order ) {
			return $attachments;
		}
		$customer_emails = array( 'customer_processing_order', 'customer_completed_order', 'customer_on_hold_order', 'customer_invoice' );
		if ( ! in_array( $email_id, $customer_emails, true ) ) {
			return $attachments;
		}
		foreach ( $this->docs() as $key => $d ) {
			$page = get_page_by_path( $d['slug'] );
			if ( ! $page instanceof WP_Post || '' === trim( (string) $page->post_content ) ) {
				continue;
			}
			$html = $this->render( apply_filters( 'the_content', $page->post_content ), $order );
			$file = $this->write_file( $order, $key, $d['title'], $html );
			if ( $file && ! in_array( $file, $attachments, true ) ) {
				$attachments[] = $file;
			}
		}
		return $attachments;
	}

	/** Belgeyi uploads/velocity-contracts/{...}-{hash}.html olarak yaz; yolu döndür (idempotent). */
	private function write_file( $order, $key, $title, $body_html ) {
		$up = wp_upload_dir();
		if ( ! empty( $up['error'] ) ) {
			return '';
		}
		$dir = trailingslashit( $up['basedir'] ) . self::SUBDIR;
		if ( ! wp_mkdir_p( $dir ) ) {
			return '';
		}
		if ( ! file_exists( $dir . '/index.html' ) ) {
			@file_put_contents( $dir . '/index.html', '' ); // phpcs:ignore WordPress.WP.AlternativeFunctions, WordPress.PHP.NoSilencedErrors -- dizin listelemesini engelle (best effort).
		}
		// Doğrudan HTTP erişimini engelle (PII içerir; ek olarak dosya sistemi yolundan gönderilir). Apache + nginx.
		if ( ! file_exists( $dir . '/.htaccess' ) ) {
			@file_put_contents( $dir . '/.htaccess', "Order allow,deny\nDeny from all\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n" ); // phpcs:ignore WordPress.WP.AlternativeFunctions, WordPress.PHP.NoSilencedErrors -- PII dizinine dış erişimi kapat (best effort).
		}
		// Tahmin edilemez hash: sipariş id + tür + sipariş anahtarı (gizli) → doğrudan URL ile tahmin edilemez.
		$hash = substr( wp_hash( $order->get_id() . '|' . $key . '|' . $order->get_order_key() ), 0, 20 );
		$name = sanitize_file_name( remove_accents( $title ) . '-' . $order->get_order_number() . '-' . $hash ) . '.html';
		$path = $dir . '/' . $name;
		if ( ! file_exists( $path ) ) {
			$doc = $this->wrap_html( $title, $body_html );
			file_put_contents( $path, $doc ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- kısa, güvenli, uploads içi.
		}
		return file_exists( $path ) ? $path : '';
	}

	/** Yazdırılabilir tam HTML belge (stil gömülü — tarayıcıdan PDF'e basılabilir). */
	private function wrap_html( $title, $body ) {
		$css = 'body{font-family:Arial,\'DejaVu Sans\',sans-serif;font-size:13px;line-height:1.6;color:#222;max-width:820px;margin:24px auto;padding:0 24px}h1{font-size:20px}h2{font-size:16px}h3{font-size:14px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px 8px;text-align:left}ul{padding-left:18px}';
		return '<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>' . esc_html( $title ) . '</title><style>' . $css . '</style></head><body><h1>' . esc_html( $title ) . '</h1>' . $body . '</body></html>';
	}
}
