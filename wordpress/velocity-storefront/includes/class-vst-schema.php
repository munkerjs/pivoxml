<?php
/**
 * Sunucu tarafı JSON-LD (schema.org) çıktısı.
 *
 * - Ürün detayında `Product` şeması,
 * - Kategori/arşiv sayfalarında `ItemList` şeması basar.
 *
 * TUTARLILIK: Fiyat/stok/marka/gtin/görsel değerleri `VST_Merchant::product_payload()`
 * ile üretilir — yani Google Merchant feed'iyle BİREBİR aynıdır. Merchant Center'ın
 * 1 numaralı askıya alma sebebi feed ↔ açılış sayfası uyuşmazlığıdır; tek kaynak
 * kullanarak bu risk yapısal olarak kaldırılır.
 *
 * ÇİFT ŞEMA KARARI (woocommerce_structured_data_product):
 *   WooCommerce'in kendi Product şeması BOŞALTILIR, bizimki wp_head'de basılır.
 *   Gerekçe:
 *     1) WC şemasını "yerine koymak" için filtreden kendi dizimizi döndürseydik,
 *        çıktımız WC'nin @graph'ı içine, WC'nin sürümden sürüme değişen sarmalayıcısıyla
 *        ve wp_footer zamanlamasıyla girerdi; başka eklentiler de aynı filtreyi
 *        değiştirdiği için sonuç öngörülemez olurdu.
 *     2) Boş dizi döndürmek WC'nin `set_data()` kontrolünden (`@type` yok → veri
 *        eklenmez) tüm WC sürümlerinde aynı şekilde geçer — sürüme dayanıklı tek yol.
 *     3) Böylece sayfada Product şemasının TEK ve yetkili kaynağı bu sınıf olur;
 *        feed ile eşitliği garanti edilebilir. WC'nin diğer şemaları (BreadcrumbList,
 *        WebSite, Organization, Order) dokunulmadan çalışmaya devam eder.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Schema
 */
class VST_Schema {

	/** Bu sayıyı aşan varyasyonda tek tek Offer yerine AggregateOffer kullanılır. */
	const MAX_OFFERS = 25;

	/** WooCommerce stok durumu → schema.org URL'i. */
	private static $availability_map = array(
		'in_stock'     => 'https://schema.org/InStock',
		'out_of_stock' => 'https://schema.org/OutOfStock',
		'preorder'     => 'https://schema.org/PreOrder',
		'backorder'    => 'https://schema.org/BackOrder',
	);

	/** Ürün durumu → schema.org URL'i. */
	private static $condition_map = array(
		'new'         => 'https://schema.org/NewCondition',
		'refurbished' => 'https://schema.org/RefurbishedCondition',
		'used'        => 'https://schema.org/UsedCondition',
	);

	public function hooks() {
		// WooCommerce'in Product şemasını devre dışı bırak (yukarıdaki gerekçe).
		add_filter( 'woocommerce_structured_data_product', array( $this, 'disable_wc_product_schema' ), 99 );
		add_action( 'wp_head', array( $this, 'render' ), 20 );
	}

	/**
	 * WC'nin Product şemasını boşaltır. `@type` içermeyen dizi WC'nin `set_data()`
	 * kontrolünden geçemez → hiçbir şey yazdırılmaz, çift şema oluşmaz.
	 *
	 * @return array Daima boş dizi.
	 */
	public function disable_wc_product_schema() {
		return array();
	}

	/** wp_head çıktısı. */
	public function render() {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return;
		}
		// VST_Merchant ortak veri kaynağımız; kayıt sırası ne olursa olsun hazır olsun.
		if ( ! class_exists( 'VST_Merchant' ) ) {
			$file = VST_DIR . 'includes/class-vst-merchant.php';
			if ( file_exists( $file ) ) {
				require_once $file;
			} else {
				return;
			}
		}

		if ( function_exists( 'is_product' ) && is_product() ) {
			$this->print_json( $this->product_schema( wc_get_product( get_the_ID() ) ) );
			return;
		}

