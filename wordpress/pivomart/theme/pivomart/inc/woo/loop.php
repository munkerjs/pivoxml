<?php
/**
 * Ürün kartı verisi + döngü yönlendirmesi.
 *
 * @package Pivomart
 */

use Pivomart\Badges;
use Pivomart\Facts;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

/**
 * Kartın ihtiyaç duyduğu veriler (tek yerde; kart şablonu yalnız bunu basar).
 */
function pm_card_data( WC_Product $p ): array {
	$cfg     = (array) Settings::get( 'card', array() );
	$img_id  = (int) $p->get_image_id();
	$gallery = $p->get_gallery_image_ids();
	$created = $p->get_date_created();
	// İndirim rozeti yalnız kanıtlanabilir referans fiyattan (indirim öncesi 30 günün en düşüğü) hesaplanır.
	$regular = (float) ( pm_reference_price( $p ) ?? 0 );
	$price   = (float) wc_get_price_to_display( $p );
	$drop    = pm_price_drop_ref( $p );
	$badges  = Badges::for(
		array(
			'on_sale'            => false, // İndirim oranı fiyatın başındaki etikette (yasal referansla); görselde tekrar gösterilmez.
			'regular'            => $regular,
			'price'              => $price,
			'created_ts'         => $created ? $created->getTimestamp() : 0,
			'now_ts'             => time(),
			'stock_status'       => $p->get_stock_status(),
			'stock_qty'          => $p->managing_stock() ? $p->get_stock_quantity() : null,
			'free_shipping_flag' => 'yes' === $p->get_meta( '_vst_free_shipping' ),
			'price_dropped_30d'  => (bool) apply_filters( 'pm_card_price_dropped', false, $p ),
			'price_drop_pct'     => $drop && $price > 0 ? (int) round( ( $drop - $price ) / $drop * 100 ) : 0,
			'best_seller'        => (bool) apply_filters( 'pm_card_best_seller', false, $p ),
		),
		array(
			'new_days'  => (int) ( $cfg['new_days'] ?? 30 ),
			'low_stock' => (int) ( $cfg['low_stock'] ?? 5 ),
			'free_min'  => Facts::get( 'ucretsiz_kargo_esigi' ),
			'labels'    => pm_badge_labels(),
		)
	);
	return array(
		'id'        => $p->get_id(),
		'url'       => $p->get_permalink(),
		'title'     => $p->get_name(),
		'image'     => $img_id,
		'image2'    => ! empty( $cfg['second_image'] ) && $gallery ? (int) $gallery[0] : 0,
		'brand'     => ! empty( $cfg['show_brand'] ) ? pm_display_brand( $p ) : null,
		'badges'    => array_values( array_filter( (array) apply_filters( 'pm_card_badges', $badges, $p ), static fn( $b ) => ! isset( $cfg[ 'badge_' . ( $b['type'] ?? '' ) ] ) || ! empty( $cfg[ 'badge_' . $b['type'] ] ) ) ),
		'in_stock'  => $p->is_in_stock(),
		'sku'       => ! empty( $cfg['show_sku'] ) ? (string) $p->get_sku() : '',
		'barcode'   => ! empty( $cfg['show_barcode'] ) ? pm_product_barcode( $p ) : '',
		'excerpt'   => ! empty( $cfg['show_excerpt'] ) ? pm_card_excerpt( $p ) : '',
		'cat'       => ! empty( $cfg['show_cat'] ) ? pm_card_cat( $p ) : null,
		'stock'     => ! empty( $cfg['show_stock'] ) ? pm_card_stock( $p, (int) ( $cfg['low_stock'] ?? 5 ) ) : null,
		'ship'      => ! empty( $cfg['show_ship'] ) && $p->is_in_stock() && ! $p->is_on_backorder( 1 ) && pm_product_lead_days( $p ) > 0 ? pm_txt( 'card_ship', array( 'gun' => pm_product_lead_days( $p ) ) ) : '',
	);
}

/** Kart ayarı (Pivomart → Ürün kartı ve liste); istek boyunca tek okuma. */
function pm_card_opt( string $k, $default = null ) {
	static $cfg = null;
	$cfg = $cfg ?? (array) Settings::get( 'card', array() );
	return $cfg[ $k ] ?? $default;
}

