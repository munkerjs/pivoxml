<?php
/**
 * İçerik yardımcıları (SAF; birim testli): içindekiler, karşılaştırma matrisi, meta açıklama kırpma, JSON-LD dizileri.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** URL parçası: Türkçe harfler sadeleşir, küçük harf, harf/rakam dışı → "-". */
function pa_slug( string $text ): string {
	$map = array(
		'ç' => 'c', 'Ç' => 'c', 'ğ' => 'g', 'Ğ' => 'g', 'ı' => 'i', 'I' => 'i', 'İ' => 'i', 'ö' => 'o', 'Ö' => 'o',
		'ş' => 's', 'Ş' => 's', 'ü' => 'u', 'Ü' => 'u', 'â' => 'a', 'î' => 'i', 'û' => 'u', 'ä' => 'a', 'ß' => 'ss',
		'é' => 'e', 'è' => 'e', 'ê' => 'e', 'á' => 'a', 'à' => 'a', 'ó' => 'o', 'ñ' => 'n',
	);
	$s = strtolower( strtr( $text, $map ) );
	$s = preg_replace( '/[^a-z0-9]+/', '-', $s ) ?? '';
	return substr( trim( $s, '-' ), 0, 60 );
}

/** HTML → düz metin (varlıklar çözülür, boşluk tekleşir). */
function pa_text_of( string $html ): string {
	$s = html_entity_decode( strip_tags( $html ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
	return trim( preg_replace( '/\s+/u', ' ', $s ) ?? '' );
}

/**
 * "Artılar / Eksiler" başlığının altındaki iki etiketli listeyi yan yana kutulara çevirir. Etiketler başlığın iki yarısından okunur
 * (içerik diline bağlı değil); kalıp tutmazsa metin aynen kalır.
 */
function pa_prose_procon( string $html ): string {
	$out = preg_replace_callback(
		'#(<h2[^>]*>\s*([^<]+?)\s*/\s*([^<]+?)\s*</h2>)\s*<p>\s*<strong>\s*\2\s*</strong>\s*</p>\s*(<ul>.*?</ul>)\s*<p>\s*<strong>\s*\3\s*</strong>\s*</p>\s*(<ul>.*?</ul>)#is',
		static fn( array $m ): string => $m[1]
			. '<div class="pa-procon"><div class="pa-procon__c pa-procon__c--pro"><p class="pa-procon__t">' . $m[2] . '</p>' . $m[4] . '</div>'
			. '<div class="pa-procon__c pa-procon__c--con"><p class="pa-procon__t">' . $m[3] . '</p>' . $m[5] . '</div></div>',
		$html
	);
	return null === $out ? $html : $out;
}

/**
 * İnceleme metnindeki H2'lere kimlik verir ve içindekiler listesi çıkarır.
 * En az $min başlık yoksa toc boş döner (kısa metinde içindekiler gereksiz). Var olan id korunur.
 *
 * @return array{html:string, toc:array<int,array{id:string,text:string}>}
 */
function pa_toc_build( string $html, int $min = 3 ): array {
	$toc  = array();
	$used = array();
	$out  = (string) preg_replace_callback(
		'#<h2(\s[^>]*)?>(.*?)</h2>#is',
		static function ( $m ) use ( &$toc, &$used ) {
			$attrs = $m[1] ?? '';
			$text  = pa_text_of( $m[2] );
			if ( '' === $text ) {
				return $m[0];
			}
			if ( preg_match( '/\bid=["\']([^"\']+)["\']/', $attrs, $idm ) ) {
				$id = $idm[1];
			} else {
				$base = pa_slug( $text );
				$base = '' === $base ? 'bolum' : $base;
				$id   = $base;
				for ( $i = 2; isset( $used[ $id ] ); $i++ ) {
					$id = $base . '-' . $i;
				}
				$attrs .= ' id="' . htmlspecialchars( $id, ENT_QUOTES, 'UTF-8' ) . '"';
			}
			$used[ $id ] = true;
			$toc[]       = array( 'id' => $id, 'text' => $text );
			return '<h2' . $attrs . '>' . $m[2] . '</h2>';
		},
		$html
	);
	return array( 'html' => $out, 'toc' => count( $toc ) >= $min ? $toc : array() );
}

/** Özellik adı karşılaştırma anahtarı ("Ağırlık:" ≈ "ağırlık"). */
function pa_spec_key( string $name ): string {
	$s = function_exists( 'mb_strtolower' ) ? mb_strtolower( strtr( $name, array( 'I' => 'ı', 'İ' => 'i' ) ), 'UTF-8' ) : strtolower( $name );
	return preg_replace( '/[^\p{L}\p{N}]+/u', '', $s ) ?? '';
}

/**
 * Karşılaştırma matrisi: ilk öğe sayfadaki üründür. Satırlar = sayfadaki ürünün özelliklerinden en az bir başka üründe de
 * bulunanlar (ortak özellik), en çok paylaşılandan aza; eşitlikte ürünün kendi sırası. En az 2 ürün + 1 ortak satır yoksa boş.
 *
 * @param array<int,array{id:int,specs:array<int,array{name:string,value:string}>}> $items
 * @return array<int,array{name:string,values:array<int,string>}>
 */
function pa_compare_rows( array $items, int $max_rows = 8 ): array {
	if ( count( $items ) < 2 ) {
		return array();
	}
	$maps = array();
	foreach ( $items as $it ) {
		$m = array();
		foreach ( (array) ( $it['specs'] ?? array() ) as $s ) {
			$k = pa_spec_key( (string) ( $s['name'] ?? '' ) );
			if ( '' !== $k && ! isset( $m[ $k ] ) ) {
				$m[ $k ] = (string) ( $s['value'] ?? '' );
			}
		}
		$maps[ (int) $it['id'] ] = $m;
	}
	$first = $items[0];
	$rows  = array();
	$order = 0;
	foreach ( (array) ( $first['specs'] ?? array() ) as $s ) {
		$k = pa_spec_key( (string) ( $s['name'] ?? '' ) );
		if ( '' === $k || isset( $rows[ $k ] ) ) {
			continue;
		}
		$shared = 0;
		$values = array();
		foreach ( $maps as $id => $m ) {
			$values[ $id ] = $m[ $k ] ?? '';
			if ( $id !== (int) $first['id'] && '' !== ( $m[ $k ] ?? '' ) ) {
				++$shared;
			}
		}
		if ( $shared > 0 ) {
			$rows[ $k ] = array( 'name' => (string) $s['name'], 'values' => $values, 'shared' => $shared, 'order' => $order++ );
		}
	}
	uasort( $rows, static fn( $a, $b ) => $b['shared'] <=> $a['shared'] ?: $a['order'] <=> $b['order'] );
	return array_values(
		array_map(
			static fn( $r ) => array( 'name' => $r['name'], 'values' => $r['values'] ),
			array_slice( $rows, 0, $max_rows )
		)
	);
}

/** Meta açıklama: düz metin, en çok $max karakter, kelime sınırında "…". */
function pa_clip( string $html, int $max = 158 ): string {
	$s = pa_text_of( $html );
	if ( ( function_exists( 'mb_strlen' ) ? mb_strlen( $s ) : strlen( $s ) ) <= $max ) {
		return $s;
	}
	$cut = function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $max - 1 ) : substr( $s, 0, $max - 1 );
	$sp  = strrpos( $cut, ' ' );
	if ( false !== $sp && $sp > $max * 0.6 ) {
		$cut = substr( $cut, 0, $sp );
	}
	return rtrim( $cut, " ,.;:-" ) . '…';
}

/**
 * Ürün inceleme sayfasının yapısal verisi: Article (inceleme yazısı) + about → Product (ad/marka/görsel).
 * Güvenli mod: offers / aggregateRating / review YOK (sayfada fiyat ve puan gösterilmez).
 *
 * @param array $d url, headline, description, images[], published, modified, site, logo, product{name,brand,sku}, specs[]
 */
function pa_jsonld_review( array $d ): array {
	$product = array_filter(
		array(
			'@type' => 'Product',
			'name'  => (string) ( $d['product']['name'] ?? '' ),
			'image' => array_values( array_filter( (array) ( $d['images'] ?? array() ) ) ) ?: null,
			'sku'   => (string) ( $d['product']['sku'] ?? '' ),
			'brand' => '' !== (string) ( $d['product']['brand'] ?? '' ) ? array( '@type' => 'Brand', 'name' => (string) $d['product']['brand'] ) : null,
			// Teknik özellikler (GEO): görünür tablodakiyle aynı ad/değer çiftleri. Fiyat/puan YİNE YOK.
			'additionalProperty' => pa_jsonld_properties( (array) ( $d['specs'] ?? array() ) ) ?: null,
		),
		static fn( $v ) => null !== $v && '' !== $v
	);
	$publisher = array_filter(
		array(
			'@type' => 'Organization',
			'name'  => (string) ( $d['site'] ?? '' ),
			'logo'  => ! empty( $d['logo'] ) ? array( '@type' => 'ImageObject', 'url' => (string) $d['logo'] ) : null,
		)
	);
	return array_filter(
		array(
			'@context'         => 'https://schema.org',
			'@type'            => 'Article',
			'mainEntityOfPage' => (string) ( $d['url'] ?? '' ),
			'headline'         => function_exists( 'mb_substr' ) ? mb_substr( (string) ( $d['headline'] ?? '' ), 0, 110 ) : (string) ( $d['headline'] ?? '' ),
			'description'      => (string) ( $d['description'] ?? '' ),
			'image'            => array_values( array_filter( (array) ( $d['images'] ?? array() ) ) ) ?: null,
			'datePublished'    => (string) ( $d['published'] ?? '' ),
			'dateModified'     => (string) ( $d['modified'] ?? '' ),
			'author'           => $publisher,
			'publisher'        => $publisher,
			'about'            => $product,
		),
		static fn( $v ) => null !== $v && '' !== $v && array() !== $v
	);
}

/** Teknik özellikler {name, value}[] → PropertyValue[] (boş ad/değer atlanır, en çok 40). */
function pa_jsonld_properties( array $specs ): array {
	$out = array();
	foreach ( $specs as $s ) {
		$n = is_array( $s ) ? trim( (string) ( $s['name'] ?? '' ) ) : '';
		$v = is_array( $s ) ? trim( (string) ( $s['value'] ?? '' ) ) : '';
		if ( '' !== $n && '' !== $v ) {
			$out[] = array( '@type' => 'PropertyValue', 'name' => $n, 'value' => $v );
		}
		if ( count( $out ) >= 40 ) {
			break;
		}
	}
	return $out;
}

/**
 * Liste sayfası (kategori / ürünler) → CollectionPage + mainEntity ItemList (yalnız sayfadaki öğeler; fiyat yok).
 *
 * @param array $d name, url, description, items[] = [name, url]
 */
function pa_jsonld_collection( array $d ): array {
	$items = array();
	foreach ( array_values( (array) ( $d['items'] ?? array() ) ) as $i => $it ) {
		if ( ! is_array( $it ) || '' === (string) ( $it[0] ?? '' ) || '' === (string) ( $it[1] ?? '' ) ) {
			continue;
		}
		$items[] = array( '@type' => 'ListItem', 'position' => count( $items ) + 1, 'name' => (string) $it[0], 'url' => (string) $it[1] );
	}
	return array_filter(
		array(
			'@context'    => 'https://schema.org',
			'@type'       => 'CollectionPage',
			'name'        => (string) ( $d['name'] ?? '' ),
			'url'         => (string) ( $d['url'] ?? '' ),
			'description' => (string) ( $d['description'] ?? '' ),
			'mainEntity'  => $items ? array( '@type' => 'ItemList', 'numberOfItems' => count( $items ), 'itemListElement' => $items ) : null,
		),
		static fn( $v ) => null !== $v && '' !== $v
	);
}

/** SSS → FAQPage (yalnız sayfada görünen sorular). */
function pa_jsonld_faq( array $faq ): array {
	if ( ! $faq ) {
		return array();
	}
	return array(
		'@context'   => 'https://schema.org',
		'@type'      => 'FAQPage',
		'mainEntity' => array_map(
			static fn( $f ) => array( '@type' => 'Question', 'name' => $f['q'], 'acceptedAnswer' => array( '@type' => 'Answer', 'text' => $f['a'] ) ),
			array_values( $faq )
		),
	);
}

/** Sayfa yolu → BreadcrumbList. $items: [ [name, url] ]; son öğenin adresi olmayabilir. */
function pa_jsonld_breadcrumbs( array $items ): array {
	if ( count( $items ) < 2 ) {
		return array();
	}
	$list = array();
	foreach ( array_values( $items ) as $i => $it ) {
		$list[] = array_filter(
			array(
				'@type'    => 'ListItem',
				'position' => $i + 1,
				'name'     => (string) $it[0],
				'item'     => (string) ( $it[1] ?? '' ),
			),
			static fn( $v ) => '' !== $v
		);
	}
	return array( '@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => $list );
}

/**
 * Yazı içeriğindeki ürün kısa kodlarından ürün kimlikleri (sırayla, tekil): [pa_product id="12"], [pa_compare ids="3,4"].
 * "Bu yazıdaki ürünler" kutusu bunlardan çizilir.
 */
function pa_shortcode_product_ids( string $content ): array {
	$ids = array();
	if ( preg_match_all( '~\[pa_(product|compare)\b([^\]]*)\]~i', $content, $m, PREG_SET_ORDER ) ) {
		foreach ( $m as $sc ) {
			if ( preg_match( '~\bids?\s*=\s*["\']?([0-9,\s]+)~i', $sc[2], $a ) ) {
				foreach ( preg_split( '~[,\s]+~', $a[1] ) as $id ) {
					if ( (int) $id > 0 ) {
						$ids[] = (int) $id;
					}
				}
			}
		}
	}
	return array_values( array_unique( $ids ) );
}