		if ( function_exists( 'is_shop' ) && ( is_shop() || is_product_category() || is_product_tag() || is_product_taxonomy() ) ) {
			$this->print_json( $this->item_list_schema() );
		}
	}

	/* ---------------------------------------------------------------------
	 * Product
	 * ------------------------------------------------------------------- */

	/**
	 * Ürün şeması. Varyasyonlu üründe her varyasyon için ayrı Offer üretilir; böylece
	 * feed'deki her `<item>`in (g:id = SKU) sayfada birebir karşılığı bulunur.
	 *
	 * @param WC_Product|false $product Ürün.
	 * @return array|null
	 */
	private function product_schema( $product ) {
		if ( ! $product instanceof WC_Product ) {
			return null;
		}

		// Varyasyonlu üründe temel bilgiler parent'tan, teklifler varyasyonlardan gelir.
		$base = VST_Merchant::product_payload( $product->is_type( 'variable' ) ? $this->first_variation( $product ) : $product );
		if ( ! $base ) {
			return null;
		}

		$schema = array(
			'@context'    => 'https://schema.org',
			'@type'       => 'Product',
			'name'        => $product->get_name(),
			'description' => $base['description'],
			'url'         => $product->get_permalink(),
		);

		$images = array_merge( array( $base['image'] ), $base['gallery'] );
		$images = array_values( array_filter( array_unique( $images ) ) );
		if ( $images ) {
			$schema['image'] = $images;
		}

		if ( '' !== $base['sku'] ) {
			$schema['sku'] = $base['sku'];
		}
		if ( '' !== $base['mpn'] ) {
			$schema['mpn'] = $base['mpn'];
		}
		if ( '' !== $base['gtin'] ) {
			// Genel `gtin` + uzunluğa özel alan: Google her ikisini de tanır.
			$schema['gtin'] = $base['gtin'];
			$specific       = array( 8 => 'gtin8', 12 => 'gtin12', 13 => 'gtin13', 14 => 'gtin14' );
			$len            = strlen( $base['gtin'] );
			if ( isset( $specific[ $len ] ) ) {
				$schema[ $specific[ $len ] ] = $base['gtin'];
			}
		}
		if ( '' !== $base['brand'] ) {
			$schema['brand'] = array(
				'@type' => 'Brand',
				'name'  => $base['brand'],
			);
		}
		if ( $base['product_type'] ) {
			$schema['category'] = $base['product_type'][0];
		}

		$schema['offers'] = $this->offers( $product, $base );

		$rating = $this->rating( $product );
		if ( $rating ) {
			$schema['aggregateRating'] = $rating;
		}

		return $schema;
	}

	/** Varyasyonlu ürünün ilk (satın alınabilir) varyasyonu — temel veri için. */
	private function first_variation( WC_Product $product ) {
		foreach ( $product->get_children() as $child_id ) {
			$variation = wc_get_product( $child_id );
			if ( $variation && $variation->is_purchasable() ) {
				return $variation;
			}
		}
		return $product;
	}

	/**
	 * offers alanı. Tek Offer, Offer dizisi (varyasyon başına) veya AggregateOffer.
	 * Fiyat, kullanıcının GERÇEKTE ödediği tutardır: indirim varsa sale_price.
	 * Feed'de de etkin fiyat g:sale_price ?: g:price olduğundan iki taraf eşittir.
	 */
	private function offers( WC_Product $product, array $base ) {
		if ( ! $product->is_type( 'variable' ) ) {
			return $this->offer( $base );
		}

		$children   = $product->get_children();
		$payloads   = array(); // ≤25 durumunda tek tek Offer için (kesilebilir)
		$all_prices = array(); // AggregateOffer min/max için TÜM varyasyon fiyatları (KESİLMEZ)
		foreach ( $children as $child_id ) {
			$variation = wc_get_product( $child_id );
			if ( ! $variation ) {
				continue;
			}
			$data = VST_Merchant::product_payload( $variation );
			if ( ! $data || '' === $data['price'] ) {
				continue;
			}
			$all_prices[] = (float) ( '' !== $data['sale_price'] ? $data['sale_price'] : $data['price'] );
			if ( count( $payloads ) < self::MAX_OFFERS ) {
				$payloads[] = $data;
			}
		}

		if ( ! $payloads ) {
			return $this->offer( $base );
		}

		// Çok varyasyonlu üründe tek tek Offer listelemek şişkin olur → AggregateOffer.
		// min/max TÜM varyasyonlardan hesaplanır (yalnız ilk 25'ten DEĞİL); aksi halde en ucuz/pahalı
		// varyasyon 25'ten sonraysa fiyat aralığı yanlış olur ve feed ↔ sayfa uyuşmazlığı doğardı.
		if ( count( $children ) > self::MAX_OFFERS ) {
			return array(
				'@type'         => 'AggregateOffer',
				'priceCurrency' => $base['currency'],
				'lowPrice'      => number_format( min( $all_prices ), 2, '.', '' ),
				'highPrice'     => number_format( max( $all_prices ), 2, '.', '' ),
				'offerCount'    => count( $all_prices ),
				'url'           => $product->get_permalink(),
				'availability'  => $this->availability( $base['availability'] ),
			);
		}

		$offers = array();
		foreach ( $payloads as $data ) {
			$offers[] = $this->offer( $data );
		}
		return 1 === count( $offers ) ? $offers[0] : $offers;
	}

	/** Tek Offer düğümü — tüm değerler ortak payload'dan. */
	private function offer( array $d ) {
		$offer = array(
			'@type'           => 'Offer',
			'price'           => '' !== $d['sale_price'] ? $d['sale_price'] : $d['price'],
			'priceCurrency'   => $d['currency'],
			'availability'    => $this->availability( $d['availability'] ),
			'itemCondition'   => isset( self::$condition_map[ $d['condition'] ] ) ? self::$condition_map[ $d['condition'] ] : self::$condition_map['new'],
			'url'             => $d['link'],
			'priceValidUntil' => $d['price_valid_until'],
		);
		if ( '' !== $d['sku'] ) {
			$offer['sku'] = $d['sku'];
		}
		return $offer;
	}

	/** in_stock → https://schema.org/InStock */
	private function availability( $key ) {
		return isset( self::$availability_map[ $key ] ) ? self::$availability_map[ $key ] : self::$availability_map['out_of_stock'];
	}

	/** Değerlendirme özeti (yorum yoksa alan hiç basılmaz — Google boş rating'i hata sayar). */
	private function rating( WC_Product $product ) {
		$count = (int) $product->get_rating_count();
		$avg   = (float) $product->get_average_rating();
		if ( $count < 1 || $avg <= 0 ) {
			return null;
		}
		return array(
			'@type'       => 'AggregateRating',
			'ratingValue' => (string) $avg,
			'reviewCount' => $count,
		);
	}

	/* ---------------------------------------------------------------------
	 * ItemList (kategori / arşiv)
	 * ------------------------------------------------------------------- */

	/** Arşivdeki ürünleri görünüm sırasıyla ItemList olarak verir. */
	private function item_list_schema() {
		global $wp_query;
		if ( empty( $wp_query->posts ) ) {
			return null;
		}

		$elements = array();
		$position = 1;
		foreach ( $wp_query->posts as $post ) {
			if ( ! isset( $post->post_type ) || 'product' !== $post->post_type ) {
				continue;
			}
			$elements[] = array(
				'@type'    => 'ListItem',
				'position' => $position,
				'url'      => get_permalink( $post->ID ),
				'name'     => get_the_title( $post->ID ),
			);
			++$position;
		}

		if ( ! $elements ) {
			return null;
		}

		return array(
			'@context'        => 'https://schema.org',
			'@type'           => 'ItemList',
			'name'            => wp_strip_all_tags( (string) ( function_exists( 'woocommerce_page_title' ) ? woocommerce_page_title( false ) : get_the_archive_title() ) ),
			'numberOfItems'   => count( $elements ),
			'itemListOrder'   => 'https://schema.org/ItemListOrderAscending',
			'itemListElement' => $elements,
		);
	}

	/* ---------------------------------------------------------------------
	 * Çıktı
	 * ------------------------------------------------------------------- */

	/** JSON-LD script etiketini basar. */
	private function print_json( $data ) {
		if ( ! is_array( $data ) || ! $data ) {
			return;
		}
		// JSON_HEX_TAG: içerikteki `<` `>` kaçışlanır → metinde "</script>" geçse bile
		// etiket erken kapanmaz (XSS + bozuk şema koruması).
		$json = wp_json_encode( $data, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
		if ( ! $json ) {
			return;
		}
		echo "\n<script type=\"application/ld+json\" id=\"vst-schema\">" . $json . "</script>\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- wp_json_encode + JSON_HEX_TAG ile güvenli
	}
}
