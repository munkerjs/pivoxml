<?php
/**
 * Elementor / Woodmart ile yapılmış iç sayfaları (sözleşmeler, bilgi sayfaları) tema içeriğine taşır.
 *
 * Bilinmeyen parçacık yapısında da çalışır:
 *  1. Elementor etkinse sayfayı Elementor'a çizdirir (ziyaretçinin gördüğü metin; Woodmart parçacıkları için WoodMart
 *     Core da etkin olmalı). Değilse _elementor_data içindeki tüm metin alanları toplanır.
 *  2. Çıktı ContentClean ile sade HTML'e indirilir (paragraf, başlık, liste, tablo, bağlantı).
 *  3. Mağaza bilgileri (ünvan, adres, telefon, e-posta, MERSİS, vergi no, kargo tutarları, hazırlık günü) bugünkü
 *     değerle birebir eşleşiyorsa [pm_bilgi] kısa koduna çevrilir → bilgi değişince sayfa da değişir.
 *  4. Rapor: eşleşmeyen telefon/e-posta/IBAN "kontrol" listesine yazılır (eski bilgi sözleşmede kalmasın).
 * Eski içerik _pm_pre_migration_content metasına, Elementor verisi yerinde kalır (geri dönüş mümkün).
 *
 * Çağıranlar: `wp pivomart migrate_pages` (inc/cli.php) ya da eklentiler: pm_migrate_pages( array( 'dry' => true ) ).
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\ContentClean;
use Pivomart\Facts;
use Pivomart\Slots;

defined( 'ABSPATH' ) || exit;

/** Ürün/vitrin parçacıkları: bu sayfalar metin değil düzen sayfasıdır (yuvayla kurulur), taşınmaz. */
const PM_MIGRATE_LAYOUT_WIDGETS = '/product|slider|carousel|posts|portfolio|banner|brands|categor|instagram|google_maps|map|countdown|menu|search|wd_images|gallery|video/i';

/**
 * @param array $opts ids (int[] — boşsa tüm Elementor sayfaları), dry (bool), force (taşınmış sayfayı yeniden işle).
 * @return array<int, array{id:int, title:string, status:string, reason:string, via:string, chars:int, facts:int, check:string[], html:string}>
 */