/** Barkod (GTIN/EAN): PivoXML → WooCommerce GTIN alanı → yaygın meta adları. */
function pm_product_barcode( WC_Product $p ): string {
	$pid = $p->get_parent_id() ?: $p->get_id();
	$v   = (string) get_post_meta( $p->get_id(), '_vst_gtin', true ) ?: (string) get_post_meta( $pid, '_vst_gtin', true );
	if ( '' === $v && method_exists( $p, 'get_global_unique_id' ) ) {
		$v = (string) $p->get_global_unique_id();
	}
	foreach ( array( '_barcode', '_ean', '_gtin', 'barcode' ) as $k ) {
		$v = '' !== $v ? $v : (string) get_post_meta( $pid, $k, true );
	}
	return preg_match( '/^[0-9A-Za-z-]{4,32}$/', trim( $v ) ) ? trim( $v ) : '';
}

/** Kart kısa açıklaması: düz metin, en fazla ~30 kelime (satır kırpma CSS'te). */
function pm_card_excerpt( WC_Product $p ): string {
	$t = $p->get_short_description() ?: $p->get_description();
	return wp_trim_words( trim( (string) preg_replace( '/\s+/u', ' ', wp_strip_all_tags( strip_shortcodes( (string) $t ) ) ) ), 30, '…' );
}

/** Kartta gösterilecek kategori: varsayılan "Kategorize edilmemiş" hariç en derin kategori. @return array{name:string,url:string}|null */
function pm_card_cat( WC_Product $p ): ?array {
	$pid   = $p->get_parent_id() ?: $p->get_id();
	$terms = get_the_terms( $pid, 'product_cat' );
	if ( ! $terms || is_wp_error( $terms ) ) {
		return null;
	}
	$skip  = (int) get_option( 'default_product_cat' );
	$best  = null;
	$depth = -1;
	foreach ( $terms as $t ) {
		if ( (int) $t->term_id === $skip ) {
			continue;
		}
		$d = count( get_ancestors( $t->term_id, 'product_cat', 'taxonomy' ) );
		if ( $d > $depth ) {
			$best  = $t;
			$depth = $d;
		}
	}
	if ( ! $best ) {
		return null;
	}
	$url = get_term_link( $best );
	return array( 'name' => $best->name, 'url' => is_wp_error( $url ) ? '' : (string) $url );
}

/** Kart stok satırı. @return array{state:string,text:string}|null */
function pm_card_stock( WC_Product $p, int $low ): ?array {
	if ( $p->is_type( 'variable' ) && $p->is_in_stock() ) {
		return array( 'state' => 'in', 'text' => pm_txt( 'card_stock_in' ) );
	}
	if ( ! $p->is_in_stock() ) {
		return array( 'state' => 'out', 'text' => pm_txt( 'card_stock_out' ) );
	}
	if ( $p->is_on_backorder( 1 ) ) {
		return array( 'state' => 'back', 'text' => pm_txt( 'card_stock_back' ) );
	}
	$q = $p->managing_stock() ? (int) $p->get_stock_quantity() : null;
	return null !== $q && $q > 0 && $q <= $low ? array( 'state' => 'low', 'text' => pm_txt( 'card_stock_low', array( 'adet' => $q ) ) ) : array( 'state' => 'in', 'text' => pm_txt( 'card_stock_in' ) );
}

/**
 * Kartın satın alma alanı (adet kutusu + sepete ekle). $icon: yalnız simge düğmesi (simgeli kart tasarımı);
 * $no_qty: adet kutusu basılmaz (kayan çubuk tek satır; düğme en az adetle ekler).
 * Düğme WooCommerce'in döngü düğmesidir (ölçüm eklentileri ve PivoXML en az adet kuralı aynen çalışır).
 */
