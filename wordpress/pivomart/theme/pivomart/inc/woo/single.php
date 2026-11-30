<?php
/**
 * Ürün detay sayfası — satış odaklı parçalar (spec 5A). Teknik kanca haritası spec 5A.4 ile birebir:
 * WooCommerce'in tüm tek ürün kancaları korunur; tema parçaları tanımlı önceliklerle eklenir.
 * Her parça `pm_product_part_<ad>_enabled` filtresiyle kapatılabilir.
 *
 * @package Pivomart
 */

use Pivomart\Alternatives;
use Pivomart\Cache;
use Pivomart\Facts;
use Pivomart\Pricing;
use Pivomart\Render;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

function pm_part_on( string $name ): bool {
	// Panelden açılıp kapatılabilen bölümler (Pivomart → Ürün sayfası).
	$from_settings = in_array( $name, array( 'related', 'alternatives', 'together', 'recent', 'relations', 'stock', 'cutoff', 'actions', 'trust', 'colors' ), true ) ? (bool) Settings::get( 'product.show_' . $name, true ) : true;
	// Alternatifler: ürün tükendiğinde ayrı ayar ("Stokta olan alternatifler" kurtarma kutusu).
	if ( 'alternatives' === $name && isset( $GLOBALS['product'] ) && $GLOBALS['product'] instanceof WC_Product && ! $GLOBALS['product']->is_in_stock() ) {
		$from_settings = (bool) Settings::get( 'product.show_alternatives_oos', true );
	}
	return (bool) apply_filters( 'pm_product_part_' . $name . '_enabled', $from_settings );
}

add_action(
	'init',
	static function () {
		// Galeri: Woo'nun galerisi (20) yerine aynı öncelikte bizimki. İndirim rozeti (10) galeri içinde.
		remove_action( 'woocommerce_before_single_product_summary', 'woocommerce_show_product_sale_flash', 10 );
		remove_action( 'woocommerce_before_single_product_summary', 'woocommerce_show_product_images', 20 );
		add_action( 'woocommerce_before_single_product_summary', 'pm_product_gallery', 20 );

		$parts = array(
			'brand'     => 7,
			'price_ext' => 12,
			'payment'   => 14,
			'colors'    => 15,
			'social'    => 16,
			'compat'    => 22,
			'cutoff'    => 26,
			'stock'     => 28,
			'oos'       => 31,
			'delivery_box' => 31, // Sepete Ekle formunun altı (oos ile aynı öncelik; ikisi aynı üründe hiç birlikte çıkmaz).
			'actions'   => 32,
			'bulk'      => 34,
			'trust'     => 45,
		);
		foreach ( $parts as $name => $prio ) {
			// Geri çağırım saklanır: ürün özeti sırası (product.summary_order) bunu kaldırıp yeni öncelikle ekler.
			$GLOBALS['pm_summary_cbs'][ $name ] = static function () use ( $name ) {
				if ( pm_part_on( $name ) ) {
					call_user_func( 'pm_part_' . str_replace( '-', '_', $name ) );
				}
			};
			add_action( 'woocommerce_single_product_summary', $GLOBALS['pm_summary_cbs'][ $name ], $prio );
		}
		add_action( 'woocommerce_after_add_to_cart_button', 'pm_part_buy_now', 5 );
		// Özette görünecekler (Pivomart → Ürün sayfası): kısa açıklama (20) ve alt bilgi satırları (40).
		if ( ! Settings::get( 'product.show_excerpt', true ) ) {
			remove_action( 'woocommerce_single_product_summary', 'woocommerce_template_single_excerpt', 20 );
		}
		if ( ! Settings::get( 'product.show_meta', true ) ) {
			remove_action( 'woocommerce_single_product_summary', 'woocommerce_template_single_meta', 40 );
		}

		// Müşteri puanı: WooCommerce'in yıldızları (yalnız puanlı üründe) yerine panel ayarına göre (Ürün sayfası / Ürün
		// kartı → Müşteri puanı yıldızları: gösterme · yalnız değerlendirmesi olanda · her üründe).
		remove_action( 'woocommerce_single_product_summary', 'woocommerce_template_single_rating', 10 );
		add_action( 'woocommerce_single_product_summary', 'pm_part_rating', 6 );
		remove_action( 'woocommerce_after_shop_loop_item_title', 'woocommerce_template_loop_rating', 5 );
		add_action( 'woocommerce_after_shop_loop_item_title', 'pm_card_rating', 5 );

		// Alt bölümler: Woo'nun yukarı satış (15) bloğu → alternatifler (8); ilgili ürünler (20) → aynı yerde bizimki;
		// sekmeler (10) → aynı yerde sekme/akordeon görünümümüz (woocommerce_product_tabs filtresi korunur).
		remove_action( 'woocommerce_after_single_product_summary', 'woocommerce_upsell_display', 15 );
		remove_action( 'woocommerce_after_single_product_summary', 'woocommerce_output_related_products', 20 );
		remove_action( 'woocommerce_after_single_product_summary', 'woocommerce_output_product_data_tabs', 10 );
		add_action( 'woocommerce_after_single_product_summary', static fn() => pm_part_on( 'together' ) && pm_part_together(), 6 );
		add_action( 'woocommerce_after_single_product_summary', static fn() => pm_part_on( 'alternatives' ) && pm_part_alternatives(), 8 );
		add_action( 'woocommerce_after_single_product_summary', 'pm_part_tabs', 10 );
		add_action( 'woocommerce_after_single_product_summary', static fn() => pm_part_on( 'related' ) && pm_part_related(), 20 );
		add_action( 'woocommerce_after_single_product_summary', static fn() => pm_part_on( 'recent' ) && pm_part_recent(), 25 );
		add_action( 'woocommerce_after_single_product', static fn() => pm_part_on( 'sticky' ) && pm_part_sticky() );

		add_filter( 'woocommerce_product_tabs', 'pm_product_tabs_filter', 20 );
		// Sekme başlığı zaten görünüyor; Woo'nun sekme içindeki <h2> başlıkları basılmaz (h1 yalnız ürün adı, h2/h3'ü yönetici açıklamada ekler).
		add_filter( 'woocommerce_product_description_heading', '__return_empty_string' );
		add_filter( 'woocommerce_product_additional_information_heading', '__return_empty_string' );
		// Woo'nun form içi stok satırı ("3 adet stokta"): stok parçamız (28) aynı bilgiyi çubukla gösteriyor → çift olmasın.
		// Tükendi/ön sipariş metinleri de parçamızda. Liste/hızlı görünüm gibi diğer yerlerde Woo'nunki kalır.
		add_filter( 'woocommerce_get_stock_html', static fn( $html ) => ( is_product() && did_action( 'woocommerce_before_single_product_summary' ) && ! did_action( 'woocommerce_after_single_product_summary' ) ) ? '' : $html );
	}
);

/* ───────────── Ürün özeti sırası (Pivomart → Ürün sayfası → Ürün özeti sırası) ───────────── */

/**
 * Sıralanabilir özet bileşenlerinin geri çağırımları (SummaryOrder anahtarı → callable). WooCommerce'in kendi parçaları
 * adıyla; tema parçaları single.php döngüsünün sakladığı kapanışlarla; diğer dosyalardakiler adlı işlevlerle.
 */