function pm_migrate_pages( array $opts = array() ): array {
	$dry   = ! empty( $opts['dry'] );
	$force = ! empty( $opts['force'] );
	$ids   = array_filter( array_map( 'intval', (array) ( $opts['ids'] ?? array() ) ) );
	$q     = array( 'post_type' => 'page', 'post_status' => 'any', 'posts_per_page' => -1, 'fields' => 'ids' );
	if ( $ids ) {
		$q['post__in'] = $ids;
	} else {
		$q['meta_key'] = $force ? '_elementor_data' : '_elementor_edit_mode'; // phpcs:ignore WordPress.DB.SlowDBQuery
	}
	$skip = array_filter( array( (int) get_option( 'page_on_front' ), (int) get_option( 'woocommerce_shop_page_id' ), (int) get_option( 'woocommerce_cart_page_id' ), (int) get_option( 'woocommerce_checkout_page_id' ), (int) get_option( 'woocommerce_myaccount_page_id' ) ) );
	$out  = array();
	foreach ( get_posts( $q ) as $id ) {
		$row = array( 'id' => (int) $id, 'title' => get_the_title( $id ), 'status' => 'skipped', 'reason' => '', 'via' => '', 'chars' => 0, 'facts' => 0, 'check' => array(), 'html' => '' );
		$data = json_decode( (string) get_post_meta( $id, '_elementor_data', true ), true );
		if ( in_array( (int) $id, $skip, true ) || Slots::get( 'page:' . $id ) ) {
			$row['reason'] = 'Anasayfa/WooCommerce sayfası ya da tema düzeni var';
		} elseif ( pm_migrate_pivoxml_owned( (int) $id ) ) {
			$row['reason'] = 'PivoXML sözleşme motoru yönetiyor ({{değişkenli}} sözleşme) — dokunulmadı';
		} elseif ( ! is_array( $data ) ) {
			$row['reason'] = 'Elementor verisi yok';
		} elseif ( ! $force && 'builder' !== get_post_meta( $id, '_elementor_edit_mode', true ) ) {
			$row['reason'] = 'Daha önce taşınmış (yeniden için force)';
		} elseif ( $w = pm_migrate_layout_widget( $data ) ) {
			$row['reason'] = 'Ürün/vitrin parçacığı var (' . $w . '): metin sayfası değil, tema düzeniyle kurulmalı';
		} else {
			$raw  = pm_migrate_render( (int) $id );
			$html = ContentClean::clean( $raw );
			$row['via'] = 'render';
			// Çizdirme boş/kısa kaldıysa (ör. Woodmart parçacıkları tema etkin değilken basılmaz) sayfa verisinden oku.
			if ( mb_strlen( wp_strip_all_tags( $html ) ) < 80 ) {
				$html       = ContentClean::clean( pm_migrate_from_data( $data ) );
				$row['via'] = 'data';
			}
			if ( mb_strlen( wp_strip_all_tags( $html ) ) < 80 ) {
				$row['reason'] = 'Metin bulunamadı ya da çok kısa';
			} else {
				$before        = $html;
				$html          = pm_factify( $html );
				$row['facts']  = substr_count( $html, '[pm_bilgi' ) - substr_count( $before, '[pm_bilgi' );
				$c             = ContentClean::contacts( $html );
				$row['check']  = pm_migrate_unknown_contacts( $c );
				if ( ! empty( Facts::get( 'adres' ) ) && false === strpos( $html, '[pm_bilgi anahtar="adres"]' ) && preg_match( '/\badres(?:i)?\s*:/iu', wp_strip_all_tags( $html ) ) ) {
					$row['check'][] = 'Adres geçiyor ama mağaza adresiyle birebir eşleşmedi — elle kontrol edin';
				}
				$row['chars']  = mb_strlen( $html );
				$row['html']   = $html;
				$row['status'] = $dry ? 'would' : 'migrated';
				if ( ! $dry ) {
					$post = get_post( $id );
					if ( '' === (string) get_post_meta( $id, '_pm_pre_migration_content', true ) ) {
						update_post_meta( $id, '_pm_pre_migration_content', wp_slash( (string) $post->post_content ) );
					}
					wp_update_post( array( 'ID' => $id, 'post_content' => wp_slash( wp_kses_post( $html ) ) ) );
					update_post_meta( $id, '_pm_from_elementor', gmdate( 'c' ) );
					delete_post_meta( $id, '_elementor_edit_mode' );
				}
			}
		}
		$out[] = $row;
	}
	if ( ! $dry ) {
		Cache::bump( 'settings' );
	}
	return $out;
}

/**
 * PivoXML'in yönettiği sözleşme sayfası mı? (Mesafeli Satış / Ön Bilgilendirme şablonları PivoXML'de tutulur;
 * {{satici_*}} gibi değişken içeren her sayfa PivoXML'e aittir.)
 */
function pm_migrate_pivoxml_owned( int $id ): bool {
	if ( preg_match( '/{{\s*[a-z][a-z0-9_]*\s*}}/', (string) get_post_field( 'post_content', $id ) ) ) {
		return true;
	}
	if ( class_exists( 'VST_Contracts' ) && method_exists( 'VST_Contracts', 'docs' ) ) {
		$slugs = array_column( ( new VST_Contracts() )->docs(), 'slug' );
		return in_array( (string) get_post_field( 'post_name', $id ), $slugs, true );
	}
	return false;
}

