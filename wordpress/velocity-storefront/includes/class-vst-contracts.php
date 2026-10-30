<?php
/**
 * Sözleşme motoru (Hezarfen tarzı) — dinamik/parametrik sözleşme üretimi.
 *
 * - Şablon = Velocity Sözleşmeler özel deposu; açık WordPress sayfalarından bağımsız.
 * - Checkout'ta sözleşmeler MODAL'da gösterilir (bkz. VST_Checkout::sozlesme_checkboxes — sayfa içeriği gömülü).
 * - Sipariş verilince: değişkenler GERÇEK sipariş verisiyle değiştirilir → yazdırılabilir belge üretilir →
 *   uploads/velocity-contracts/ altında HASH'li dosya olarak saklanır → MÜŞTERİ sipariş e-postasına EK yapılır.
 *
 * PDF: eklentiyle gelen dompdf (includes/lib/dompdf, DejaVu Sans — Türkçe karakter) ile sipariş oluşur oluşmaz PDF üretilir;
 * dompdf yüklenemezse (dom/mbstring eksik) yazdırılabilir HTML'e düşülür. Belgeler: müşteri e-postasında EK, WP yönetim
 * sipariş ekranında "Sözleşmeler" kutusu, müşterinin Hesabım > Sipariş sayfası ve PivoXML (REST /orders/<id>/contracts).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Contracts
 */
