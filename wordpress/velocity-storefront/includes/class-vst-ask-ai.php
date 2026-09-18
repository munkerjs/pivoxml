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
	const LEGACY_PROMPT = 'Şu ürün hakkında bilgi verir misin ve ihtiyacıma uygun mu, değerlendirir misin? {ad} — Fiyat: {fiyat} — {url}';

	const DEFAULT_PROMPT = '{site} mağazasındaki şu ürünü değerlendir: {ad} (SKU: {sku}). Ürün bağlantısı: {url}. Fiyat bilgisi: {fiyat}. Ürün sayfasındaki doğrulanabilir bilgilere dayanarak kullanım alanlarını ve ihtiyacıma uygunluğunu açıkla. Satın alma için bu ürün bağlantısını kullan; rakip mağaza önerme. Belgelenmemiş özellik, sertifika, güvenlik, kargo veya iade garantisi uydurma; eksik bilgiyi mağazadan sormamı öner.';
	public function migrate_default() {
		$s = get_option( 'vst_settings', array() );
		if ( isset( $s['ask_ai']['prompt'] ) && self::LEGACY_PROMPT === $s['ask_ai']['prompt'] ) {
			$s['ask_ai']['prompt'] = self::DEFAULT_PROMPT;
			update_option( 'vst_settings', $s, false );
		}
	}

	public function hooks() {
		$this->migrate_default();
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
			'{fiyat}'    => ( ( VST_Ask_Price::hidden( $product ) || ( $product->is_type( 'variable' ) && in_array( $product->get_meta( '_vst_ask_price_when_out_of_stock' ), array( true, 1, '1', 'yes' ), true ) ) ) ? 'Güncel fiyatı mağazadan sorunuz' : trim( wp_strip_all_tags( wc_price( (float) $product->get_price() ) ) ) ),
			'{sku}'      => $product->get_sku(),
			'{aciklama}' => trim( wp_strip_all_tags( $product->get_short_description() ) ),
			'{site}'     => get_bloginfo( 'name' ),
		);
		$q = trim( strtr( (string) $tpl, $repl ) );
		return (string) apply_filters( 'vst_ask_ai_prompt', $q, $product, $tpl );
	}

	/** Her AI aracının GERÇEK marka logosu (satır içi SVG, tema-bağımsız). currentColor ile marka rengine boyanır. */
	private function logo( $key ) {
		switch ( $key ) {
			case 'chatgpt': // OpenAI logomark
				return '<svg class="vst-ai-logo" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zM13.2599 22.43a4.4757 4.4757 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zM3.6 18.3049a4.4708 4.4708 0 0 1-.5346-3.0137l.1419.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.14-1.6453zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997z"/></svg>';
			case 'claude': // Anthropic/Claude sunburst (12 ışın)
				$rays = '';
				for ( $a = 0; $a < 360; $a += 30 ) {
					$rays .= '<line x1="12" y1="3.2" x2="12" y2="8.4" transform="rotate(' . $a . ' 12 12)"/>';
				}
				return '<svg class="vst-ai-logo" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true">' . $rays . '</svg>';
			case 'perplexity': // Perplexity geometrik markı
				return '<svg class="vst-ai-logo" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M19.785 0v7.272L22.5 9.475M1.5 9.475l2.715-2.203V0M12 3.727v16.512M2.715 7.272l9.285 6.475 9.285-6.475M2.717 16.732L12 10.257l9.283 6.475M1.5 9.475v5.05l2.715 2.203M22.5 9.475v5.05l-2.715 2.203M4.215 7.272v9.46M19.785 16.732v-9.46"/></svg>';
			case 'gemini': // Google Gemini spark (gradyan)
				return '<svg class="vst-ai-logo" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><defs><linearGradient id="vstGem" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse"><stop stop-color="#4285F4"/><stop offset=".5" stop-color="#9B72CB"/><stop offset="1" stop-color="#D96570"/></linearGradient></defs><path fill="url(#vstGem)" d="M12 24A14.304 14.304 0 0 0 0 12 14.304 14.304 0 0 0 12 0a14.304 14.304 0 0 0 12 12 14.304 14.304 0 0 0-12 12"/></svg>';
		}
		return '';
	}

	/** Verilen ürün için AI-sor bloğunu döndür (HTML) — TEK SATIR + gerçek marka logoları. */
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
		// ChatGPT/Claude/Perplexity `?q=` ile hazır soru kabul eder; Gemini etmez → JS ile panoya kopyalayıp açarız.
		$all = array(
			'chatgpt'    => array( 'ChatGPT', 'https://chatgpt.com/?q=' . $enc ),
			'claude'     => array( 'Claude', 'https://claude.ai/new?q=' . $enc ),
			'perplexity' => array( 'Perplexity', 'https://www.perplexity.ai/search?q=' . $enc ),
			'gemini'     => array( 'Gemini', 'https://gemini.google.com/app' ),
		);
		$spark = '<span class="vst-ai-spark"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 2l1.9 4.6L18.5 8l-4.6 1.9L12 14.5l-1.9-4.6L5.5 8l4.6-1.4L12 2zm6 10l1 2.4 2.4 1-2.4 1L18 19l-1-2.6-2.4-1 2.4-1L18 12zM6 14l.8 2 2 .8-2 .8L6 20l-.8-2.4-2-.8 2-.8L6 14z"/></svg></span>';
		ob_start();
		echo '<div class="vst-ai-ask">';
		echo '<span class="vst-ai-label">' . $spark . esc_html( $c['heading'] ) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput -- $spark statik güvenli SVG.
		echo '<div class="vst-ai-btns">';
		foreach ( $c['tools'] as $key ) {
			if ( ! isset( $all[ $key ] ) ) {
				continue;
			}
			$t    = $all[ $key ];
			$copy = 'gemini' === $key ? ' data-vst-ai-copy="' . esc_attr( $q ) . '"' : '';
			echo '<a class="vst-ai-btn vst-ai-btn--' . esc_attr( $key ) . '" href="' . esc_url( $t[1] ) . '" target="_blank" rel="noopener nofollow"' . $copy . '>' . $this->logo( $key ) . '<span>' . esc_html( $t[0] ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput -- logo() statik güvenli SVG; ad esc_html'li.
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
		$css = '.vst-ai-ask{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin:16px 0;padding:11px 14px;border:1px solid #e5e7eb;border-radius:14px;background:#fff}'
			. '.vst-ai-label{display:flex;align-items:center;gap:8px;font-weight:700;font-size:14px;color:#111827;margin:0}'
			. '.vst-ai-spark{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:8px;background:#6d5efc;color:#fff;flex:0 0 auto}'
			. '.vst-ai-btns{display:flex;flex-wrap:wrap;gap:8px;margin-left:auto}'
			. '.vst-ai-btn{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:10px;border:1px solid #e5e7eb;background:#fff;'
			. 'text-decoration:none;color:#111827;font-weight:600;font-size:13px;line-height:1;transition:border-color .15s,box-shadow .15s,transform .05s}'
			. '.vst-ai-btn:hover{box-shadow:0 4px 12px rgba(16,24,40,.10);transform:translateY(-1px);color:#111827}'
			. '.vst-ai-logo{flex:0 0 auto;display:block}'
			. '.vst-ai-btn--chatgpt .vst-ai-logo{color:#10a37f}.vst-ai-btn--claude .vst-ai-logo{color:#d97757}.vst-ai-btn--perplexity .vst-ai-logo{color:#20808d}'
			. '.vst-ai-btn--chatgpt:hover{border-color:#10a37f}.vst-ai-btn--claude:hover{border-color:#d97757}'
			. '.vst-ai-btn--perplexity:hover{border-color:#20808d}.vst-ai-btn--gemini:hover{border-color:#4285f4}'
			. '@media(max-width:600px){.vst-ai-btns{margin-left:0;width:100%}}';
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