/** Mağaza bilgilerinde (telefon, WhatsApp, e-posta, banka hesapları) olmayan iletişim bilgileri. */
function pm_migrate_unknown_contacts( array $c ): array {
	$digits = static fn( $v ): string => substr( preg_replace( '/\D/', '', (string) $v ), -10 );
	$known  = array_filter( array( $digits( Facts::get( 'telefon' ) ), $digits( Facts::get( 'whatsapp' ) ) ) );
	$ibans  = array_map( static fn( $a ) => preg_replace( '/\s/', '', strtoupper( (string) ( $a['iban'] ?? '' ) ) ), (array) get_option( 'woocommerce_bacs_accounts', array() ) );
	$out    = array();
	foreach ( $c['telefon'] as $t ) {
		if ( ! in_array( $digits( $t ), $known, true ) ) {
			$out[ $digits( $t ) ] = $t;
		}
	}
	foreach ( $c['eposta'] as $e ) {
		if ( strtolower( $e ) !== strtolower( (string) Facts::get( 'eposta' ) ) ) {
			$out[ strtolower( $e ) ] = $e;
		}
	}
	foreach ( $c['iban'] as $i ) {
		if ( ! in_array( preg_replace( '/\s/', '', strtoupper( $i ) ), $ibans, true ) ) {
			$out[ $i ] = $i . ' (WooCommerce banka hesaplarında yok)';
		}
	}
	return array_values( $out );
}

/** Ürün/vitrin parçacığının türü ya da ''. */
function pm_migrate_layout_widget( array $els ): string {
	foreach ( $els as $el ) {
		$w = (string) ( $el['widgetType'] ?? '' );
		if ( '' !== $w && preg_match( PM_MIGRATE_LAYOUT_WIDGETS, $w ) ) {
			return $w;
		}
		$in = pm_migrate_layout_widget( (array) ( $el['elements'] ?? array() ) );
		if ( '' !== $in ) {
			return $in;
		}
	}
	return '';
}

/** Elementor'a çizdirilmiş sayfa HTML'i ya da '' (Elementor etkin değil / sayfa Elementor'la yapılmamış). */
function pm_migrate_render( int $id ): string {
	if ( ! class_exists( '\Elementor\Plugin' ) || ! isset( \Elementor\Plugin::$instance->frontend ) ) {
		return '';
	}
	$mode = get_post_meta( $id, '_elementor_edit_mode', true );
	if ( 'builder' !== $mode ) {
		update_post_meta( $id, '_elementor_edit_mode', 'builder' ); // Taşınmış sayfayı yeniden çizdirmek için (force).
	}
	try {
		$html = (string) \Elementor\Plugin::$instance->frontend->get_builder_content( $id, false );
	} catch ( \Throwable $e ) {
		$html = '';
	}
	if ( 'builder' !== $mode ) {
		delete_post_meta( $id, '_elementor_edit_mode' );
	}
	return $html;
}

/** Elementor etkin değilken: tüm parçacıkların metin alanları (başlık alanları h3, gövde alanları olduğu gibi). */
function pm_migrate_from_data( array $els ): string {
	$titles = array( 'title', 'tab_title', 'item_title', 'heading' );
	$bodies = array( 'editor', 'text', 'content', 'tab_content', 'item_content', 'description', 'description_text', 'html', 'subtitle' );
	$html   = '';
	$pick   = static function ( array $st ) use ( &$pick, $titles, $bodies, &$html ) {
		foreach ( $st as $k => $v ) {
			if ( is_array( $v ) ) {
				foreach ( $v as $item ) {
					if ( is_array( $item ) ) {
						$pick( $item ); // Tekrarlayıcılar: sekmeler, akordeon öğeleri, liste öğeleri.
					}
				}
			} elseif ( is_string( $v ) && '' !== trim( $v ) ) {
				if ( in_array( $k, $titles, true ) ) {
					$html .= '<h3>' . esc_html( wp_strip_all_tags( $v ) ) . '</h3>';
				} elseif ( in_array( $k, $bodies, true ) ) {
					$html .= '<div>' . $v . '</div>';
				}
			}
		}
	};
	$walk = static function ( array $list ) use ( &$walk, $pick ) {
		foreach ( $list as $el ) {
			if ( ! empty( $el['widgetType'] ) ) {
				$pick( (array) ( $el['settings'] ?? array() ) );
			}
			$walk( (array) ( $el['elements'] ?? array() ) );
		}
	};
	$walk( $els );
	return $html;
}

/**
 * Metindeki mağaza bilgilerini [pm_bilgi] kısa koduna çevirir (yalnız bugünkü değerle birebir eşleşenler).
 */
