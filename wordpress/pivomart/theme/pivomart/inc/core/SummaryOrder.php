<?php
/**
 * Ürün özeti (sağ sütun) bileşen sırası (saf) — ayar `product.summary_order` (sıralı anahtar listesi).
 *
 * Kural (geri uyumlu, eklenti kancalarını bozmaz):
 *  - Boş liste = bugünkü sıra; hiçbir kanca yerinden oynamaz.
 *  - Listede olan bileşenler, KENDİ varsayılan önceliklerinin kümesini (küçükten büyüğe) listedeki sırayla paylaşır.
 *    Böylece kullanılan öncelik "yuvaları" aynı kalır; PivoXML/WooCommerce/başka eklentilerin sabit öncelikli kartları
 *    (ör. 11 ücretsiz kargo rozeti, 25 teslimat satırı, 35 Yapay zekâya sor, 38 WhatsApp, 39 Yetkili satıcı) hep aynı
 *    yuva sırasında durur: "N. yuvadaki bileşenden sonra".
 *  - Listede olmayan (ör. sonraki sürümde eklenen) bileşen varsayılan önceliğinde kalır.
 *  - Bilinmeyen anahtar atılır, tekrar eden ilk geçtiği yerde kalır.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class SummaryOrder {

	/** Anahtar => [varsayılan öncelik (woocommerce_single_product_summary), panel etiketi]. Sıra = bugünkü sayfa sırası. */
	const PARTS = array(
		'title'        => array( 5, 'Ürün adı' ),
		'rating'       => array( 6, 'Müşteri puanı (yıldızlar)' ),
		'brand'        => array( 7, 'Marka / ürün kodu / barkod satırı' ),
		'price'        => array( 10, 'Fiyat' ),
		'member'       => array( 12, '"Üye ol" kutusu (üyelik kampanyası varken)' ),
		'price_ext'    => array( 12, 'Fiyat notları (30 gün en düşük, indirim bitişi, fiyatı düştü, ücretsiz kargo)' ),
		'campaign'     => array( 13, 'Kampanya notu (Kampanyalar\'dan)' ),
		'payment'      => array( 14, 'Ödeme seçenekleri + kampanya/kupon kutusu' ),
		'social'       => array( 16, '"Son 30 günde N adet satıldı"' ),
		'excerpt'      => array( 20, 'Kısa açıklama' ),
		'compat'       => array( 22, 'Uyumlu modeller' ),
		'cutoff'       => array( 26, 'Kargo kesim saati sayacı' ),
		'stock'        => array( 28, 'Stok durumu' ),
		'add_to_cart'  => array( 30, 'Sepete ekle formu (adet, Sepete Ekle, Hemen Al)' ),
		'delivery_box' => array( 31, 'Teslimat kutusu' ),
		'oos'          => array( 31, 'Tükendi: "Stoğa girince haber ver"' ),
		'actions'      => array( 32, 'Favori / karşılaştır / paylaş' ),
		'relations'    => array( 33, 'Uyumlu ürünler kutusu' ),
		'bulk'         => array( 34, 'Kurumsal / toplu alım' ),
		'meta'         => array( 40, 'Alt bilgi satırları (stok kodu, kategori, etiket)' ),
		'trust'        => array( 45, 'Güven kutuları' ),
	);

	/** Panel seçenekleri (varsayılan sırayla): [{value, label}]. */
	public static function options(): array {
		$out = array();
		foreach ( self::PARTS as $k => $p ) {
			$out[] = array( 'value' => $k, 'label' => $p[1] );
		}
		return $out;
	}

	/** Bilinen anahtarlardan tekrarsız liste. */
	public static function clean( $v ): array {
		$out = array();
		foreach ( is_array( $v ) ? $v : array() as $k ) {
			if ( is_string( $k ) && isset( self::PARTS[ $k ] ) && ! in_array( $k, $out, true ) ) {
				$out[] = $k;
			}
		}
		return $out;
	}

	/** Tüm bileşenlerin önceliği (listedekiler yuvalarını yeni sırayla paylaşır). @return array<string,int> */
	public static function priorities( array $order ): array {
		$order = self::clean( $order );
		$out   = array_map( static fn( $p ) => $p[0], self::PARTS );
		$slots = array_map( static fn( $k ) => self::PARTS[ $k ][0], $order );
		sort( $slots );
		foreach ( $order as $i => $k ) {
			$out[ $k ] = $slots[ $i ];
		}
		return $out;
	}

	/**
	 * Sayfada oluşacak sıra (panel önizlemesi + test). Aynı öncelikte: yerinde kalanlar önce (önce kaydedildiler),
	 * listedekiler liste sırasıyla sonra (yeniden eklenirler).
	 *
	 * @return string[]
	 */
	public static function effective( array $order ): array {
		$order = self::clean( $order );
		$prio  = self::priorities( $order );
		$keys  = array_keys( self::PARTS );
		$rank  = array();
		foreach ( $keys as $i => $k ) {
			$li         = array_search( $k, $order, true );
			$rank[ $k ] = array( $prio[ $k ], false === $li ? 0 : 1, false === $li ? $i : $li );
		}
		usort( $keys, static fn( $a, $b ) => $rank[ $a ] <=> $rank[ $b ] );
		return $keys;
	}
}