require_once __DIR__ . '/class-vst-contract-templates.php';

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
        VST_Contract_Templates::hooks();
        add_action('woocommerce_checkout_create_order',[$this,'freeze_checkout_order'],30,1);
        add_action('woocommerce_checkout_order_created',[$this,'capture_order'],1,1);
		add_filter( 'woocommerce_email_attachments', array( $this, 'attach_contracts' ), 10, 3 );
		add_filter( 'the_content', array( $this, 'public_view' ), 20 );
		// İndirme: yönetici (sipariş düzenleme yetkisi) ya da sipariş anahtarını bilen müşteri. Dizin HTTP'ye kapalı.
		add_action( 'admin_post_vst_contract', array( $this, 'download' ) );
		add_action( 'admin_post_nopriv_vst_contract', array( $this, 'download' ) );
		add_action( 'add_meta_boxes', array( $this, 'admin_box' ), 30 );
		add_action( 'woocommerce_order_details_after_order_table', array( $this, 'customer_links' ), 20 );
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	/* ---------------------------------------------------------------- PDF */

	/** dompdf kullanılabilir mi (eklentiyle gelir; dom + mbstring eklentisi gerekir). */
	public static function pdf_available() {
		return extension_loaded( 'dom' ) && extension_loaded( 'mbstring' ) && is_readable( VST_DIR . 'includes/lib/dompdf/autoload.inc.php' );
	}

	/** HTML belgeyi PDF baytlarına çevir; olmazsa '' (çağıran HTML'e düşer). Uzak kaynak/JS kapalı. */
	private function to_pdf( $html ) {
		if ( ! self::pdf_available() ) {
			return '';
		}
		try {
			require_once VST_DIR . 'includes/lib/dompdf/autoload.inc.php';
			$up    = wp_upload_dir();
			$cache = trailingslashit( $up['basedir'] ) . self::SUBDIR . '/.fonts';
			wp_mkdir_p( $cache );
			$opt = new \Dompdf\Options();
			$opt->set( 'isRemoteEnabled', false );
			$opt->set( 'isJavascriptEnabled', false );
			$opt->set( 'isPhpEnabled', false );
			$opt->set( 'defaultFont', 'DejaVu Sans' );
			$opt->set( 'fontDir', VST_DIR . 'includes/lib/dompdf/vendor/dompdf/dompdf/lib/fonts' );
			$opt->set( 'fontCache', $cache );
			$opt->set( 'tempDir', $cache );
			$opt->set( 'chroot', array( VST_DIR . 'includes/lib/dompdf' ) );
			$pdf = new \Dompdf\Dompdf( $opt );
			$pdf->loadHtml( $html, 'UTF-8' );
			$pdf->setPaper( 'A4', 'portrait' );
			$pdf->render();
			return (string) $pdf->output();
		} catch ( \Throwable $e ) {
			return '';
		}
	}

	/* ---------------------------------------------------------------- erişim */

	/** Siparişin sözleşme dosyaları: anahtar → { title, path, format }. Snapshot yoksa boş (eski/elle sipariş). */
	public function files( WC_Order $order ) {
		$snapshot = $order->get_meta( '_vst_contract_snapshot' );
		$out      = array();
		foreach ( $this->docs() as $key => $doc ) {
			$html = is_array( $snapshot ) ? ( $snapshot['documents'][ $key ]['html'] ?? '' ) : '';
			$path = $this->write_file( $order, $key, $doc['title'], $html, '' !== $html, is_array( $snapshot ) ? ( $snapshot['documents'][ $key ]['hash'] ?? '' ) : '' );
			if ( $path ) {
				$out[ $key ] = array( 'title' => $doc['title'], 'path' => $path, 'format' => '.pdf' === substr( $path, -4 ) ? 'pdf' : 'html' );
			}
		}
		return $out;
	}

	/** İndirme bağlantısı (admin-post; müşteri için sipariş anahtarı imza yerine geçer). */
	public function download_url( WC_Order $order, $key ) {
		return add_query_arg( array( 'action' => 'vst_contract', 'order' => $order->get_id(), 'doc' => $key, 'k' => $order->get_order_key() ), admin_url( 'admin-post.php' ) );
	}

	private function stream( $path, $title, $order ) {
		$pdf  = '.pdf' === substr( $path, -4 );
		$name = sanitize_file_name( remove_accents( $title ) . '-' . $order->get_order_number() ) . ( $pdf ? '.pdf' : '.html' );
		nocache_headers();
		header( 'Content-Type: ' . ( $pdf ? 'application/pdf' : 'text/html; charset=utf-8' ) );
		header( 'Content-Disposition: inline; filename="' . $name . '"' );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'Content-Length: ' . filesize( $path ) );
		readfile( $path ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		exit;
	}

	/** admin-post: yönetici her siparişi, müşteri yalnız sipariş anahtarını bildiği siparişi görür. */
	public function download() {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- sipariş anahtarı (gizli) / yetki ile korunur
		$order = wc_get_order( absint( $_GET['order'] ?? 0 ) );
		$key   = sanitize_key( (string) ( $_GET['doc'] ?? '' ) );
		$given = sanitize_text_field( wp_unslash( (string) ( $_GET['k'] ?? '' ) ) );
		// phpcs:enable
		if ( ! $order instanceof WC_Order || ! isset( $this->docs()[ $key ] ) ) {
			wp_die( esc_html__( 'Belge bulunamadı.', 'velocity-storefront' ), '', array( 'response' => 404 ) );
		}
		$admin = current_user_can( 'edit_shop_orders' ) || current_user_can( 'manage_woocommerce' );
		if ( ! $admin && ( '' === $given || ! hash_equals( (string) $order->get_order_key(), $given ) ) ) {
			wp_die( esc_html__( 'Bu belgeyi görme yetkiniz yok.', 'velocity-storefront' ), '', array( 'response' => 403 ) );
		}
		$files = $this->files( $order );
		if ( empty( $files[ $key ] ) ) {
			wp_die( esc_html__( 'Bu sipariş için sözleşme kaydı yok.', 'velocity-storefront' ), '', array( 'response' => 404 ) );
		}
		$this->stream( $files[ $key ]['path'], $files[ $key ]['title'], $order );
	}

	/** WP yönetim > sipariş düzenleme: "Sözleşmeler" kutusu (HPOS + klasik). */
	public function admin_box() {
		$screens = array( 'shop_order' );
		if ( function_exists( 'wc_get_page_screen_id' ) ) {
			$screens[] = wc_get_page_screen_id( 'shop-order' );
		}
		foreach ( array_unique( $screens ) as $screen ) {
			add_meta_box( 'vst-contracts', __( 'Sözleşmeler', 'velocity-storefront' ), array( $this, 'admin_box_render' ), $screen, 'side', 'default' );
		}
	}

	public function admin_box_render( $post_or_order ) {
		$order = $post_or_order instanceof WC_Order ? $post_or_order : wc_get_order( is_object( $post_or_order ) ? $post_or_order->ID : 0 );
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		$files = $this->files( $order );
		if ( ! $files ) {
			echo '<p class="description">' . esc_html__( 'Bu sipariş için kayıtlı sözleşme yok (sözleşme onayı olmadan oluşturulmuş olabilir).', 'velocity-storefront' ) . '</p>';
			return;
		}
		echo '<ul style="margin:0">';
		foreach ( $files as $key => $f ) {
			echo '<li><a href="' . esc_url( $this->download_url( $order, $key ) ) . '" target="_blank" rel="noopener">' . esc_html( $f['title'] ) . '</a> <span class="description">(' . esc_html( strtoupper( $f['format'] ) ) . ')</span></li>';
		}
		echo '</ul><p class="description">' . esc_html__( 'Sipariş anında onaylanan metin; müşteri e-postasına da eklenir.', 'velocity-storefront' ) . '</p>';
	}

	/** Müşteri > Hesabım > Sipariş (ve sipariş alındı sayfası): sözleşme bağlantıları. */
	public function customer_links( $order ) {
		if ( ! $order instanceof WC_Order || ! $order->get_meta( '_vst_contract_snapshot' ) ) {
			return;
		}
		echo '<section class="vst-contract-links"><h2>' . esc_html__( 'Sözleşmeler', 'velocity-storefront' ) . '</h2><ul>';
		foreach ( $this->docs() as $key => $doc ) {
			echo '<li><a href="' . esc_url( $this->download_url( $order, $key ) ) . '" target="_blank" rel="noopener">' . esc_html( $doc['title'] ) . '</a></li>';
		}
		echo '</ul></section>';
	}

	/** PivoXML: sipariş sözleşmeleri listesi + belge (PDF baytları). Yetki: manage_options (App Password). */
	public function routes() {
		$perm = static function () {
			return current_user_can( 'manage_options' ) || current_user_can( 'manage_woocommerce' );
		};
		register_rest_route( VST_REST_NS, '/orders/(?P<id>\d+)/contracts', array(
			'methods'             => 'GET',
			'permission_callback' => $perm,
			'callback'            => function ( WP_REST_Request $r ) {
				$order = wc_get_order( (int) $r['id'] );
				if ( ! $order instanceof WC_Order ) {
					return new WP_Error( 'vst_order', 'Sipariş bulunamadı.', array( 'status' => 404 ) );
				}
				$list = array();
				foreach ( $this->files( $order ) as $key => $f ) {
					$list[] = array( 'key' => $key, 'title' => $f['title'], 'format' => $f['format'], 'size' => (int) filesize( $f['path'] ) );
				}
				$snap = $order->get_meta( '_vst_contract_snapshot' );
				return rest_ensure_response( array( 'documents' => $list, 'accepted_at' => is_array( $snap ) && ! empty( $snap['created_at'] ) ? gmdate( 'c', (int) $snap['created_at'] ) : null, 'pdf' => self::pdf_available() ) );
			},
		) );
		register_rest_route( VST_REST_NS, '/orders/(?P<id>\d+)/contracts/(?P<doc>[a-z]+)', array(
			'methods'             => 'GET',
			'permission_callback' => $perm,
			'callback'            => function ( WP_REST_Request $r ) {
				$order = wc_get_order( (int) $r['id'] );
				$key   = (string) $r['doc'];
				$files = $order instanceof WC_Order ? $this->files( $order ) : array();
				if ( empty( $files[ $key ] ) ) {
					return new WP_Error( 'vst_contract', 'Belge bulunamadı.', array( 'status' => 404 ) );
				}
				$this->stream( $files[ $key ]['path'], $files[ $key ]['title'], $order ); // ham PDF; JSON değil
			},
		) );
	}

	/**
	 * Herkese açık sözleşme sayfalarında {{değişken}} çıplak görünmesin (Google Merchant: yer tutucu metin kalmamalı,
	 * satıcı kimliği açıkça görünmeli). Satıcı bilgileri doldurulur; alıcı/sipariş alanları "sipariş sırasında
	 * doldurulur" notuna döner. Checkout önizlemesi/ekler HAM içerikten render edilir → bu filtreden etkilenmez.
	 */
	public function public_view( $content ) {
		if ( is_admin() || false === strpos( (string) $content, '{{' ) || ! is_singular() ) {
			return $content;
		}
		$vars = $this->seller_vars();
		$tr   = 0 === strpos( determine_locale(), 'tr' );
		$note = $tr ? 'Sipariş sırasında doldurulur' : 'Filled in at checkout';
		$vars['urun_tablosu'] = '<p><em>' . esc_html( $tr ? 'Sipariş verdiğiniz ürünler, KDV dahil fiyatları, kargo bedeli ve toplam tutar sipariş anında bu bölümde yer alır.' : 'The ordered products, VAT-inclusive prices, shipping fee and total appear here at checkout.' ) . '</em></p>';
		foreach ( $vars as $k => $v ) {
			if ( 'urun_tablosu' !== $k ) {
				$vars[ $k ] = esc_html( '' !== trim( (string) $v ) ? (string) $v : '—' );
			}
		}
		return (string) preg_replace_callback(
			'/{{\s*([a-z][a-z0-9_]*)\s*}}/',
			static function ( $m ) use ( $vars, $note ) {
				return isset( $vars[ $m[1] ] ) ? $vars[ $m[1] ] : '<em>' . esc_html( $note ) . '</em>';
			},
			(string) $content
		);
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

        // Adres bir bütün olarak seçilir; ayrı teslimatın boş alanları faturadan doldurulmaz.
        $shipping=$order->get_shipping_address_1()!=='';
        $ship=static function($field)use($order,$shipping){$method='get_'.($shipping?'shipping_':'billing_').$field;return $order->$method();};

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
            // Ayrı adres varsa boş opsiyonel alanlar aynen korunur.
            'teslimat_adi'       => $ship('first_name'),
            'teslimat_soyadi'    => $ship('last_name'),
            'teslimat_sirket'    => $ship('company'),
            'teslimat_adres_1'   => $ship('address_1'),
            'teslimat_adres_2'   => $ship('address_2'),
            'teslimat_ilce'      => $meta($shipping?'_shipping_ilce':'_billing_ilce'),
            'teslimat_il'        => $state($ship('state')),
            'teslimat_sehir'     => $ship('city'),
            'teslimat_posta_kodu'=> $ship('postcode'),
            'teslimat_ulke'      => $country($ship('country')),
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
			if ( array_key_exists( $k, $posted ) ) {
				return is_scalar($posted[$k]) ? sanitize_text_field( (string) $posted[ $k ] ) : '';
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
        $shipping=!empty($posted['ship_to_different_address'])?'shipping_':'billing_';
        $countries=WC()->countries->get_countries();
        $country=static function($code)use($countries){return $countries[$code]??$code;};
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
			'fatura_sirket'      => $g('billing_fatura_tipi')==='kurumsal' ? ($g('billing_firma') ?: $g('billing_company')) : $g('billing_company'),
			'fatura_adres_1'     => $g( 'billing_address_1' ),
			'fatura_adres_2'     => $g( 'billing_address_2' ),
			'fatura_ilce'        => $g( 'billing_ilce' ),
			'fatura_il'          => $g( 'billing_state' ),
			'fatura_sehir'       => $g( 'billing_city' ),
			'fatura_posta_kodu'  => $g( 'billing_postcode' ),
			'fatura_ulke'        => $country($g('billing_country') ?: 'TR'),
			'fatura_telefon'     => $g( 'billing_phone' ),
			'fatura_eposta'      => $g( 'billing_email' ),
            // Ayrı teslimat adresi seçilmişse canlı shipping alanlarını kullan.
            'teslimat_adi'       => $g($shipping.'first_name'),
            'teslimat_soyadi'    => $g($shipping.'last_name'),
            'teslimat_sirket'    => $g($shipping.'company'),
            'teslimat_adres_1'   => $g($shipping.'address_1'),
            'teslimat_adres_2'   => $g($shipping.'address_2'),
            'teslimat_ilce'      => $g($shipping.'ilce'),
            'teslimat_il'        => $g($shipping.'state'),
            'teslimat_sehir'     => $g($shipping.'city'),
            'teslimat_posta_kodu'=> $g($shipping.'postcode'),
            'teslimat_ulke'      => $country($g($shipping.'country') ?: 'TR'),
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
        return preg_replace_callback('/{{\s*([a-z][a-z0-9_]*)\s*}}/',static function($m)use($vars){
            if(!array_key_exists($m[1],$vars))return $m[0];
            return in_array($m[1],['urunler','urun_tablosu'],true)?wp_kses_post($vars[$m[1]]):esc_html((string)$vars[$m[1]]);
        },(string)$template);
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
        // Yeni sipariş yalnız oluşturulurken dondurulmuş şablondan tamamlanabilir.
        if(!$order->get_meta('_vst_contract_snapshot') && $order->get_meta('_vst_contract_frozen'))$this->capture_order($order);
        $snapshot=$order->get_meta('_vst_contract_snapshot');
        foreach($this->docs() as $key=>$doc){
            $html=$snapshot['documents'][$key]['html']??'';
            // Eski sipariş: mevcut arşivi tekrar ekle, güncel şablonla geçmiş belge uydurma.
            $file=$this->write_file($order,$key,$doc['title'],$html,$html!=='',$snapshot['documents'][$key]['hash']??'');
            if($file && !in_array($file,$attachments,true))$attachments[]=$file;
        }
		return $attachments;
	}

    /** Woo'nun pending/failed siparişi yeniden kullandığı gerçek checkout denemesi. */
    public function freeze_checkout_order($order){
        if(!$order instanceof WC_Order)return;
        if($order->get_meta('_vst_contract_frozen') && $order->has_status(['pending','failed'])){
            $order->add_meta_data('_vst_contract_previous_attempt',['frozen'=>$order->get_meta('_vst_contract_frozen'),'snapshot'=>$order->get_meta('_vst_contract_snapshot')],false);
            $order->delete_meta_data('_vst_contract_frozen');
            $order->delete_meta_data('_vst_contract_snapshot');
        }
        $this->freeze_order($order);
    }
    /** Sipariş henüz kaydedilmeden, şablon ve kişiselleştirme değerlerini dondur. */
    public function freeze_order($order){
        if(!$order instanceof WC_Order || $order->get_meta('_vst_contract_frozen') || $order->get_meta('_vst_contract_snapshot'))return;
        $templates=VST_Contract_Templates::all();
        $order->update_meta_data('_vst_contract_frozen',['templates'=>$templates,'values'=>$this->variables($order),'at'=>time()]);
    }
    /** Atanan sipariş numarasıyla bir kez render edilir; e-posta tekrarı belgeyi değiştirmez. */
    public function capture_order($order){
        if(!$order instanceof WC_Order || !$order->get_id() || $order->get_meta('_vst_contract_snapshot'))return;
        $frozen=$order->get_meta('_vst_contract_frozen');if(!is_array($frozen))return;
        $vars=$frozen['values'];$vars['siparis_no']=$order->get_order_number();
        $created=$order->get_date_created();
        $vars['siparis_tarihi']=$created?$created->date_i18n('d.m.Y'):wp_date('d.m.Y',$frozen['at']);
        $vars['siparis_saati']=$created?$created->date_i18n('H:i'):wp_date('H:i',$frozen['at']);
        $documents=[];
        foreach($this->docs() as $key=>$doc){
            $template=$frozen['templates'][$key]['content'];
            $html=wp_kses_post($this->render_with(wpautop($template),$vars));
            $documents[$key]=['title'=>$doc['title'],'html'=>$html,'template_hash'=>hash('sha256',$template),'hash'=>hash('sha256',$html)];
        }
        $order->update_meta_data('_vst_contract_snapshot',['created_at'=>$frozen['at'],'documents'=>$documents]);
        $order->save_meta_data();
        // Belgeleri hemen üret (PDF): yönetim/PivoXML'de e-posta gitmeden de görünsün; e-posta aynı dosyayı ekler.
        foreach($documents as $key=>$d){$this->write_file($order,$key,$d['title'],$d['html'],true,$d['hash']);}
    }

	/** Belgeyi uploads/velocity-contracts/{...}-{hash}.html olarak yaz; yolu döndür (idempotent). */
	private function write_file( $order, $key, $title, $body_html, $create = true, $document_hash = '' ) {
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
		$hash = substr( wp_hash( $order->get_id() . '|' . $key . '|' . $order->get_order_key() . ( $document_hash ? '|' . $document_hash : '' ) ), 0, 20 );
		$base = $dir . '/' . sanitize_file_name( remove_accents( $title ) . '-' . $order->get_order_number() . '-' . $hash );
		// Önce PDF; daha önce (dompdf yokken) HTML üretilmişse ve PDF şimdi üretilebiliyorsa PDF de yazılır, PDF tercih edilir.
		if ( file_exists( $base . '.pdf' ) ) {
			return $base . '.pdf';
		}
		if ( $create && '' !== trim( (string) $body_html ) ) {
			$doc = $this->wrap_html( $title, $body_html );
			$pdf = $this->to_pdf( $doc );
			if ( '' !== $pdf ) {
				file_put_contents( $base . '.pdf', $pdf ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- uploads içi, HTTP'ye kapalı dizin.
				return $base . '.pdf';
			}
			if ( ! file_exists( $base . '.html' ) ) {
				file_put_contents( $base . '.html', $doc ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- PDF üretilemedi: yazdırılabilir HTML.
			}
		}
		return file_exists( $base . '.html' ) ? $base . '.html' : '';
	}

	/** Yazdırılabilir tam HTML belge (stil gömülü — tarayıcıdan PDF'e basılabilir). */
	private function wrap_html( $title, $body ) {
		$css = '@page{margin:18mm 16mm}body{font-family:\'DejaVu Sans\',Arial,sans-serif;font-size:13px;line-height:1.6;color:#222;max-width:820px;margin:24px auto;padding:0 24px}h1{font-size:20px}h2{font-size:16px}h3{font-size:14px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px 8px;text-align:left}ul{padding-left:18px}';
		return '<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>' . esc_html( $title ) . '</title><style>' . $css . '</style></head><body><h1>' . esc_html( $title ) . '</h1>' . $body . '</body></html>';
	}
}
