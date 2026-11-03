<?php
/**
 * Kampanya kuralları — saf hesap (WordPress'ten bağımsız, birim testli).
 *
 * Satır: { "qty": int, "unit": float (KDV dahil birim fiyat), "eligible": bool, "id": int }
 * Kural türleri:
 *   n_for_m          : uygun ürünlerden her N adette en ucuz (N−M) adet bedava (ör. 3 al 2 öde)
 *   amount_off_over  : uygun ürün tutarı ≥ min → sabit indirim (amount)
 *   percent_off_cart : uygun ürün tutarı ≥ min → % indirim (ör. hafta sonu sepette %5)
 *   product_discount : uygun ürünlere sepette % indirim (ör. X ürünü Z gün %Y)
 *   buy_x_get_y      : uygun ürünlerden ≥ qty_x adet → hediye ürün (indirim değil; hediye_due)
 *   gift_over        : uygun ürün tutarı ≥ min → hediye ürün
 *   first_order      : üyenin İLK siparişi, uygun tutar ≥ min → % (percent) ya da sabit (amount) indirim; üyelik/ilk
 *                      sipariş denetimi sepet motorunda (inc/woo/campaigns.php), burada yalnız tutar
 *   signup_coupon    : üye olana kişiye özel tek kullanımlık kupon (sepette kendiliğinden indirim YOK; kupon girilir)
 *
 * @package Pivomart
 */

namespace Pivomart;

final class CampaignRules {

	const TYPES = array( 'info', 'n_for_m', 'amount_off_over', 'percent_off_cart', 'product_discount', 'buy_x_get_y', 'gift_over', 'first_order', 'signup_coupon' );

	/** Üyelikle ilgili türler (ürün sayfası "Üye ol" kutusu bunları duyurur). */
	const MEMBER_TYPES = array( 'first_order', 'signup_coupon' );

	/** Tarih aralığı ve haftanın günleri (1=Pzt … 7=Paz; boş = her gün). */
	public static function is_active( array $c, int $now, int $weekday ): bool {
		if ( ! empty( $c['start'] ) && $now < (int) $c['start'] ) {
			return false;
		}
		if ( ! empty( $c['end'] ) && $now > (int) $c['end'] ) {
			return false;
		}
		$days = array_map( 'intval', (array) ( $c['days'] ?? array() ) );
		return ! $days || in_array( $weekday, $days, true );
	}

	public static function eligible_total( array $lines ): float {
		$t = 0.0;
		foreach ( $lines as $l ) {
			if ( ! empty( $l['eligible'] ) ) {
				$t += (float) $l['unit'] * (int) $l['qty'];
			}
		}
		return $t;
	}

	public static function eligible_qty( array $lines ): int {
		$q = 0;
		foreach ( $lines as $l ) {
			if ( ! empty( $l['eligible'] ) ) {
				$q += (int) $l['qty'];
			}
		}
		return $q;
	}

	/** Sepette uygulanacak toplam indirim (KDV dahil, ≥ 0, uygun tutarı aşmaz). */
	public static function discount( array $rule, array $lines ): float {
		$type  = (string) ( $rule['type'] ?? '' );
		$total = self::eligible_total( $lines );
		$min   = (float) ( $rule['min'] ?? 0 );
		$d     = 0.0;
		switch ( $type ) {
			case 'n_for_m':
				$n = max( 2, (int) ( $rule['n'] ?? 3 ) );
				$m = max( 1, min( $n - 1, (int) ( $rule['m'] ?? 2 ) ) );
				$units = array();
				foreach ( $lines as $l ) {
					if ( ! empty( $l['eligible'] ) ) {
						for ( $i = 0; $i < (int) $l['qty']; $i++ ) {
							$units[] = (float) $l['unit'];
						}
					}
				}
				rsort( $units );
				foreach ( array_chunk( $units, $n ) as $set ) {
					if ( count( $set ) === $n ) {
						$d += array_sum( array_slice( $set, $m ) );
					}
				}
				break;
			case 'amount_off_over':
				$d = $total >= $min && $total > 0 ? (float) ( $rule['amount'] ?? 0 ) : 0.0;
				break;
			case 'percent_off_cart':
			case 'product_discount':
				$pct = max( 0.0, min( 100.0, (float) ( $rule['percent'] ?? 0 ) ) );
				$d   = $total >= $min ? $total * $pct / 100 : 0.0;
				break;
			case 'first_order':
				$pct = max( 0.0, min( 100.0, (float) ( $rule['percent'] ?? 0 ) ) );
				if ( $total > 0 && $total >= $min ) {
					$d = $pct > 0 ? $total * $pct / 100 : (float) ( $rule['amount'] ?? 0 );
				}
				break;
		}
		return round( max( 0.0, min( $d, $total ) ), 2 );
	}

	/**
	 * Üyelik kuponu tanımı (WooCommerce kuponuna çevrilir): oran varsa yüzde, yoksa sabit tutar; en az sepet; geçerlilik
	 * günü (0 = süresiz). Değer yoksa null (kupon üretilmez).
	 *
	 * @return array{type:string,amount:float,min:float,expires:int}|null
	 */
	public static function signup_coupon( array $c, int $now ): ?array {
		$pct = max( 0.0, min( 100.0, (float) ( $c['percent'] ?? 0 ) ) );
		$amt = max( 0.0, (float) ( $c['amount'] ?? 0 ) );
		if ( $pct <= 0 && $amt <= 0 ) {
			return null;
		}
		$days = max( 0, (int) ( $c['valid_days'] ?? 30 ) );
		return array(
			'type'    => $pct > 0 ? 'percent' : 'fixed_cart',
			'amount'  => $pct > 0 ? $pct : $amt,
			'min'     => max( 0.0, (float) ( $c['min'] ?? 0 ) ),
			'expires' => $days > 0 ? $now + $days * 86400 : 0,
		);
	}

	/** Kupon kodu: önek + 6 karakter (karışmayan harf/rakam; 0/O, 1/I yok). $seed rastgele bayt olmalı. */
	public static function coupon_code( string $prefix, string $seed ): string {
		$abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
		$out = '';
		for ( $i = 0; $i < 6; $i++ ) {
			$out .= $abc[ ord( $seed[ $i % max( 1, strlen( $seed ) ) ] ?? 'A' ) % strlen( $abc ) ];
		}
		$prefix = strtoupper( preg_replace( '/[^A-Za-z0-9]/', '', $prefix ) );
		return ( '' !== $prefix ? $prefix : 'UYE' ) . '-' . $out;
	}

	/** Hediye kazanıldı mı? */
	public static function gift_due( array $rule, array $lines ): bool {
		switch ( (string) ( $rule['type'] ?? '' ) ) {
			case 'buy_x_get_y':
				return self::eligible_qty( $lines ) >= max( 1, (int) ( $rule['qty_x'] ?? 1 ) );
			case 'gift_over':
				return self::eligible_total( $lines ) >= (float) ( $rule['min'] ?? 0 ) && self::eligible_total( $lines ) > 0;
		}
		return false;
	}
}
