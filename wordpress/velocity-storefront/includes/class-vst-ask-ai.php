<?php
/**
 * "Ürünü Yapay Zekâya Sor" — TEMA BAĞIMSIZ (eklentide). Shortcode [velocity_ask_ai] + ürün sayfasına
 * otomatik ekleme. Müşteri ChatGPT/Claude/Perplexity/Gemini'de ürünü sorgulayabilir; iletilecek METİN
 * (prompt) PANELDEN/REST'ten değiştirilebilir (vst_settings['ask_ai']['prompt'] + {ad}/{fiyat}/{url}... yer tutucuları).
 *
 * NEDEN eklentide: bu özellik temadan bağımsız kullanılabilsin diye (kullanıcı isteği). velocity-theme kendi
 * AI-sor'unu basıyorsa (vt_product_ai_ask) otomatik-ekleme ÇİFT olmasın diye atlanır.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Ask_AI
 */
class VST_Ask_AI {

	/** Varsayılan prompt — panelden değiştirilmezse bu kullanılır. Yer tutucular build_prompt()'ta doldurulur. */
	const DEFAULT_PROMPT = 'Şu ürün hakkında bilgi verir misin ve ihtiyacıma uygun mu, değerlendirir misin? {ad} — Fiyat: {fiyat} — {url}';

	public function hooks() {
		add_shortcode( 'velocity_ask_ai', array( $this, 'shortcode' ) );
		add_shortcode( 'vst_ask_ai', array( $this, 'shortcode' ) ); // takma ad
		add_action( 'wp_enqueue_scripts', array( $this, 'assets' ) );
		// Ürün özet alanına otomatik ekle (fiyatın altına). velocity-theme kendi AI-sor'unu bastıysa atla → çift olmasın.
		add_action( 'woocommerce_single_product_summary', array( $this, 'auto_render' ), 35 );
	}

	/** vst_settings['ask_ai'] yapılandırması (varsayılanlarla). */
	private function conf() {
		$s = get_option( 'vst_settings', array() );
		$a = ( is_array( $s ) && isset( $s['ask_ai'] ) && is_array( $s['ask_ai'] ) ) ? $s['ask_ai'] : array();
		return array(
			'enabled' => ! isset( $a['enabled'] ) || ! empty( $a['enabled'] ),
			'auto'    => ! isset( $a['auto'] ) || ! empty( $a['auto'] ),
			'heading' => ( isset( $a['heading'] ) && '' !== trim( (string) $a['heading'] ) ) ? (string) $a['heading'] : __( 'Bu ürünü yapay zekâya sor', 'velocity-storefront' ),
			'prompt'  => ( isset( $a['prompt'] ) && '' !== trim( (string) $a['prompt'] ) ) ? (string) $a['prompt'] : self::DEFAULT_PROMPT,
			'tools'   => ( isset( $a['tools'] ) && is_array( $a['tools'] ) && $a['tools'] ) ? array_values( $a['tools'] ) : array( 'chatgpt', 'claude', 'perplexity', 'gemini' ),
		);
	}

	/** Prompt yer tutucularını ürün verisiyle doldur. Geliştirici `vst_ask_ai_prompt` filtresiyle de ezebilir. */
	public function build_prompt( $tpl, $product ) {
		$repl = array(
			'{ad}'       => $product->get_name(),
			'{url}'      => get_permalink( $product->get_id() ),
			'{fiyat}'    => trim( wp_strip_all_tags( wc_price( (float) $product->get_price() ) ) ),
			'{sku}'      => $product->get_sku(),
			'{aciklama}' => trim( wp_strip_all_tags( $product->get_short_description() ) ),
			'{site}'     => get_bloginfo( 'name' ),
		);
		$q = trim( strtr( (string) $tpl, $repl ) );
		return (string) apply_filters( 'vst_ask_ai_prompt', $q, $product, $tpl );
	}