function pm_summary_callbacks(): array {
	return array_merge(
		(array) ( $GLOBALS['pm_summary_cbs'] ?? array() ),
		array(
			'title'       => 'woocommerce_template_single_title',
			'rating'      => 'pm_part_rating',
			'price'       => 'woocommerce_template_single_price',
			'member'      => 'pm_part_member_box',
			'campaign'    => 'pm_part_campaign_note',
			'excerpt'     => 'woocommerce_template_single_excerpt',
			'add_to_cart' => 'woocommerce_template_single_add_to_cart',
			'relations'   => 'pm_part_relations_hook',
			'meta'        => 'woocommerce_template_single_meta',
		)
	);
}

/** Panelde gizlenen özet bileşenleri (product.summary_hidden; boş = hepsi görünür). İstek başına bir kez okunur. */
function pm_summary_hidden(): array {
	static $hidden = null;
	if ( null === $hidden ) {
		$hidden = Pivomart\SummaryOrder::clean_hidden( Settings::get( 'product.summary_hidden', array() ) );
	}
	return $hidden;
}

/**
 * Paneldeki sırayı ve göster/gizle seçimini uygular (ikisi de boşsa hiçbir şey yapmaz = bugünkü sayfa). Ürün içeriği
 * basılmadan hemen önce çalışır; böylece başka bir eklentinin/alt temanın init'te yaptığı kaldırma (remove_action … 30)
 * hâlâ bildiği öncelikte işe yarar.
 *  - Gizli bileşenin geri çağırımı bulunduğu öncelikten kaldırılır (sayfada hiç basılmaz); yuvası boş kalır. Kendi ayarı
 *    zaten kapattıysa kanca yoktur, dokunulacak bir şey de yoktur (iki ayar da açıkken görünür).
 *  - Sıralamada yalnız VARSAYILAN önceliğinde duran geri çağırım taşınır: kapatılmış (ayar/eklenti kaldırmış) ya da
 *    başkasınca taşınmış bileşene dokunulmaz. PivoXML ve diğer eklentilerin kancaları hiç değişmez (SummaryOrder: yuva modeli).
 */
function pm_summary_apply(): void {
	static $done = false;
	if ( $done ) {
		return;
	}
	$done   = true;
	$order  = Pivomart\SummaryOrder::clean( Settings::get( 'product.summary_order', array() ) );
	$hidden = pm_summary_hidden();
	if ( ! $order && ! $hidden ) {
		return;
	}
	$hook = 'woocommerce_single_product_summary';
	$cbs  = pm_summary_callbacks();
	foreach ( $hidden as $k ) {
		$cb = $cbs[ $k ] ?? null;
		$at = $cb ? has_action( $hook, $cb ) : false;
		if ( false !== $at ) {
			remove_action( $hook, $cb, (int) $at );
		}
	}
	if ( ! $order ) {
		return;
	}
	$prio  = Pivomart\SummaryOrder::priorities( $order );
	$moved = array();
	foreach ( $order as $k ) {
		$cb = $cbs[ $k ] ?? null;
		if ( $cb && ! in_array( $k, $hidden, true ) && Pivomart\SummaryOrder::PARTS[ $k ][0] === has_action( $hook, $cb ) ) {
			remove_action( $hook, $cb, Pivomart\SummaryOrder::PARTS[ $k ][0] );
			$moved[ $k ] = $cb;
		}
	}
	foreach ( $order as $k ) { // Aynı öncelikte liste sırası korunsun diye hepsi kaldırıldıktan sonra sırayla eklenir.
		if ( isset( $moved[ $k ] ) ) {
			add_action( $hook, $moved[ $k ], $prio[ $k ] );
		}
	}
}
add_action( 'woocommerce_before_single_product', 'pm_summary_apply', 99 );
add_action( 'woocommerce_before_single_product_summary', 'pm_summary_apply', 0 ); // Şablonu farklı olan sayfalar için yedek.

/* ───────────── Galeri ───────────── */

function pm_product_gallery(): void {
	global $product;
	$ids = array_values( array_filter( array_merge( array( (int) $product->get_image_id() ), array_map( 'intval', $product->get_gallery_image_ids() ) ) ) );
	$d   = pm_card_data( $product );
	Render::variant(
		Pivomart\Registry::get( 'product-body' ),
		(string) Settings::get( 'product.variant', 'thumbs-bottom' ),
		array(
			'ids'    => $ids,
			'badges' => $d['badges'],
			'title'  => $product->get_name(),
			// PivoXML "Fotoğraf & Video" → görselin sağ altında "Videoyu İzle" (yoksa buton basılmaz).
			'videos' => Pivomart\Videos::parse( (string) get_post_meta( $product->get_id(), Pivomart\Videos::META, true ) ),
		)
	);
}

/* ───────────── Özet parçaları ───────────── */