function pm_factify( string $html ): string {
	$f    = Facts::all();
	$sc   = static fn( string $k ): string => '[pm_bilgi anahtar="' . $k . '"]';
	$tel  = substr( preg_replace( '/\D/', '', (string) ( $f['telefon'] ?? '' ) ), -10 );
	$mail = strtolower( (string) ( $f['eposta'] ?? '' ) );
	// Mağazanın kendi telefon/e-posta bağlantıları düz metne iner (kısa kod düz metin üretir; eski numara bağlantıda kalmasın).
	$html = preg_replace_callback(
		'#<a href="(tel|mailto):([^"]*)">(.*?)</a>#is',
		static function ( $m ) use ( $tel, $mail ) {
			$own = 'tel' === strtolower( $m[1] ) ? ( '' !== $tel && substr( preg_replace( '/\D/', '', $m[2] ), -10 ) === $tel ) : ( '' !== $mail && strtolower( rawurldecode( $m[2] ) ) === $mail );
			return $own ? $m[3] : $m[0];
		},
		$html
	);
	$rules = array();
	$num   = static function ( $v ): string {
		$s = number_format( (float) $v, 0, ',', '.' );
		return '(?:' . preg_quote( $s, '/' ) . '|' . preg_quote( (string) (int) $v, '/' ) . ')(?:,00)?\s?(?:TL|₺|TRY)';
	};
	foreach ( array( 'ucretsiz_kargo_esigi', 'kargo_ucreti' ) as $k ) {
		if ( ! empty( $f[ $k ] ) ) {
			$rules[ '/' . $num( $f[ $k ] ) . '/u' ] = $sc( $k );
		}
	}
	// Ünvan ve adres: büyük/küçük harf ve boşluk farkı önemsiz, metin aynı olmalı.
	foreach ( array( 'unvan', 'adres' ) as $k ) {
		if ( ! empty( $f[ $k ] ) && mb_strlen( (string) $f[ $k ] ) >= 8 ) {
			$rules[ '/' . implode( '\s+', array_map( static fn( $w ) => preg_quote( $w, '/' ), preg_split( '/\s+/u', trim( (string) $f[ $k ] ) ) ) ) . '/iu' ] = $sc( $k );
		}
	}
	foreach ( array( 'mersis', 'vergi' ) as $k ) {
		$d = preg_replace( '/\D/', '', (string) ( $f[ $k ] ?? '' ) );
		if ( strlen( $d ) >= 10 ) {
			$rules[ '/(?<!\d)' . implode( '[\s.-]?', str_split( $d ) ) . '(?!\d)/' ] = $sc( $k );
		}
	}
	if ( '' !== $mail ) {
		$rules[ '/' . preg_quote( $mail, '/' ) . '/i' ] = $sc( 'eposta' );
	}
	if ( ! empty( $f['hazirlik_gunu'] ) && is_numeric( $f['hazirlik_gunu'] ) ) {
		$rules[ '/\b' . (int) $f['hazirlik_gunu'] . '(\s*iş günü içerisinde hazırlanarak)/u' ] = $sc( 'hazirlik_gunu' ) . '$1';
	}
	// Yalnız metin parçalarında (etiket/öznitelik içine dokunulmaz).
	$parts = preg_split( '/(<[^>]*>)/', $html, -1, PREG_SPLIT_DELIM_CAPTURE );
	foreach ( $parts as $i => $part ) {
		if ( '' === $part || '<' === $part[0] ) {
			continue;
		}
		$part = preg_replace( array_keys( $rules ), array_values( $rules ), $part );
		if ( '' !== $tel ) {
			// Son 10 hane aynıysa (boşluk/ülke kodu/parantez biçimi fark etmez).
			$part = preg_replace_callback(
				'/(?<![\dA-Z])(?:\+?90[\s-]?)?(?:0\s?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/u',
				static fn( $m ) => substr( preg_replace( '/\D/', '', $m[0] ), -10 ) === $tel ? $sc( 'telefon' ) : $m[0],
				$part
			);
		}
		$parts[ $i ] = $part;
	}
	return implode( '', $parts );
}
