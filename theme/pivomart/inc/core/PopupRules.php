<?php
/**
 * Popup kuralları — saf (WordPress'ten bağımsız), birim testli.
 * Ayar biçimi, etkinlik penceresi, sayfa hedefi, aday sıralaması ve istemciye giden en küçük veri.
 *
 * @package Pivomart
 */

namespace Pivomart;

final class PopupRules {

	const TYPES    = array( 'campaign', 'newsletter', 'info' );
	const TRIGGERS = array( 'delay', 'scroll', 'exit' );
	const TARGETS  = array( 'all', 'home', 'cats', 'products', 'pages', 'campaigns' );
	const DEVICES  = array( 'all', 'mobile', 'desktop' );
	const AUDIENCE = array( 'all', 'guest', 'member' );
	const VISITORS = array( 'all', 'new', 'returning' );
	const FREQS    = array( 'session', 'days', 'once' );

	private static function pick( $v, array $allowed ): string {
		return in_array( $v, $allowed, true ) ? $v : $allowed[0];
	}

	private static function clamp( $v, int $min, int $max, int $def ): int {
		return is_numeric( $v ) ? max( $min, min( $max, (int) $v ) ) : $def;
	}

	/** Eksik/bozuk alanları varsayılana çeker; metinler WordPress katmanında ayrıca temizlenir. */
	public static function normalize( array $p ): array {
		$trigger = self::pick( $p['trigger'] ?? 'delay', self::TRIGGERS );
		return array(
			'id'       => (int) ( $p['id'] ?? 0 ),
			'type'     => self::pick( $p['type'] ?? '', self::TYPES ),
			'title'    => (string) ( $p['title'] ?? '' ),
			'text'     => (string) ( $p['text'] ?? '' ),
			'image'    => (int) ( $p['image'] ?? 0 ),
			'button'   => (string) ( $p['button'] ?? '' ),
			'url'      => (string) ( $p['url'] ?? '' ),
			'campaign' => (int) ( $p['campaign'] ?? 0 ),
			'trigger'  => $trigger,
			'value'    => 'scroll' === $trigger ? self::clamp( $p['value'] ?? 40, 10, 90, 40 ) : self::clamp( $p['value'] ?? 8, 0, 120, 8 ),
			'target'   => self::pick( $p['target'] ?? 'all', self::TARGETS ),
			'ids'      => array_values( array_filter( array_map( 'intval', (array) ( $p['ids'] ?? array() ) ) ) ),
			'device'   => self::pick( $p['device'] ?? 'all', self::DEVICES ),
			'audience' => self::pick( $p['audience'] ?? 'all', self::AUDIENCE ),
			'visitor'  => self::pick( $p['visitor'] ?? 'all', self::VISITORS ),
			'start'    => max( 0, (int) ( $p['start'] ?? 0 ) ),
			'end'      => max( 0, (int) ( $p['end'] ?? 0 ) ),
			'camp_end' => max( 0, (int) ( $p['camp_end'] ?? 0 ) ),
			'freq'     => self::pick( $p['freq'] ?? 'session', self::FREQS ),
			'days'     => self::clamp( $p['days'] ?? 7, 1, 365, 7 ),
			'prio'     => self::clamp( $p['prio'] ?? 5, 1, 10, 5 ),
			'coupon'   => array(
				'on'     => ! empty( $p['coupon']['on'] ),
				'kind'   => self::pick( $p['coupon']['kind'] ?? 'percent', array( 'percent', 'fixed_cart' ) ),
				'amount' => max( 0, (float) ( $p['coupon']['amount'] ?? 10 ) ),
				'days'   => self::clamp( $p['coupon']['days'] ?? 14, 1, 365, 14 ),
				'min'    => max( 0, (float) ( $p['coupon']['min'] ?? 0 ) ),
			),
		);
	}

	/** Zaman penceresi: başlangıç geldi, bitiş ve bağlı kampanyanın bitişi geçmedi. */
	public static function active( array $p, int $now ): bool {
		return ( ! $p['start'] || $p['start'] <= $now ) && ( ! $p['end'] || $now < $p['end'] ) && ( ! $p['camp_end'] || $now < $p['camp_end'] );
	}

	/**
	 * Sayfa hedefi. $ctx: home (bool), cats (int[] — kategori arşivi ya da ürünün kategorileri ve üstleri),
	 * product (int), page (int), campaign (bool).
	 */
	public static function matches( array $p, array $ctx ): bool {
		switch ( $p['target'] ) {
			case 'home':
				return ! empty( $ctx['home'] );
			case 'cats':
				return (bool) array_intersect( $p['ids'], (array) ( $ctx['cats'] ?? array() ) );
			case 'products':
				return ! empty( $ctx['product'] ) && in_array( (int) $ctx['product'], $p['ids'], true );
			case 'pages':
				return ! empty( $ctx['page'] ) && in_array( (int) $ctx['page'], $p['ids'], true );
			case 'campaigns':
				return ! empty( $ctx['campaign'] );
			default:
				return true;
		}
	}

	/** Bu sayfaya uyan etkin popup'lar: öncelik yüksek önce, eşitse yeni önce. */
	public static function candidates( array $popups, array $ctx, int $now ): array {
		$out = array_values( array_filter( $popups, static fn( $p ) => self::active( $p, $now ) && self::matches( $p, $ctx ) ) );
		usort( $out, static fn( $a, $b ) => array( $b['prio'], $b['id'] ) <=> array( $a['prio'], $a['id'] ) );
		return $out;
	}

	/** İstemciye giden kurallar (içerik yok; içerik tetiklenince istenir). */
	public static function client( array $p ): array {
		$end = $p['end'] && $p['camp_end'] ? min( $p['end'], $p['camp_end'] ) : max( $p['end'], $p['camp_end'] );
		return array(
			'id'       => $p['id'],
			'type'     => $p['type'],
			'trigger'  => $p['trigger'],
			'value'    => $p['value'],
			'device'   => $p['device'],
			'audience' => $p['audience'],
			'visitor'  => $p['visitor'],
			'freq'     => $p['freq'],
			'days'     => $p['days'],
			'start'    => $p['start'],
			'end'      => $end,
		);
	}
}