function pm_part_brand(): void {
	global $product;
	$b   = Settings::get( 'product.show_brand', true ) ? pm_display_brand( $product ) : null;
	$sku = Settings::get( 'product.show_sku', true ) ? $product->get_sku() : '';
	$bar = Settings::get( 'product.show_barcode', false ) ? pm_product_barcode( $product ) : '';
	if ( ! $b && ! $sku && ! $bar ) {
		return;
	}
	echo '<div class="pm-pd__brandline">';
	if ( $b ) {
		$logo = $b['logo'] ? wp_get_attachment_image( $b['logo'], 'thumbnail', false, array( 'class' => 'pm-pd__brandlogo', 'alt' => $b['name'], 'loading' => 'lazy' ) ) : '';
		$in   = $logo ? $logo : esc_html( $b['name'] );
		// Görünen bağlantı metni yalnız gezinme içindir; yapısal veride (JSON-LD) marka yalnız adıyla geçer (Merchant).
		if ( $b['url'] ) {
			// Logo varsa logo + "ürünlerini inceleyin"; yoksa marka adı yalnız bir kez: "<b>Zig</b> ürünlerini inceleyin ›".
			echo '<a class="pm-pd__brand' . ( $logo ? '' : ' is-text' ) . '" href="' . esc_url( $b['url'] ) . '">' . ( $logo ? $logo : '' ) . '<span class="pm-pd__brandall">' . ( $logo ? '' : '<b>' . esc_html( $b['name'] ) . '</b> ' ) . esc_html( pm_txt( 'pd_brand_all' ) ) . pm_icon( 'chevron-right' ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput -- $logo wp_get_attachment_image.
		} else {
			echo '<span class="pm-pd__brand">' . $in . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
	}
	if ( $sku ) {
		$pm_sku_l = pm_txt( 'pd_sku' );
		echo '<span class="pm-pd__sku">' . ( '' !== $pm_sku_l ? esc_html( $pm_sku_l ) . ' ' : '' ) . '<strong>' . esc_html( $sku ) . '</strong></span>';
	}
	if ( $bar ) {
		$pm_bar_l = pm_txt( 'pd_barcode' );
		echo '<span class="pm-pd__sku pm-pd__barcode">' . ( '' !== $pm_bar_l ? esc_html( $pm_bar_l ) . ' ' : '' ) . '<strong>' . esc_html( $bar ) . '</strong></span>';
	}
	echo '</div>';
}

/** Fiyat ekleri: kazanç, son 30 günün en düşük fiyatı, KDV dahil, indirim bitiş sayacı, ücretsiz kargo durumu. */
function pm_part_price_ext(): void {
	global $product;
	$out = array();
	if ( $product->is_on_sale() && ! $product->is_type( 'variable' ) ) {
		// Kazanç tutarı gösterilmez; üstü çizili fiyatın ne olduğu açıkça yazılır (yönetmelik).
		$pm_ref = pm_reference_price( $product );
		if ( $pm_ref ) {
			$pm_low = pm_txt( 'price_low30_note' );
			if ( '' !== $pm_low ) {
				$out[] = '<span class="pm-pd__low30">' . esc_html( $pm_low ) . '</span>';
			}
		}
		// Geri sayım yalnız görünen (kanıtlı) bir indirim varken: indirim gösterilmeyen üründe "bitiyor" demek yanıltır.
		$to = $product->get_date_on_sale_to();
		if ( $pm_ref && $to && $to->getTimestamp() > time() && $to->getTimestamp() - time() < 14 * DAY_IN_SECONDS ) {
			$out[] = '<span class="pm-pd__ends" data-pm-countdown="' . esc_attr( (string) $to->getTimestamp() ) . '">' . pm_icon( 'clock' ) . '<span>' . esc_html( pm_txt( 'price_sale_ends' ) ) . ' <b></b></span></span>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
	}
	// Fiyatı düştü (indirim değil, normal fiyat indi): kaçtan kaça + önceki fiyatın tanımı (yönetmelik: son 30 günün en düşüğü).
	$pm_drop = pm_price_drop_ref( $product );
	if ( $pm_drop ) {
		$cur          = pm_display_price( $product );
		list( $a, $b ) = Pricing::suffixes( get_woocommerce_currency_symbol() );
		$line         = pm_txt_html( 'price_drop_line', array( 'onceki' => wc_price( $pm_drop ), 'simdi' => wc_price( $cur ), 'fark' => wc_price( $pm_drop - $cur ) ), array( 'den' => $a, 'ye' => $b ) );
		if ( '' !== $line ) {
			$note  = pm_txt( 'price_drop_note' );
			$out[] = '<span class="pm-pd__drop">' . pm_icon( 'trending-down' ) . '<span><span class="pm-pd__drop-l">' . $line . '</span>' . ( '' !== $note ? '<span class="pm-pd__drop-n">' . esc_html( $note ) . '</span>' : '' ) . '</span></span>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
	}
	if ( $out ) {
		echo '<div class="pm-pd__priceext">' . implode( '', $out ) . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	// Ücretsiz kargo: ürün tek başına eşiği geçiyorsa ya da PivoXML ürün bazlı bayrağı varsa. Sepete göre kalan tutar istemcide.
	$min = Facts::get( 'ucretsiz_kargo_esigi' );
	if ( null === $min || ! Settings::get( 'product.ship_line', true ) ) {
		return;
	}
	$pm_pk = pm_display_price( $product ) * pm_pack_qty( $product ); // Paket fiyatı açıksa sepete giren tutar.
	$free  = 'yes' === $product->get_meta( '_vst_free_shipping' ) || $pm_pk >= (float) $min;
	if ( class_exists( 'VST_Free_Shipping' ) && VST_Free_Shipping::badged( $product->get_id() ) ) {
		return; // PivoXML rozeti (öncelik 11) zaten bastı — çift gösterme.
	}
	echo '<div class="pm-pd__ship" data-pm-ship="' . esc_attr( $free ? 'free' : (string) $min ) . '" data-pm-price="' . esc_attr( (string) $pm_pk ) . '">';
	echo pm_icon( 'truck' ); // phpcs:ignore WordPress.Security.EscapeOutput
	echo '<span>' . esc_html( pm_txt( $free ? 'pd_ship_free' : 'pd_ship_min' ) ) . '</span></div>';
}

/** Ödeme seçenekleri (etkin ödeme yöntemlerinden — gerçek veri) + kampanya kutusu (ayar + geçerli kupon). */
function pm_part_payment(): void {
	$titles = array();
	if ( Settings::get( 'product.payment_line', true ) && function_exists( 'WC' ) && WC()->payment_gateways() ) {
		foreach ( WC()->payment_gateways()->get_available_payment_gateways() as $g ) {
			$titles[] = wp_strip_all_tags( $g->get_title() );
		}
	}
	if ( $titles ) {
		echo '<div class="pm-pd__pay">' . pm_icon( 'credit-card' ) . '<span>' . ( '' !== pm_txt( 'pd_payment' ) ? esc_html( pm_txt( 'pd_payment' ) ) . ' ' : '' ) . '<b>' . esc_html( implode( ', ', array_unique( $titles ) ) ) . '</b></span></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	$c    = (array) Settings::get( 'product.campaign', array() );
	$text = isset( $c['text'] ) ? Facts::text( (string) $c['text'] ) : null;
	if ( ! $text ) {
		return;
	}
	$code = strtoupper( trim( (string) ( $c['coupon'] ?? '' ) ) );
	$ok   = false;
	if ( '' !== $code && function_exists( 'wc_get_coupon_id_by_code' ) && wc_get_coupon_id_by_code( $code ) ) {
		$coupon = new WC_Coupon( $code );
		$exp    = $coupon->get_date_expires();
		$ok     = ( ! $exp || $exp->getTimestamp() > time() ) && ( ! $coupon->get_usage_limit() || $coupon->get_usage_count() < $coupon->get_usage_limit() );
	}
	echo '<div class="pm-pd__camp">' . pm_icon( 'discount' ) . '<span>' . esc_html( $text ) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput
	if ( $ok ) {
		echo '<button type="button" class="pm-pd__coupon" data-pm-copy="' . esc_attr( $code ) . '">' . esc_html( $code ) . pm_icon( 'copy' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</div>';
}

function pm_part_social(): void {
	global $product;
	$n = pm_sales_30d( $product->get_id() );
	$txt = pm_txt( 'pd_social', array( 'adet' => number_format_i18n( $n ) ) );
	if ( $n < (int) Settings::get( 'product.social_min', 5 ) || '' === $txt ) {
		return;
	}
	echo '<div class="pm-pd__social">' . pm_icon( 'flame' ) . '<span>' . esc_html( $txt ) . '</span></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
}

/** Uyumlu modeller: ürün meta (_pm_compat_models, her satır bir model) ya da ayarda seçilen öznitelik. */
function pm_compat_models( WC_Product $p ): array {
	$raw    = (string) get_post_meta( $p->get_id(), '_pm_compat_models', true );
	$models = array_values( array_filter( array_map( 'trim', preg_split( '/\r\n|\n|,/', $raw ) ) ) );
	$attr   = (string) Settings::get( 'product.compat_attr', '' );
	if ( ! $models && '' !== $attr ) {
		$models = array_map( 'trim', explode( ',', (string) $p->get_attribute( $attr ) ) );
	}
	return array_slice( array_values( array_unique( array_filter( $models ) ) ), 0, 60 );
}

function pm_part_compat(): void {
	global $product;
	$m = pm_compat_models( $product );
	if ( ! $m ) {
		return;
	}
	echo '<div class="pm-pd__compat"><span class="pm-pd__compat-t">' . pm_icon( 'printer' ) . esc_html( pm_txt( 'pd_compat' ) ) . '</span><ul class="pm-pd__compat-l">'; // phpcs:ignore WordPress.Security.EscapeOutput
	foreach ( array_slice( $m, 0, 8 ) as $model ) {
		echo '<li><a href="' . esc_url( add_query_arg( array( 's' => $model, 'post_type' => 'product' ), home_url( '/' ) ) ) . '">' . esc_html( $model ) . '</a></li>';
	}
	if ( count( $m ) > 8 ) {
		echo '<li><a href="#pm-tab-pm_compat" data-pm-tab-open="pm_compat">' . esc_html( pm_txt( 'pd_compat_more', array( 'adet' => (int) ( count( $m ) - 8 ) ) ) ) . '</a></li>';
	}
	echo '</ul></div>';
}

function pm_part_cutoff(): void {
	global $product;
	if ( function_exists( 'pm_dbox_active' ) && pm_dbox_active( $product ) ) {
		return; // Teslimat kutusu aynı bilgiyi (kalan süre) kendi içinde gösterir.
	}
	$cut = (string) Facts::get( 'kesim_saati' );
	// "Bugün kargoda" yalnız stoktan hemen gönderilebilen üründe: ön sipariş/tedarikli ya da mağaza genelinden uzun
	// hazırlık süresi olan üründe gösterilmez.
	if ( '' === $cut || ! $product->is_in_stock() || $product->is_on_backorder( 1 ) || pm_product_lead_days( $product ) > max( 1, (int) Facts::get( 'hazirlik_gunu' ) ) || ! preg_match( '/^([01]\d|2[0-3]):[0-5]\d$/', $cut ) ) {
		return;
	}
	// Önbellekli sayfada doğru kalsın diye hesap istemcide (Türkiye UTC+3, yaz saati yok).
	echo '<div class="pm-pd__cutoff" data-pm-cutoff="' . esc_attr( $cut ) . '" hidden>' . pm_icon( 'truck-delivery' ) . '<span>' . esc_html( pm_txt( 'pd_cutoff', array( 'saat' => $cut ) ) ) . ' — <b></b> ' . esc_html( pm_txt( 'pd_cutoff_left' ) ) . '</span></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
}

function pm_part_stock(): void {
	global $product;
	if ( $product->is_type( 'variable' ) ) {
		return;
	}
	if ( ! $product->is_in_stock() ) {
		echo '<div class="pm-pd__stock is-out">' . pm_icon( 'alert-circle' ) . '<span>' . esc_html( pm_txt( 'pd_stock_out' ) ) . '</span></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
		return;
	}
	if ( $product->is_on_backorder() ) {
		echo '<div class="pm-pd__stock is-back">' . pm_icon( 'clock' ) . '<span>' . esc_html( pm_txt( 'pd_stock_back' ) ) . '</span></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
		return;
	}
	$qty = $product->managing_stock() ? (int) $product->get_stock_quantity() : null;
	$low = (int) Settings::get( 'product.low_stock', 5 );
	$max = (int) Settings::get( 'product.stock_bar_max', 20 );
	$txt = ( null !== $qty && $qty > 0 && $qty <= $low ) ? pm_txt( 'pd_stock_low', array( 'adet' => (int) $qty ) ) : pm_txt( 'pd_stock_in' );
	echo '<div class="pm-pd__stock' . ( null !== $qty && $qty <= $low ? ' is-low' : '' ) . '">' . pm_icon( 'circle-check' ) . '<span>' . esc_html( $txt ) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput
	if ( null !== $qty && $qty > 0 && $qty <= $max ) {
		echo '<span class="pm-pd__stockbar" aria-hidden="true"><i style="width:' . (int) max( 6, round( $qty / $max * 100 ) ) . '%"></i></span>';
	}
	echo '</div>';
}

function pm_part_buy_now(): void {
	global $product;
	if ( ! Settings::get( 'product.buy_now', true ) || '' === pm_txt( 'pd_buy_now' ) || ! $product || ! $product->is_purchasable() || ! $product->is_in_stock() || $product->is_type( 'external' ) || $product->is_type( 'grouped' ) ) {
		return;
	}
	echo '<button type="submit" name="pm_buy_now" value="1" class="pm-btn pm-btn--dark pm-pd__buynow">' . esc_html( pm_txt( 'pd_buy_now' ) ) . '</button>';
}

/** "Hemen Al" (JS'siz yol): sepete ekledikten sonra ödeme sayfasına. */
add_filter(
	'woocommerce_add_to_cart_redirect',
	static function ( $url ) {
		return ! empty( $_REQUEST['pm_buy_now'] ) ? wc_get_checkout_url() : $url; // phpcs:ignore WordPress.Security.NonceVerification
	},
	99
);

/** Tükendi kurtarma: haber ver formu + benzerleri. */
function pm_part_oos(): void {
	global $product;
	if ( $product->is_in_stock() || $product->is_type( 'variable' ) ) {
		return;
	}
	?>
	<div class="pm-pd__oos">
		<p class="pm-pd__oos-t"><?php echo pm_icon( 'bell' ); // phpcs:ignore ?><?php echo esc_html( pm_txt( 'stock_title' ) ); ?></p>
		<form class="pm-alert" data-pm-alert="<?php echo esc_attr( rest_url( 'pivomart/v1/stock-alert' ) ); ?>" novalidate>
			<input type="hidden" name="product" value="<?php echo (int) $product->get_id(); ?>">
			<label class="pm-sr" for="pm-alert-email"><?php echo esc_html( pm_txt( 'stock_email_ph' ) ); ?></label>
			<div class="pm-alert__row">
				<input id="pm-alert-email" type="email" name="email" required placeholder="<?php echo esc_attr( pm_txt( 'stock_email_ph' ) ); ?>" autocomplete="email">
				<button class="pm-btn pm-btn--primary" type="submit"><?php echo esc_html( pm_txt( 'stock_btn' ) ); ?></button>
			</div>
			<label class="pm-alert__hp" aria-hidden="true">Web sitesi<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
			<label class="pm-alert__consent"><input type="checkbox" name="consent" value="1" required> <span><?php echo esc_html( pm_alert_consent() ); ?></span></label>
			<p class="pm-alert__msg" role="status" aria-live="polite"></p>
		</form>
		<?php if ( pm_part_on( 'alternatives' ) ) : ?><a class="pm-pd__oos-alt" href="#pm-alternatives"><?php echo pm_icon( 'arrow-right' ); // phpcs:ignore ?><?php echo esc_html( pm_txt( 'pd_oos_alt' ) ); ?></a><?php endif; ?>
	</div>
	<?php
}

function pm_part_actions(): void {
	global $product;
	?>
	<?php
	$pm_on = static fn( string $k ): bool => (bool) Settings::get( 'product.act_' . $k, true );
	if ( ! $pm_on( 'wish' ) && ! $pm_on( 'compare' ) && ! $pm_on( 'share' ) && ! $pm_on( 'whatsapp' ) ) {
		return;
	}
	?>
	<div class="pm-pd__acts">
		<?php if ( $pm_on( 'wish' ) ) : ?>
			<button type="button" class="pm-pd__act" data-pm-wish="<?php echo (int) $product->get_id(); ?>" aria-pressed="false"><?php echo pm_icon( 'heart' ); // phpcs:ignore ?><span><?php echo esc_html( pm_txt( 'pd_wish' ) ); ?></span></button>
		<?php endif; ?>
		<?php echo function_exists( 'pm_compare_button' ) && $pm_on( 'compare' ) ? pm_compare_button( (int) $product->get_id(), 'pm-pd__act', true ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
		<?php if ( $pm_on( 'share' ) ) : ?>
			<button type="button" class="pm-pd__act" data-pm-share data-title="<?php echo esc_attr( $product->get_name() ); ?>" data-url="<?php echo esc_url( $product->get_permalink() ); ?>"><?php echo pm_icon( 'share' ); // phpcs:ignore ?><span><?php echo esc_html( pm_txt( 'pd_share' ) ); ?></span></button>
		<?php endif; ?>
		<?php if ( $pm_on( 'whatsapp' ) ) : ?>
			<a class="pm-pd__act" href="<?php echo esc_url( 'https://wa.me/?text=' . rawurlencode( $product->get_name() . ' ' . $product->get_permalink() ) ); ?>" target="_blank" rel="noopener"><?php echo pm_icon( 'brand-whatsapp' ); // phpcs:ignore ?><span><?php echo esc_html( pm_txt( 'pd_whatsapp' ) ); ?></span></a>
		<?php endif; ?>
	</div>
	<?php
}

function pm_part_bulk(): void {
	global $product;
	if ( ! $product instanceof \WC_Product || ! class_exists( '\\Pivomart\\Bulk' ) ) {
		return;
	}
	// Ürün bazında ayar (PivoXML > Toplu & Kurumsal Sipariş, meta _pm_bulk) site ayarını ezer.
	$card = \Pivomart\Bulk::resolve(
		(bool) Settings::get( 'product.show_bulk', true ),
		(array) Settings::get( 'product.bulk', array() ),
		\Pivomart\Bulk::parse( (string) get_post_meta( $product->get_id(), \Pivomart\Bulk::META, true ) )
	);
	if ( ! $card ) {
		return;
	}
	$url = \Pivomart\Schema::url( $card['url'] );
	if ( '' === $url && preg_match( '#^(mailto:|tel:)#i', $card['url'] ) ) {
		$url = $card['url'];
	}
	if ( '' === $url ) {
		$wa = preg_replace( '/\D/', '', (string) Facts::get( 'whatsapp' ) );
		if ( '' === $wa ) {
			return;
		}
		$vars = array( 'urun' => $product->get_name(), 'kod' => $product->get_sku(), 'adet' => $card['minQty'] ? (string) $card['minQty'] : '' );
		$msg  = '' !== $card['wa'] ? strtr( $card['wa'], array( '{urun}' => $vars['urun'], '{kod}' => $vars['kod'], '{adet}' => $vars['adet'] ) ) : pm_txt( 'pd_bulk_wa', $vars );
		$url  = 'https://wa.me/' . $wa . '?text=' . rawurlencode( $msg );
	}
	$sub = $card['text'];
	if ( $card['minQty'] ) {
		$sub = trim( $card['minQty'] . '+ adet' . ( '' !== $sub ? ' · ' . $sub : '' ) );
	}
	echo '<a class="pm-pd__bulk" href="' . esc_url( $url, array( 'http', 'https', 'mailto', 'tel' ) ) . '" target="_blank" rel="noopener">' . pm_icon( 'package' ) . '<span>' . esc_html( $card['label'] ) . ( '' !== $sub ? '<small class="pm-pd__bulk-sub">' . esc_html( $sub ) . '</small>' : '' ) . '</span>' . pm_icon( 'chevron-right' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
}

function pm_part_trust(): void {
	$items = array();
	foreach ( (array) Settings::get( 'product.trust', array() ) as $t ) {
		$title = Facts::text( (string) ( $t['title'] ?? '' ) );
		if ( ! $title ) {
			continue; // Mağaza bilgisi eksikse kutu gösterilmez (uydurma yok).
		}
		$items[] = array( 'icon' => (string) ( $t['icon'] ?? 'check' ), 'title' => $title, 'text' => (string) Facts::text( (string) ( $t['text'] ?? '' ) ), 'url' => (string) ( $t['url']['url'] ?? '' ) );
	}
	if ( ! $items ) {
		return;
	}
	echo '<ul class="pm-trust">';
	foreach ( $items as $it ) {
		$body = pm_icon( $it['icon'] ) . '<div><b>' . esc_html( $it['title'] ) . '</b>' . ( $it['text'] ? '<small>' . esc_html( $it['text'] ) . '</small>' : '' ) . '</div>';
		echo '<li>' . ( '' !== $it['url'] ? '<a class="pm-trust__a" href="' . esc_url( $it['url'] ) . '">' . $body . '</a>' : $body ) . '</li>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</ul>';
}

/* ───────────── Alt bölümler ───────────── */

/** Listelerde ürün satırı/kartı basarken döngü kancalarını çağıran yardımcı (GTM4WP/SEOPress liste izleme). */
function pm_loop_begin( string $name ): void {
	wc_set_loop_prop( 'name', $name );
	wc_set_loop_prop( 'is_shortcode', false );
}

function pm_part_together(): bool {
	global $product;
	$ids = array_slice( array_map( 'intval', $product->get_cross_sell_ids() ), 0, 4 );
	$items = array();
	foreach ( $ids as $id ) {
		$p = wc_get_product( $id );
		if ( $p && 'publish' === $p->get_status() && $p->is_visible() && $p->is_purchasable() && $p->is_in_stock() && $p->is_type( 'simple' ) ) {
			$items[] = $p;
		}
	}
	if ( ! $items || ! $product->is_in_stock() || ! $product->is_type( 'simple' ) ) {
		return false;
	}
	array_unshift( $items, $product );
	include PM_DIR . '/components/product-body/parts/together.php';
	return true;
}

/** @return int[] */
function pm_alternative_ids( WC_Product $p, int $limit = 6 ): array {
	return Cache::remember(
		'alt-' . $p->get_id() . '-' . Cache::version( 'products' ),
		12 * HOUR_IN_SECONDS,
		static function () use ( $p, $limit ) {
			$manual = array_map( 'intval', $p->get_upsell_ids() );
			$cats   = $p->get_category_ids();
			$deep   = 0;
			$depth  = -1;
			foreach ( $cats as $c ) {
				$d = count( get_ancestors( $c, 'product_cat' ) );
				if ( $d > $depth ) {
					$depth = $d;
					$deep  = (int) $c;
				}
			}
			$q = static function ( array $tax ) use ( $p, $limit ) {
				if ( ! $tax ) {
					return array();
				}
				return get_posts(
					array(
						'post_type'      => 'product',
						'post_status'    => 'publish',
						'fields'         => 'ids',
						'posts_per_page' => $limit + 2,
						'no_found_rows'  => true,
						'post__not_in'   => array( $p->get_id() ),
						'tax_query'      => array_merge( array( 'relation' => 'AND' ), $tax, array( array( 'taxonomy' => 'product_visibility', 'field' => 'name', 'terms' => array( 'exclude-from-catalog', 'outofstock' ), 'operator' => 'NOT IN' ) ) ), // phpcs:ignore WordPress.DB.SlowDBQuery
						'meta_key'       => 'total_sales', // phpcs:ignore WordPress.DB.SlowDBQuery
						'orderby'        => array( 'meta_value_num' => 'DESC', 'ID' => 'DESC' ),
					)
				);
			};
			$brand_cat = array();
			$cat_only  = array();
			if ( $deep ) {
				$cat_only = $q( array( array( 'taxonomy' => 'product_cat', 'terms' => array( $deep ), 'include_children' => false ) ) );
				$brands   = wp_get_post_terms( $p->get_id(), 'product_brand', array( 'fields' => 'ids' ) );
				if ( $brands && ! is_wp_error( $brands ) ) {
					$brand_cat = $q( array( array( 'taxonomy' => 'product_cat', 'terms' => array( $deep ), 'include_children' => false ), array( 'taxonomy' => 'product_brand', 'terms' => $brands ) ) );
				}
			}
			// Elle seçilenlerden stokta/yayımda olmayanlar atılır.
			$manual = array_values( array_filter( $manual, static fn( $id ) => ( $m = wc_get_product( $id ) ) && 'publish' === $m->get_status() && $m->is_visible() ) );
			return Alternatives::merge( $manual, pm_images_first( $brand_cat ), pm_images_first( $cat_only ), $p->get_id(), $limit );
		}
	);
}

function pm_part_alternatives(): bool {
	global $product;
	$ids = pm_alternative_ids( $product );
	// Stoktayken renk kutucuklarında görünen kardeş renkler alternatif listesinde tekrar edilmez (tükendiğinde kalır: kurtarma).
	if ( $ids && $product->is_in_stock() && function_exists( 'pm_color_siblings' ) && pm_part_on( 'colors' ) ) {
		$ids = array_values( array_diff( $ids, array_keys( pm_color_siblings( $product->get_id() ) ) ) );
	}
	if ( ! $ids ) {
		return false;
	}
	$main = $product;
	include PM_DIR . '/components/product-body/parts/alternatives.php';
	$GLOBALS['product'] = $main;
	return true;
}

/** Sekmeler: "Ürün özellikleri" (öznitelikler + marka/SKU/GTIN/ağırlık), "Uyumlu modeller", "Teslimat ve iade". */
function pm_product_tabs_filter( array $tabs ): array {
	global $product;
	if ( ! $product ) {
		return $tabs;
	}
	unset( $tabs['additional_information'] ); // İçeriği "Ürün özellikleri" sekmesine taşındı (öznitelik tablosu dahil).
	$desc_empty = '' === trim( wp_strip_all_tags( $product->get_description() ) );
	if ( $desc_empty ) {
		unset( $tabs['description'] );
	}
	$tabs['pm_specs'] = array( 'title' => pm_txt( 'pd_tab_specs' ), 'priority' => $desc_empty ? 5 : 15, 'callback' => 'pm_tab_specs' );
	if ( pm_compat_models( $product ) ) {
		$tabs['pm_compat'] = array( 'title' => pm_txt( 'pd_compat' ), 'priority' => 18, 'callback' => 'pm_tab_compat' );
	}
	if ( pm_delivery_lines() || '' !== pm_delivery_html() ) {
		$tabs['pm_delivery'] = array( 'title' => pm_txt( 'pd_tab_delivery' ), 'priority' => 40, 'callback' => 'pm_tab_delivery' );
	}
	// Video galerisi açıklama panelinin içinde (tabs.php); açıklama yoksa kendi sekmesinde.
	if ( $desc_empty && pm_video_gallery_items() ) {
		$tabs['pm_videos'] = array( 'title' => pm_txt( 'pd_videos' ), 'priority' => 4, 'callback' => 'pm_part_video_gallery' );
	}
	return $tabs;
}

/** Galeride gösterilecek videolar (ayara göre; gösterilmeyecekse boş). Sayfa başına bir kez okunur. */
function pm_video_gallery_items(): array {
	global $product;
	static $memo = array();
	if ( ! $product instanceof WC_Product ) {
		return array();
	}
	$id = $product->get_id();
	if ( ! isset( $memo[ $id ] ) ) {
		$list        = Pivomart\Videos::parse( (string) get_post_meta( $id, Pivomart\Videos::META, true ) );
		$memo[ $id ] = Pivomart\Videos::show_gallery( (string) Settings::get( 'product.video_gallery', 'multi' ), count( $list ) ) ? $list : array();
	}
	return $memo[ $id ];
}

/** "Ürün videoları" galerisi (Amazon tarzı küçük resim ızgarası + izleme penceresi). */
function pm_part_video_gallery(): void {
	$videos = pm_video_gallery_items();
	if ( ! $videos ) {
		return;
	}
	include PM_DIR . '/components/product-body/parts/video-gallery.php';
}

function pm_tab_specs(): void {
	global $product;
	$rows = array();
	$b    = pm_display_brand( $product );
	if ( $b ) {
		$rows[ pm_txt( 'pd_spec_brand' ) ] = $b['url'] ? '<a href="' . esc_url( $b['url'] ) . '">' . esc_html( $b['name'] ) . '</a>' : esc_html( $b['name'] );
	}
	if ( $product->get_sku() ) {
		$rows[ pm_txt( 'pd_spec_sku' ) ] = esc_html( $product->get_sku() );
	}
	$gtin = method_exists( $product, 'get_global_unique_id' ) ? (string) $product->get_global_unique_id() : '';
	if ( '' !== $gtin ) {
		$rows[ pm_txt( 'pd_spec_gtin' ) ] = esc_html( $gtin );
	}
	$cats = wc_get_product_category_list( $product->get_id(), ', ' );
	if ( $cats ) {
		$rows[ pm_txt( 'pd_spec_cat' ) ] = wp_kses_post( $cats );
	}
	if ( $product->has_weight() ) {
		$rows[ pm_txt( 'pd_spec_weight' ) ] = esc_html( wc_format_weight( $product->get_weight() ) );
	}
	if ( $product->has_dimensions() ) {
		$rows[ pm_txt( 'pd_spec_dims' ) ] = esc_html( wc_format_dimensions( $product->get_dimensions( false ) ) );
	}
	foreach ( $product->get_attributes() as $attr ) {
		if ( ! $attr->get_visible() ) {
			continue;
		}
		$label          = wc_attribute_label( $attr->get_name() );
		$rows[ $label ] = esc_html( $product->get_attribute( $attr->get_name() ) );
	}
	echo '<table class="pm-specs"><tbody>';
	foreach ( $rows as $k => $v ) {
		echo '<tr><th scope="row">' . esc_html( $k ) . '</th><td>' . $v . '</td></tr>'; // phpcs:ignore WordPress.Security.EscapeOutput -- değerler yukarıda kaçışlı.
	}
	echo '</tbody></table>';
}

function pm_tab_compat(): void {
	global $product;
	echo '<ul class="pm-pd__compat-l pm-pd__compat-l--all">';
	foreach ( pm_compat_models( $product ) as $model ) {
		echo '<li><a href="' . esc_url( add_query_arg( array( 's' => $model, 'post_type' => 'product' ), home_url( '/' ) ) ) . '">' . esc_html( $model ) . '</a></li>';
	}
	echo '</ul>';
}

/**
 * Ürünün kargoya veriliş süresi (iş günü): PivoXML ürün başına süresi (_vt_delivery_days) mağaza genelinden uzunsa o
 * — aynı sayfada "3 iş günü" ve "1 iş günü" birlikte yazmasın (Merchant: yanıltıcı beyan). Yoksa mağaza bilgisi.
 */
function pm_product_lead_days( ?WC_Product $p ): int {
	$global = (int) Facts::get( 'hazirlik_gunu' );
	if ( ! $p ) {
		return $global;
	}
	$own = (int) ( $p->get_parent_id() ? wc_get_product( $p->get_parent_id() ) : $p )->get_meta( '_vt_delivery_days' );
	return max( $global, $own );
}

/** Teslimat/iade yer tutucu ekleri: ürün sayfasında hazırlık günü ürüne göre. */
function pm_delivery_extra(): array {
	global $product;
	if ( ! $product instanceof WC_Product ) {
		return array();
	}
	$days = pm_product_lead_days( $product );
	return $days > 0 ? array( 'hazirlik_gunu' => $days ) : array();
}

/** Teslimat/iade metni (eski düz metin ayarı) satır satır; mağaza bilgisi eksik satır atlanır. */
function pm_delivery_lines(): array {
	$v = (string) Settings::get( 'product.delivery_tab', '' );
	if ( Facts::is_html( $v ) ) {
		return array();
	}
	$out = array();
	foreach ( preg_split( '/\n/', $v ) as $line ) {
		$t = Facts::text( trim( $line ), pm_delivery_extra() );
		if ( $t ) {
			$out[] = $t;
		}
	}
	return $out;
}

/** Zengin metin (editörle yazılmış) teslimat/iade içeriği; düz metin ayarında boş. Bilgisi eksik paragraf/madde atılır. */
function pm_delivery_html(): string {
	$v = (string) Settings::get( 'product.delivery_tab', '' );
	if ( ! Facts::is_html( $v ) ) {
		return '';
	}
	$html = Facts::fill_html( $v, array_merge( Facts::all(), pm_delivery_extra() ), array( Facts::class, 'money' ) );
	return '' !== trim( wp_strip_all_tags( $html ) ) ? wp_kses_post( $html ) : '';
}

function pm_tab_delivery(): void {
	$html = pm_delivery_html();
	if ( '' !== $html ) {
		echo '<div class="pm-deliv-rich">' . $html . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput -- wp_kses_post.
		return;
	}
	echo '<ul class="pm-deliv">';
	foreach ( pm_delivery_lines() as $l ) {
		echo '<li>' . pm_icon( 'check' ) . '<span>' . esc_html( $l ) . '</span></li>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</ul>';
}

function pm_part_tabs(): void {
	$tabs = apply_filters( 'woocommerce_product_tabs', array() );
	if ( ! $tabs ) {
		return;
	}
	include PM_DIR . '/components/product-body/parts/tabs.php';
}

function pm_part_related(): bool {
	global $product;
	$n   = max( 2, min( 24, (int) Settings::get( 'product.related_count', 10 ) ) );
	$ids = pm_related_ids( $product, $n );
	if ( ! $ids ) {
		return false;
	}
	$main = $product;
	pm_loop_begin( 'related' );
	echo '<section class="pm-pd__sec pm-pd__related"><div class="pm-sec-head"><span class="pm-sec-head__t">' . esc_html( pm_txt( 'pd_related_title' ) ) . '</span></div><div class="pm-rail" data-pm-c="rail"><ul class="products pm-rail__track">';
	foreach ( $ids as $id ) {
		$p = wc_get_product( $id );
		if ( $p && $p->is_visible() ) {
			echo Render::structural( 'product-card', array( 'product' => $p ) ); // phpcs:ignore WordPress.Security.EscapeOutput
		}
	}
	echo '</ul><button type="button" class="pm-rail__nav pm-rail__prev" aria-label="' . esc_attr( pm_txt( 'cmp_prev' ) ) . '">' . pm_icon( 'chevron-left' ) . '</button><button type="button" class="pm-rail__nav pm-rail__next" aria-label="' . esc_attr( pm_txt( 'cmp_next' ) ) . '">' . pm_icon( 'chevron-right' ) . '</button></div></section>'; // phpcs:ignore WordPress.Security.EscapeOutput
	$GLOBALS['product'] = $main;
	return true;
}

/**
 * Benzer ürünler: önce ürünün EN ÖZEL kategorilerindeki ürünler (ör. Laminasyon Makinası), yetmezse WooCommerce'in genel
 * benzerleri (üst kategori + etiket). Yalnız WooCommerce'e bırakınca geniş üst kategorinin çok satanları (yaka askı ipi)
 * makinenin benzerleri olarak çıkıyordu. Her kademe kendi içinde ayardaki sıraya göre dizilir. @return int[]
 */
function pm_related_ids( WC_Product $product, int $n ): array {
	$pid     = $product->get_id();
	$order   = (string) Settings::get( 'product.related_order', 'best' );
	$exclude = array_merge( array( $pid ), array_map( 'intval', $product->get_upsell_ids() ), array_map( 'intval', pm_alternative_ids( $product ) ) );
	$cats    = array_map( 'intval', wc_get_product_term_ids( $pid, 'product_cat' ) );
	$anc     = array();
	foreach ( $cats as $c ) {
		$anc[ $c ] = array_map( 'intval', get_ancestors( $c, 'product_cat', 'taxonomy' ) );
	}
	$tiers    = Pivomart\Related::tiers( $cats, $anc );
	$specific = $tiers['specific'] ? pm_related_sort( pm_related_in_cats( $tiers['specific'], $exclude ), $order ) : array();
	$broad    = array();
	if ( count( $specific ) < $n ) {
		$broad = array_values( array_diff( wc_get_related_products( $pid, $n * 3, $product->get_upsell_ids() ), $exclude, $specific ) );
		$broad = pm_related_sort( $broad, $order );
	}
	return Pivomart\Related::merge( pm_images_first( $specific ), pm_images_first( $broad ), $n );
}

function pm_related_sort( array $ids, string $order ): array {
	if ( 'random' === $order ) {
		shuffle( $ids );
		return $ids;
	}
	return pm_sort_ids( $ids, $order );
}

/** Kategorilerdeki görünür ürünler (katalogda gizli ve — mağaza ayarı öyleyse — tükenenler hariç), en çok 200. @return int[] */
function pm_related_in_cats( array $cats, array $exclude ): array {
	$vis = array( 'exclude-from-catalog' );
	if ( 'yes' === get_option( 'woocommerce_hide_out_of_stock_items' ) ) {
		$vis[] = 'outofstock';
	}
	$q = new WP_Query(
		array(
			'post_type'              => 'product',
			'post_status'            => 'publish',
			'fields'                 => 'ids',
			'posts_per_page'         => 200,
			'no_found_rows'          => true,
			'update_post_term_cache' => false,
			'post__not_in'           => $exclude, // phpcs:ignore WordPressVIPMinimum.Performance.WPQueryParams
			'tax_query'              => array( // phpcs:ignore WordPress.DB.SlowDBQuery
				'relation' => 'AND',
				array( 'taxonomy' => 'product_cat', 'field' => 'term_id', 'terms' => $cats ),
				array( 'taxonomy' => 'product_visibility', 'field' => 'name', 'terms' => $vis, 'operator' => 'NOT IN' ),
			),
		)
	);
	return array_map( 'intval', $q->posts );
}

function pm_part_recent(): bool {
	global $product;
	echo '<section class="pm-pd__sec pm-pd__recent" data-pm-c="recent" data-pm-eager data-current="' . (int) $product->get_id() . '" data-url="' . esc_url( rest_url( 'pivomart/v1/products' ) ) . '" hidden><div class="pm-sec-head"><span class="pm-sec-head__t">' . esc_html( pm_txt( 'pd_recent_title' ) ) . '</span></div><div class="pm-rail" data-pm-c="rail"><ul class="products pm-rail__track"></ul></div></section>';
	return true;
}

function pm_part_sticky(): bool {
	global $product;
	if ( ! Settings::get( 'product.sticky_bar', true ) || ! $product->is_purchasable() || ! $product->is_in_stock() ) {
		return false;
	}
	?>
	<div class="pm-sbar" data-pm-sbar hidden>
		<div class="pm-container pm-sbar__in">
			<?php echo wp_get_attachment_image( (int) $product->get_image_id(), PM_IMG, false, array( 'class' => 'pm-sbar__img', 'loading' => 'lazy', 'alt' => '' ) ); ?>
			<div class="pm-sbar__t"><span><?php echo esc_html( $product->get_name() ); ?></span><span class="price"><?php echo wp_kses_post( $product->get_price_html() ); ?></span></div>
			<button type="button" class="pm-btn pm-btn--primary pm-sbar__btn" data-pm-sbar-buy><?php echo pm_icon( 'shopping-bag' ); // phpcs:ignore ?><?php echo esc_html( $product->is_type( 'variable' ) ? pm_txt( 'pd_sticky_options' ) : $product->single_add_to_cart_text() ); ?></button>
		</div>
	</div>
	<?php
	return true;
}

/* ───────────── Ürün düzenleme: Uyumlu modeller kutusu ───────────── */

add_action(
	'woocommerce_product_options_general_product_data',
	static function () {
		woocommerce_wp_textarea_input(
			array(
				'id'          => '_pm_compat_models',
				'label'       => 'Uyumlu modeller',
				'description' => 'Her satıra bir model (ör. HP LaserJet P1102). Ürün sayfasında "Uyumlu modeller" olarak görünür ve aramaya bağlanır.',
				'desc_tip'    => true,
				'rows'        => 4,
			)
		);
	}
);
add_action(
	'woocommerce_admin_process_product_object',
	static function ( WC_Product $p ) {
		if ( isset( $_POST['_pm_compat_models'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification -- Woo ürün kaydı kendi nonce'unu doğrular.
			$p->update_meta_data( '_pm_compat_models', sanitize_textarea_field( wp_unslash( $_POST['_pm_compat_models'] ) ) ); // phpcs:ignore WordPress.Security.NonceVerification
		}
	}
);

/* Ana ürün fiyatının yanında küçük "KDV dahil" (fiyatlar KDV dahil gösteriliyorsa; liste/ilgili ürünlerde yok). */
add_filter(
	'woocommerce_get_price_html',
	static function ( $html, $product ) {
		if ( '' === $html || ! is_product() || get_queried_object_id() !== $product->get_id() || ! doing_action( 'woocommerce_single_product_summary' ) || ! Settings::get( 'product.show_tax', true ) ) {
			return $html;
		}
		if ( ! wc_tax_enabled() || 'incl' !== get_option( 'woocommerce_tax_display_shop' ) ) {
			return $html;
		}
		// WooCommerce'in kendi fiyat son eki (Ayarlar → Vergi → "Fiyat görüntüleme son eki") varsa ikinci not ekleme.
		if ( false !== strpos( $html, 'woocommerce-price-suffix' ) ) {
			return $html;
		}
		return $html . ( '' !== pm_txt( 'price_tax_incl' ) ? ' <small class="pm-pd__tax">' . esc_html( pm_txt( 'price_tax_incl' ) ) . '</small>' : '' );
	},
	20,
	2
);

/**
 * Ürün kimliklerini sırala (Woo ürün arama tablosundan): best = çok satan, new = en yeni, price / price-desc,
 * random = WooCommerce'in karışık sırası. Stoktakiler her zaman önde.
 *
 * @param int[] $ids
 * @return int[]
 */
function pm_sort_ids( array $ids, string $order ): array {
	if ( ! $ids ) {
		return $ids;
	}
	global $wpdb;
	$in  = implode( ',', array_map( 'intval', $ids ) );
	$by  = array(
		'best'       => 'l.total_sales DESC',
		'new'        => 'p.post_date DESC',
		'price'      => 'l.min_price ASC',
		'price-desc' => 'l.max_price DESC',
	)[ $order ] ?? '';
	if ( '' === $by ) {
		return $ids;
	}
	$sorted = $wpdb->get_col( "SELECT l.product_id FROM {$wpdb->wc_product_meta_lookup} l JOIN {$wpdb->posts} p ON p.ID = l.product_id WHERE l.product_id IN ({$in}) ORDER BY ( l.stock_status = 'outofstock' ) ASC, {$by}" ); // phpcs:ignore WordPress.DB -- tamsayı listesi + sabit ifade.
	return array_map( 'intval', $sorted );
}

/** Yıldız gösterimi açık mı ve bu üründe çizilmeli mi? ($where: 'card' | 'product') */
function pm_rating_visible( WC_Product $p, string $where ): bool {
	$mode = (string) Settings::get( 'card' === $where ? 'card.rating' : 'product.rating', 'reviewed' );
	if ( 'off' === $mode || ! function_exists( 'wc_review_ratings_enabled' ) || ! wc_review_ratings_enabled() ) {
		return false;
	}
	return 'always' === $mode || $p->get_review_count() > 0;
}

/** Yıldızlar (WooCommerce .star-rating işaretlemesi; puan yoksa boş yıldız). */
function pm_stars_html( WC_Product $p ): string {
	$avg   = (float) $p->get_average_rating();
	$count = (int) $p->get_review_count();
	$label = $count ? sprintf( '5 üzerinden %s puan', wc_format_localized_decimal( number_format( $avg, 1 ) ) ) : pm_txt( 'pd_reviews_none' );
	return '<div class="star-rating" role="img" aria-label="' . esc_attr( $label ) . '">' . wc_get_star_rating_html( $avg, $count ) . '</div>';
}

function pm_part_rating(): void {
	global $product;
	if ( ! $product instanceof WC_Product || ! pm_rating_visible( $product, 'product' ) ) {
		return;
	}
	$n    = (int) $product->get_review_count();
	$text = $n ? pm_txt( 'pd_reviews_n', array( 'adet' => $n ) ) : pm_txt( 'pd_reviews_none' );
	$link = comments_open( $product->get_id() ) || $n ? '<a href="#pm-tab-reviews" class="woocommerce-review-link" data-pm-tab-open="reviews" rel="nofollow">' . esc_html( $text ) . '</a>' : '<span>' . esc_html( $text ) . '</span>';
	echo '<div class="woocommerce-product-rating pm-pd__rating">' . pm_stars_html( $product ) . $link . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı.
}

function pm_card_rating(): void {
	global $product;
	if ( ! $product instanceof WC_Product || ! pm_rating_visible( $product, 'card' ) ) {
		return;
	}
	echo '<div class="pm-card__rating">' . pm_stars_html( $product ) . '<small>(' . (int) $product->get_review_count() . ')</small></div>'; // phpcs:ignore WordPress.Security.EscapeOutput
}