function pm_card_buy_html( WC_Product $product, int $id, bool $icon = false, bool $no_qty = false ): string {
	ob_start();
	$pm_qty = $icon || $no_qty ? null : pm_card_qty_args( $product );
	if ( $pm_qty ) :
		?>
		<div class="quantity pm-qty pm-card__qty">
			<label class="pm-sr" for="pm-q-<?php echo (int) $id; ?>">Adet</label>
			<button type="button" class="pm-qbtn" data-dir="-1" aria-label="Azalt"><?php echo pm_icon( 'minus' ); // phpcs:ignore ?></button>
			<input type="number" id="pm-q-<?php echo (int) $id; ?>" class="qty" inputmode="numeric" min="<?php echo (int) $pm_qty['min']; ?>" step="<?php echo (int) $pm_qty['step']; ?>"<?php echo $pm_qty['max'] > 0 ? ' max="' . (int) $pm_qty['max'] . '"' : ''; ?> value="<?php echo (int) $pm_qty['min']; ?>" />
			<button type="button" class="pm-qbtn" data-dir="1" aria-label="Artır"><?php echo pm_icon( 'plus' ); // phpcs:ignore ?></button>
		</div>
		<?php
	endif;
	$ok  = $product->is_purchasable() && $product->is_in_stock();
	$cls = array( 'button', $icon ? 'pm-card__act pm-card__actcart' : 'pm-btn pm-btn--sm', 'pm-card__cart', 'product_type_' . $product->get_type(), $ok ? 'add_to_cart_button' : '', $product->supports( 'ajax_add_to_cart' ) && $ok ? 'ajax_add_to_cart' : '' );
	woocommerce_template_loop_add_to_cart( array( 'class' => implode( ' ', array_filter( $cls ) ) ) );
	$html = (string) ob_get_clean();
	if ( $icon ) {
		// Metin ekran okuyucuya; görünen yalnız sepet simgesi.
		$html = (string) preg_replace( '#(<a\b[^>]*>)(.*?)(</a>)#s', '$1' . pm_icon( 'shopping-cart' ) . '<span class="pm-sr">$2</span>$3', $html, 1 );
	}
	return $html;
}

/** Rozet etiketleri (Pivomart → Metinler → Rozetler); boş = o rozet gösterilmez. */
function pm_badge_labels(): array {
	static $l = null;
	if ( null === $l ) {
		$l = array();
		foreach ( array_keys( Badges::LABELS ) as $type ) {
			$l[ $type ] = pm_txt( 'badge_' . $type );
		}
		// {adet} Badges içinde doldurulur; pm_txt yer tutucuyu silmesin diye ham metin.
		$own            = Settings::get( 'texts.badge_low_stock' );
		$l['low_stock']    = is_string( $own ) ? $own : Badges::LABELS['low_stock'];
		$own            = Settings::get( 'texts.badge_price_drop' );
		$l['price_drop']   = is_string( $own ) ? $own : Badges::LABELS['price_drop'];
	}
	return $l;
}

/**
 * Görünen marka (Google Merchant uyumu, spec 7A): PivoXML üretici markası (_vst_brand) → Woo marka terimi.
 * Muadil üründe OEM markası (HP, Canon…) marka olarak gösterilmez.
 *
 * @return array{name:string,url:string,logo:int}|null
 */
function pm_display_brand( WC_Product $p ): ?array {
	$pid  = $p->get_parent_id() ?: $p->get_id();
	$name = trim( (string) get_post_meta( $pid, '_vst_brand', true ) );
	$url  = '';
	$logo = 0;
	$terms = get_the_terms( $pid, 'product_brand' );
	if ( $terms && ! is_wp_error( $terms ) ) {
		$t = $terms[0];
		if ( '' === $name || 0 === strcasecmp( $name, $t->name ) ) {
			$name = $t->name;
			$url  = (string) get_term_link( $t );
			$logo = (int) get_term_meta( $t->term_id, 'thumbnail_id', true );
		}
	}
	if ( '' === $name ) {
		return null;
	}
	if ( class_exists( 'VST_Merchant_Policy' ) ) {
		$name = VST_Merchant_Policy::clean_brand( $name );
		if ( '' === $name || ( VST_Merchant_Policy::is_oem( $name ) && VST_Merchant_Policy::is_compatible( $p->get_name() ) ) ) {
			return null;
		}
	}
	return array( 'name' => $name, 'url' => is_wp_error( $url ) ? '' : $url, 'logo' => $logo );
}

/** Sepete tek dokunuşla eklenecek adet: en az adet ve paket adımı (PivoXML "Çok Al Az Öde" vb.); yoksa 1. */
function pm_min_add_qty( WC_Product $product ): int {
	$q = apply_filters( 'woocommerce_quantity_input_args', array( 'min_value' => 1, 'step' => 1, 'input_value' => 1 ), $product );
	return max( 1, (int) ( $q['min_value'] ?? 1 ), (int) ( $q['step'] ?? 1 ) );
}

/** Paketli ürün gösterimi (Mağaza modu): off | unit (adet fiyatı + en az adet/toplam notu) | total (paket toplamı). */
function pm_pack_mode(): string {
	$m = (string) \Pivomart\Settings::get( 'shop.pack', 'off' );
	return in_array( $m, array( 'unit', 'total' ), true ) ? $m : 'off';
}