	/** Verilen ürün için AI-sor bloğunu döndür (HTML). */
	public function render_for( $product ) {
		if ( ! $product instanceof WC_Product ) {
			return '';
		}
		$c = $this->conf();
		if ( ! $c['enabled'] ) {
			return '';
		}
		$q   = $this->build_prompt( $c['prompt'], $product );
		$enc = rawurlencode( $q );
		// ChatGPT/Claude/Perplexity `?q=`/`?q=` ile hazır soru kabul eder; Gemini etmez → JS ile panoya kopyalayıp açarız.
		$all = array(
			'chatgpt'    => array( 'ChatGPT', 'https://chatgpt.com/?q=' . $enc ),
			'claude'     => array( 'Claude', 'https://claude.ai/new?q=' . $enc ),
			'perplexity' => array( 'Perplexity', 'https://www.perplexity.ai/search?q=' . $enc ),
			'gemini'     => array( 'Gemini', 'https://gemini.google.com/app' ),
		);
		ob_start();
		echo '<div class="vst-ai-ask">';
		echo '<span class="vst-ai-label"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2l1.9 4.6L18.5 8l-4.6 1.9L12 14.5l-1.9-4.6L5.5 8l4.6-1.4L12 2zm6 10l1 2.4 2.4 1-2.4 1L18 19l-1-2.6-2.4-1 2.4-1L18 12zM6 14l.8 2 2 .8-2 .8L6 20l-.8-2.4-2-.8 2-.8L6 14z"/></svg> ' . esc_html( $c['heading'] ) . '</span>';
		echo '<div class="vst-ai-btns">';
		foreach ( $c['tools'] as $key ) {
			if ( ! isset( $all[ $key ] ) ) {
				continue;
			}
			$t    = $all[ $key ];
			$copy = 'gemini' === $key ? ' data-vst-ai-copy="' . esc_attr( $q ) . '"' : '';
			echo '<a class="vst-ai-btn vst-ai-btn--' . esc_attr( $key ) . '" href="' . esc_url( $t[1] ) . '" target="_blank" rel="noopener nofollow"' . $copy . '>' . esc_html( $t[0] ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
		}
		echo '</div></div>';
		return (string) ob_get_clean();
	}

	/** Shortcode: [velocity_ask_ai id="123"] — id verilmezse geçerli/queried ürün. */
	public function shortcode( $atts ) {
		$atts    = shortcode_atts( array( 'id' => 0 ), $atts, 'velocity_ask_ai' );
		$pid     = intval( $atts['id'] );
		$product = null;
		if ( $pid ) {
			$product = wc_get_product( $pid );
		} elseif ( function_exists( 'is_product' ) && is_product() ) {
			$product = wc_get_product( get_queried_object_id() );
		} elseif ( get_the_ID() ) {
			$product = wc_get_product( get_the_ID() );
		}
		return $product ? $this->render_for( $product ) : '';
	}

	/** Ürün sayfası otomatik ekleme (velocity-theme kendi bastıysa atla → çift render önle). */
	public function auto_render() {
		if ( function_exists( 'vt_product_ai_ask' ) ) {
			return; // velocity-theme zaten basıyor
		}
		$c = $this->conf();
		if ( ! $c['enabled'] || ! $c['auto'] ) {
			return;
		}
		global $product;
		if ( $product instanceof WC_Product ) {
			echo $this->render_for( $product ); // phpcs:ignore WordPress.Security.EscapeOutput -- render_for zaten kaçışlı.
		}
	}

	/** Tema-bağımsız stil + Gemini panoya-kopyala JS (satır içi; harici dosya yok). Yalnız frontend. */
	public function assets() {
		if ( is_admin() ) {
			return;
		}
		$css = '.vst-ai-ask{margin:14px 0;padding:12px 14px;border:1px solid #e5e7eb;border-radius:12px;background:#fafafa}'
			. '.vst-ai-label{display:flex;align-items:center;gap:6px;font-weight:600;font-size:13px;color:#374151;margin-bottom:8px}'
			. '.vst-ai-btns{display:flex;flex-wrap:wrap;gap:8px}'
			. '.vst-ai-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:9px;font-size:13px;font-weight:600;'
			. 'text-decoration:none;color:#fff;border:0;line-height:1.2;transition:opacity .15s}'
			. '.vst-ai-btn:hover{opacity:.88;color:#fff}'
			. '.vst-ai-btn--chatgpt{background:#10a37f}.vst-ai-btn--claude{background:#d97757}'
			. '.vst-ai-btn--perplexity{background:#20808d}.vst-ai-btn--gemini{background:#1a73e8}';
		wp_register_style( 'vst-ask-ai', false, array(), VST_VERSION );
		wp_enqueue_style( 'vst-ask-ai' );
		wp_add_inline_style( 'vst-ask-ai', $css );

		$js = '(function(){document.addEventListener("click",function(e){'
			. 'var a=e.target.closest("[data-vst-ai-copy]");if(!a)return;'
			. 'var t=a.getAttribute("data-vst-ai-copy")||"";'
			. 'try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t);'
			. 'a.setAttribute("title","Soru panoya kopyalandı — Gemini\'ye yapıştırın");}}catch(x){}'
			. '});})();';
		wp_register_script( 'vst-ask-ai', false, array(), VST_VERSION, true );
		wp_enqueue_script( 'vst-ask-ai' );
		wp_add_inline_script( 'vst-ask-ai', $js );
	}
}
