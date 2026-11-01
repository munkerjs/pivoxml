<?php
/**
 * Sayfa oluşturucu (Elementor/Woodmart vb.) çıktısını sade, anlamlı HTML'e indirir — saf, birim testli.
 * Hangi parçacıkla yapıldığı bilinmeyen sayfalar (sözleşmeler, bilgi sayfaları) için: oluşturucu sayfayı çizer,
 * bu sınıf yalnız okunan metni bırakır (paragraf, başlık, liste, tablo, bağlantı).
 *
 * @package Pivomart
 */

namespace Pivomart;

final class ContentClean {

	private const DROP     = array( 'script', 'style', 'link', 'meta', 'noscript', 'svg', 'iframe', 'form', 'input', 'button', 'select', 'textarea', 'nav', 'img', 'picture', 'video', 'audio', 'canvas', 'template' );
	private const BLOCK    = array( 'p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'blockquote', 'hr' );
	private const INLINE   = array( 'strong', 'em', 'u', 'a', 'br', 'sup', 'sub' );
	private const RENAME   = array( 'h1' => 'h2', 'h5' => 'h4', 'h6' => 'h4', 'b' => 'strong', 'i' => 'em' );
	private const BOXES    = array( 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'figure', 'figcaption', 'center', 'details', 'summary' );
	private const BLOCKISH = array( 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'table', 'blockquote', 'hr', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'figure', 'details' );
	private const LISTY    = array( 'ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr' );

	public static function clean( string $html ): string {
		$src = new \DOMDocument();
		$old = libxml_use_internal_errors( true );
		$src->loadHTML( '<html><head><meta charset="utf-8"></head><body><div id="pm-root">' . $html . '</div></body></html>' );
		libxml_clear_errors();
		libxml_use_internal_errors( $old );
		$root = $src->getElementById( 'pm-root' );
		if ( ! $root ) {
			return '';
		}
		$out  = new \DOMDocument( '1.0', 'utf-8' );
		$body = $out->createElement( 'div' );
		$out->appendChild( $body );
		self::walk( $root, $body, $out );
		self::wrap_loose( $body, $out );
		self::prune( $body );
		self::trim_blocks( $body );
		$parts = array();
		foreach ( iterator_to_array( $body->childNodes ) as $n ) {
			$parts[] = trim( (string) $out->saveHTML( $n ) );
		}
		return implode( "\n", array_filter( $parts, static fn( $p ) => '' !== $p ) );
	}

	/**
	 * Metindeki iletişim bilgileri (taşıma raporu için: eski/eşleşmeyen bilgiler gözden kaçmasın).
	 *
	 * @return array{eposta: string[], telefon: string[], iban: string[]}
	 */
	public static function contacts( string $html ): array {
		// Blok etiketleri boşluğa, satır içi etiketler (<strong> vb.) hiçliğe: "info@l<b>ider</b>.com" bölünmesin.
		$text = html_entity_decode( strip_tags( (string) preg_replace( '#</?(?:p|h\d|li|ul|ol|tr|td|th|table|br|div|blockquote)\b[^>]*>#i', ' ', $html ) ), ENT_QUOTES, 'UTF-8' );
		preg_match_all( '/\bTR\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i', $text, $iban );
		$rest = preg_replace( '/\bTR\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i', ' ', $text );
		preg_match_all( '/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i', $rest, $mail );
		preg_match_all( '/(?<![\dA-Z])(?:\+?90[\s-]?)?(?:0\s?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/u', $rest, $tel );
		$u = static fn( array $a ): array => array_values( array_unique( array_map( 'trim', $a ) ) );
		return array(
			'eposta'  => $u( $mail[0] ),
			'telefon' => $u( $tel[0] ),
			'iban'    => $u( $iban[0] ),
		);
	}

	private static function classes( \DOMElement $el ): array {
		return preg_split( '/\s+/', trim( (string) $el->getAttribute( 'class' ) ) ) ?: array();
	}

	private static function has_blockish( \DOMElement $el ): bool {
		foreach ( self::BLOCKISH as $t ) {
			if ( $el->getElementsByTagName( $t )->length ) {
				return true;
			}
		}
		return false;
	}

	private static function walk( \DOMNode $from, \DOMNode $to, \DOMDocument $out ): void {
		foreach ( iterator_to_array( $from->childNodes ) as $n ) {
			if ( $n instanceof \DOMText ) {
				if ( in_array( strtolower( $to->nodeName ), self::LISTY, true ) && '' === trim( $n->nodeValue ) ) {
					continue;
				}
				$to->appendChild( $out->createTextNode( (string) preg_replace( '/\s+/u', ' ', str_replace( "\xC2\xA0", ' ', $n->nodeValue ) ) ) );
				continue;
			}
			if ( ! $n instanceof \DOMElement ) {
				continue;
			}
			$tag = strtolower( $n->nodeName );
			$cls = self::classes( $n );
			if ( in_array( $tag, self::DROP, true ) || array_intersect( $cls, array( 'elementor-hidden-desktop', 'elementor-tab-mobile-title', 'screen-reader-text', 'sr-only' ) ) ) {
				continue;
			}
			// Akordeon/sekme başlıkları (Elementor, Woodmart, yeni Elementor) → alt başlık.
			if ( preg_grep( '/(?:tab|accordion|toggle)(?:-item)?-title$/', $cls ) && ! self::has_blockish( $n ) ) {
				$h = $out->createElement( 'h3' );
				$h->appendChild( $out->createTextNode( trim( (string) preg_replace( '/\s+/u', ' ', $n->textContent ) ) ) );
				$to->appendChild( $h );
				continue;
			}
			$tag = self::RENAME[ $tag ] ?? $tag;
			if ( in_array( $tag, self::BOXES, true ) && ! self::has_blockish( $n ) ) {
				$tag = 'p'; // Yalnız metin taşıyan kutu → paragraf.
			}
			if ( 'a' === $tag ) {
				$href = trim( (string) $n->getAttribute( 'href' ) );
				if ( ! preg_match( '#^(https?://|mailto:|tel:)#i', $href ) ) {
					self::walk( $n, $to, $out ); // Geçersiz/boş bağlantı: yalnız metni kalır.
					continue;
				}
				$a = $out->createElement( 'a' );
				$a->setAttribute( 'href', $href );
				self::walk( $n, $a, $out );
				$to->appendChild( $a );
				continue;
			}
			if ( in_array( $tag, self::BLOCK, true ) || in_array( $tag, self::INLINE, true ) ) {
				$e = $out->createElement( $tag );
				if ( in_array( $tag, array( 'td', 'th' ), true ) ) {
					foreach ( array( 'colspan', 'rowspan' ) as $at ) {
						$v = (int) $n->getAttribute( $at );
						if ( $v > 1 ) {
							$e->setAttribute( $at, (string) $v );
						}
					}
				}
				self::walk( $n, $e, $out );
				$to->appendChild( $e );
				continue;
			}
			self::walk( $n, $to, $out ); // Tanınmayan sarmalayıcı: içi kalır.
		}
	}

	/** Kök düzeyde kalan satır içi düğümleri paragrafa sarar. */
	private static function wrap_loose( \DOMElement $body, \DOMDocument $out ): void {
		$p = null;
		foreach ( iterator_to_array( $body->childNodes ) as $n ) {
			$block = $n instanceof \DOMElement && in_array( $n->nodeName, self::BLOCK, true );
			if ( $block ) {
				$p = null;
				continue;
			}
			if ( null === $p ) {
				$p = $out->createElement( 'p' );
				$body->insertBefore( $p, $n );
			}
			$p->appendChild( $n );
		}
	}

	/** Boş öğeleri siler (boşluk, &nbsp;, yalnız <br>). */
	private static function prune( \DOMNode $node ): void {
		foreach ( iterator_to_array( $node->childNodes ) as $n ) {
			if ( ! $n instanceof \DOMElement ) {
				continue;
			}
			self::prune( $n );
			if ( in_array( $n->nodeName, array( 'br', 'hr', 'td', 'th' ), true ) ) {
				continue;
			}
			if ( '' === trim( $n->textContent ) ) {
				$node->removeChild( $n );
			}
		}
	}

	/** Blok öğelerin başındaki/sonundaki boşluk ve <br>'ler kırpılır. */
	private static function trim_blocks( \DOMNode $node ): void {
		foreach ( iterator_to_array( $node->childNodes ) as $n ) {
			if ( ! $n instanceof \DOMElement ) {
				continue;
			}
			self::trim_blocks( $n );
			if ( ! in_array( $n->nodeName, self::BLOCK, true ) ) {
				continue;
			}
			foreach ( array( 'firstChild', 'lastChild' ) as $end ) {
				while ( $n->$end instanceof \DOMElement && 'br' === $n->$end->nodeName ) {
					$n->removeChild( $n->$end );
				}
				if ( $n->$end instanceof \DOMText ) {
					$n->$end->nodeValue = 'firstChild' === $end ? ltrim( $n->$end->nodeValue ) : rtrim( $n->$end->nodeValue );
				}
			}
		}
	}
}