/**
 * Paketli ürün gösterimi açıksa (Mağaza modu → "Paketli ürünlerde paket fiyatını göster") en az satılan adet; değilse 1.
 * "total" modunda sitede, JSON-LD'de ve Google beslemesinde AYNI toplam kullanılır (Google: "tek adet satılamıyorsa
 * tek adet fiyatı gönderme"); "unit" modunda fiyat adet fiyatı kalır, en az adet ve sepete eklenecek toplam yazılır. "Çok Al Az Öde" kademeli ürün hariç. Stok en az adetten azsa stok kadar (Qty::cap_min) — PivoXML yönetim/REST bağlamında da aynı sonuç.
 */
function pm_pack_qty( WC_Product $p ): int {
	if ( 'off' === pm_pack_mode() || ! $p->is_type( 'simple' ) || '' === (string) $p->get_price() ) {
		return 1;
	}
	$bundle = json_decode( (string) $p->get_meta( '_vst_bundle' ), true );
	if ( is_array( $bundle ) && ! empty( $bundle['enabled'] ) ) {
		return 1; // PivoXML "Çok Al Az Öde" kademeleri kendi paket fiyatlarını gösterir; kademe fiyatıyla çelişmesin.
	}
	$n = pm_min_add_qty( $p );
	if ( $n > 1 && $p->managing_stock() ) {
		$n = \Pivomart\Qty::cap_min( $n, null === $p->get_stock_quantity() ? null : (int) $p->get_stock_quantity(), $p->backorders_allowed() );
	}
	return max( 1, $n );
}

/*
 * Listeden sepete ekleme: ürünün en az / kat adedi (PivoXML paket kuralı vb.) varsa düğme o adetle ekler;
 * aksi halde WooCommerce API "adet 12'nin katı olmalı" diye reddeder.
 */
add_filter(
	'woocommerce_loop_add_to_cart_args',
	static function ( $args, $product ) {
		if ( $product instanceof WC_Product ) {
			$n = pm_min_add_qty( $product );
			if ( $n > 1 ) {
				$args['quantity'] = $n;
			}
		}
		return $args;
	},
	20,
	2
);

// Paketli üründe düğme kaç adet ekleneceğini söyler (sepette sürpriz olmasın).
add_filter(
	'woocommerce_product_add_to_cart_text',
	static function ( $text, $product ) {
		if ( ! $product instanceof WC_Product || ! $product->is_type( 'simple' ) || ! $product->is_purchasable() || ! $product->is_in_stock() || \Pivomart\Settings::get( 'card.qty', true ) ) {
			return $text; // Kartta adet kutusu varsa adet zaten görünür.
		}
		$n = pm_min_add_qty( $product );
		return $n > 1 ? pm_txt( 'card_add_n', array( 'adet' => $n ) ) : $text;
	},
	20,
	2
);

/**
 * Kart adet seçicisinin kuralları (null = gösterme). En az ve artış adımı woocommerce_quantity_input_args'tan
 * (PivoXML paket kuralı burada min=step=N verir); WooCommerce Store API de aynı kuralla doğrular.
 *
 * @return array{min:int,step:int,max:int}|null
 */
function pm_card_qty_args( WC_Product $p ): ?array {
	if ( ! \Pivomart\Settings::get( 'card.qty', true ) || ! $p->is_type( 'simple' ) || ! $p->is_purchasable() || ! $p->is_in_stock() || $p->is_sold_individually() ) {
		return null;
	}
	$q    = apply_filters( 'woocommerce_quantity_input_args', array( 'min_value' => 1, 'step' => 1, 'max_value' => $p->get_max_purchase_quantity(), 'input_value' => 1 ), $p );
	$step = max( 1, (int) ( $q['step'] ?? 1 ) );
	$min  = max( 1, (int) ( $q['min_value'] ?? 1 ), $step > 1 ? $step : 1 );
	return array( 'min' => $min, 'step' => $step, 'max' => (int) ( $q['max_value'] ?? -1 ) );
}

// Kart fiyatının yanında "KDV dahil" (Ürün kartı ve liste → KDV dahil etiketi); yalnız kart içindeki fiyatta.
add_filter(
	'woocommerce_get_price_html',
	static function ( $html ) {
		if ( '' === $html || empty( $GLOBALS['pm_in_card'] ) || ! pm_card_opt( 'show_tax', false ) || '' === pm_txt( 'card_tax' ) ) {
			return $html;
		}
		return $html . ' <small class="pm-card__tax">' . esc_html( pm_txt( 'card_tax' ) ) . '</small>';
	},
	25
);
