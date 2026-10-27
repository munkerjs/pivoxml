<?php
/**
 * "Yetkili Satıcı" kartı — TEMA BAĞIMSIZ (eklentide). Marka-bazlı: ürünün markası, pivoxml'den
 * push edilen yetkili-marka listesiyle (vst_settings['authorized_sellers']) eşleşirse ürün detayında
 * "Yetkili Satıcı" kartı basılır; belge yüklüyse tıklandığında popup'ta görüntülenir.
 *
 * VERİ (marka→belge) pivoxml MERKEZÎ yönetilir → her siteye `authorized_sellers` olarak push edilir.
 * GÖRÜNÜM (göster/otomatik/belge/başlık) site-bazlıdır → `authorized_seller` (SaaS Tasarım tabı) veya
 * bu sitenin Velocity > Ürün Araçları panelinden. Ask-AI ile aynı desen: shortcode + otomatik ekleme.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Authorized_Seller
 */
class VST_Authorized_Seller {

	public function hooks() {
		add_shortcode( 'velocity_yetkili_satici', array( $this, 'shortcode' ) );
		add_shortcode( 'vst_yetkili_satici', array( $this, 'shortcode' ) ); // takma ad
		add_action( 'wp_enqueue_scripts', array( $this, 'assets' ) );
		// Ürün özet alanına otomatik ekle — Ask-AI'dan (35) hemen sonra (36).
		add_action( 'woocommerce_single_product_summary', array( $this, 'auto_render' ), 36 );
	}

	/** vst_settings['authorized_seller'] görünüm yapılandırması (varsayılanlarla). */
	private function conf() {
		$s = get_option( 'vst_settings', array() );
		$a = ( is_array( $s ) && isset( $s['authorized_seller'] ) && is_array( $s['authorized_seller'] ) ) ? $s['authorized_seller'] : array();
		return array(
			'enabled'   => ! isset( $a['enabled'] ) || ! empty( $a['enabled'] ),
			'auto'      => ! isset( $a['auto'] ) || ! empty( $a['auto'] ),
			'show_doc'  => ! isset( $a['show_doc'] ) || ! empty( $a['show_doc'] ),
			'heading'   => ( isset( $a['heading'] ) && '' !== trim( (string) $a['heading'] ) ) ? (string) $a['heading'] : __( 'Yetkili Satıcı', 'velocity-storefront' ),
			'doc_label' => ( isset( $a['doc_label'] ) && '' !== trim( (string) $a['doc_label'] ) ) ? (string) $a['doc_label'] : __( 'Yetki belgesini görüntüle', 'velocity-storefront' ),
		);
	}

	/** pivoxml'den push edilen yetkili-marka listesi (vst_settings['authorized_sellers']). */
	private function sellers() {
		$s = get_option( 'vst_settings', array() );
		return ( is_array( $s ) && isset( $s['authorized_sellers'] ) && is_array( $s['authorized_sellers'] ) ) ? $s['authorized_sellers'] : array();
	}

	/** Ürünün markası (VST_Merchant::brand ile aynı öncelik; kopya — bağımlılık kurmadan). */
	private function product_brand( $product ) {
		foreach ( array( 'product_brand', 'pwb-brand', 'yith_product_brand', 'pa_marka', 'pa_brand' ) as $taxonomy ) {
			if ( ! taxonomy_exists( $taxonomy ) ) {
				continue;
			}
			$terms = get_the_terms( $product->get_id(), $taxonomy );
			if ( $terms && ! is_wp_error( $terms ) ) {
				$first = reset( $terms );
				if ( $first && '' !== $first->name ) {
					return $first->name;
				}
			}
		}
		foreach ( array( 'marka', 'brand', 'Marka', 'Brand' ) as $attr ) {
			$val = $product->get_attribute( $attr );
			if ( is_string( $val ) && '' !== trim( $val ) ) {
				$parts = explode( ',', $val );
				return trim( $parts[0] );
			}
		}
		foreach ( array( '_vst_brand', '_brand' ) as $key ) {
			$v = $product->get_meta( $key );
			if ( is_scalar( $v ) && '' !== trim( (string) $v ) ) {
				return trim( (string) $v );
			}
		}
		return '';
	}

	/** Küçük-harf normalize (marka eşleştirmesi için). */
	private function norm( $s ) {
		$s = trim( (string) $s );
		return function_exists( 'mb_strtolower' ) ? mb_strtolower( $s, 'UTF-8' ) : strtolower( $s );
	}

	/** Ürünün markasına karşılık gelen AKTİF yetkili-satıcı satırı (yoksa null). */
	private function find_row( $product ) {
		$brand = $this->product_brand( $product );
		if ( '' === $brand ) {
			return null;
		}
		$key = $this->norm( $brand );
		foreach ( $this->sellers() as $row ) {
			if ( ! is_array( $row ) || empty( $row['enabled'] ) ) {
				continue;
			}
			$rb = isset( $row['brand'] ) ? (string) $row['brand'] : '';
			if ( '' !== $rb && $this->norm( $rb ) === $key ) {
				return $row;
			}
		}
		return null;
	}

	/** Verilen ürün için Yetkili Satıcı kartını (varsa belge popup'ıyla) döndür. */
	public function render_for( $product ) {
		if ( ! $product instanceof WC_Product ) {
			return '';
		}
		$c = $this->conf();
		if ( ! $c['enabled'] ) {
			return '';
		}
		$row = $this->find_row( $product );
		if ( ! $row ) {
			return '';
		}
		// Google Merchant "yanlış beyan": yetkili satıcılık BELGESİZ beyan edilmez; muadil (üçüncü taraf) üründe OEM
		// markasının yetkili satıcısı izlenimi verilmez (ör. muadil toner + "HP Yetkili Satıcı" = marka ilişkisi iması).
		if ( '' === trim( (string) ( $row['doc_url'] ?? '' ) ) ) {
			return '';
		}
		if ( class_exists( 'VST_Merchant_Policy' ) && VST_Merchant_Policy::is_compatible( $product->get_name() ) ) {
			return '';
		}

		$brand = trim( (string) $row['brand'] );
		$site  = (string) get_bloginfo( 'name' );

		$text = isset( $row['text'] ) ? trim( (string) $row['text'] ) : '';
		if ( '' === $text ) {
			/* translators: 1: mağaza adı, 2: marka adı. */
			$text = sprintf(
				__( '%1$s, %2$s markasının yetkili satıcısıdır. Yetki belgesini aşağıdan görüntüleyebilirsiniz.', 'velocity-storefront' ),
				$site,
				$brand
			);
		} else {
			$text = strtr( $text, array( '{marka}' => $brand, '{site}' => $site ) );
		}

		$doc      = isset( $row['doc_url'] ) ? esc_url_raw( trim( (string) $row['doc_url'] ) ) : '';
		$show_doc = $c['show_doc'] && '' !== $doc;
		$doc_ttl  = ( isset( $row['doc_title'] ) && '' !== trim( (string) $row['doc_title'] ) ) ? trim( (string) $row['doc_title'] ) : $c['doc_label'];
		// Kart başına ayrı modal id → aynı sayfada 2+ kart (ör. shortcode id=…) olduğunda tıklanan kartın belgesi açılır.
		$modal_id = 'vst-auth-doc-' . $product->get_id();

		$shield = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l7.5 3v5.2c0 4.6-3.2 8.4-7.5 9.8-4.3-1.4-7.5-5.2-7.5-9.8V5.5l7.5-3z"/><path d="M8.6 12.2l2.3 2.3 4.5-4.7"/></svg>';

		ob_start();
		echo '<div class="vst-auth">';
		echo '<span class="vst-auth-ico">' . $shield . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput -- $shield statik güvenli SVG.
		echo '<div class="vst-auth-body">';
		echo '<div class="vst-auth-title">' . esc_html( $c['heading'] ) . '</div>';
		echo '<p class="vst-auth-text">' . esc_html( $text ) . '</p>';
		if ( $show_doc ) {
			echo '<a class="vst-auth-doc" href="' . esc_url( $doc ) . '" target="_blank" rel="noopener" data-vst-auth-open="#' . esc_attr( $modal_id ) . '">'
				. '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>'
				. '<span>' . esc_html( $c['doc_label'] ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput -- SVG statik; metin esc_html'li.
		}
		echo '</div></div>';

		if ( $show_doc ) {
			echo '<div class="vst-auth-modal" id="' . esc_attr( $modal_id ) . '" hidden><div class="vst-auth-backdrop" data-vst-auth-close></div>';
			echo '<div class="vst-auth-box" role="dialog" aria-modal="true">';
			echo '<div class="vst-auth-head"><span>' . esc_html( $doc_ttl ) . '</span>';
			echo '<a class="vst-auth-ext" href="' . esc_url( $doc ) . '" target="_blank" rel="noopener">' . esc_html__( 'Yeni sekmede aç', 'velocity-storefront' ) . '</a>';
			echo '<button type="button" class="vst-auth-close" data-vst-auth-close aria-label="' . esc_attr__( 'Kapat', 'velocity-storefront' ) . '">&times;</button></div>';
			echo '<div class="vst-auth-frame"><iframe title="' . esc_attr( $doc_ttl ) . '" src="about:blank" data-src="' . esc_url( $doc ) . '"></iframe></div>';
			echo '</div></div>';
		}

		return (string) ob_get_clean();
	}

	/** Shortcode: [velocity_yetkili_satici id="123"] — id verilmezse geçerli/queried ürün. */
	public function shortcode( $atts ) {
		$atts    = shortcode_atts( array( 'id' => 0 ), $atts, 'velocity_yetkili_satici' );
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

	/** Ürün sayfası otomatik ekleme. */
	public function auto_render() {
		$c = $this->conf();
		if ( ! $c['enabled'] || ! $c['auto'] ) {
			return;
		}
		global $product;
		if ( $product instanceof WC_Product ) {
			echo $this->render_for( $product ); // phpcs:ignore WordPress.Security.EscapeOutput -- render_for zaten kaçışlı.
		}
	}

	/** Tema-bağımsız stil + belge popup JS (satır içi; harici dosya yok). Yalnız frontend. */
	public function assets() {
		if ( is_admin() ) {
			return;
		}
		$css = '.vst-auth{display:flex;gap:14px;align-items:flex-start;margin:16px 0;padding:15px 17px;border:1px solid #f0dd8a;border-radius:14px;background:#fdf3bf}'
			. '.vst-auth-ico{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;background:#fff;color:#0f9d58;box-shadow:0 1px 2px rgba(0,0,0,.06)}'
			. '.vst-auth-body{min-width:0}'
			. '.vst-auth-title{font-weight:800;font-size:15px;color:#4a3b12;margin:0 0 3px}'
			. '.vst-auth-text{margin:0;font-size:13.5px;line-height:1.5;color:#5b4c1e}'
			. '.vst-auth-doc{display:inline-flex;align-items:center;gap:6px;margin-top:9px;font-size:13px;font-weight:700;color:#7a5c12;text-decoration:none;border-bottom:1px solid rgba(122,92,18,.4)}'
			. '.vst-auth-doc:hover{color:#4a3b12}'
			. '.vst-auth-modal{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px}'
			. '.vst-auth-modal[hidden]{display:none}'
			. '.vst-auth-backdrop{position:absolute;inset:0;background:rgba(15,23,42,.55)}'
			. '.vst-auth-box{position:relative;display:flex;flex-direction:column;width:min(880px,96vw);height:min(86vh,900px);background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.35)}'
			. '.vst-auth-head{display:flex;align-items:center;gap:12px;padding:11px 14px;border-bottom:1px solid #eee;font-weight:700;font-size:14px;color:#111827}'
			. '.vst-auth-ext{margin-left:auto;font-size:12.5px;font-weight:600;color:#2563eb;text-decoration:none}'
			. '.vst-auth-close{border:0;background:transparent;font-size:26px;line-height:1;cursor:pointer;color:#6b7280;padding:0 2px}'
			. '.vst-auth-frame{flex:1;min-height:0;background:#f3f4f6}'
			. '.vst-auth-frame iframe{width:100%;height:100%;border:0;display:block}'
			. 'body.vst-auth-lock{overflow:hidden}'
			. '@media(max-width:600px){.vst-auth{gap:11px;padding:13px 14px}.vst-auth-ico{width:36px;height:36px}}';
		wp_register_style( 'vst-authorized-seller', false, array(), VST_VERSION );
		wp_enqueue_style( 'vst-authorized-seller' );
		wp_add_inline_style( 'vst-authorized-seller', $css );

		$js = '(function(){'
			. 'function op(m){if(m.parentNode!==document.body){document.body.appendChild(m);}var f=m.querySelector("iframe");if(f&&f.getAttribute("src")!==f.getAttribute("data-src")){f.setAttribute("src",f.getAttribute("data-src"));}m.hidden=false;document.body.classList.add("vst-auth-lock");}'
			. 'function cl(m){m.hidden=true;document.body.classList.remove("vst-auth-lock");}'
			. 'document.addEventListener("click",function(e){'
			. 'var o=e.target.closest?e.target.closest("[data-vst-auth-open]"):null;'
			. 'if(o){e.preventDefault();var sel=o.getAttribute("data-vst-auth-open");var m=sel?document.querySelector(sel):document.querySelector(".vst-auth-modal");if(m){op(m);}return;}'
			. 'var c=e.target.closest?e.target.closest("[data-vst-auth-close]"):null;'
			. 'if(c){e.preventDefault();var m2=c.closest(".vst-auth-modal");if(m2){cl(m2);}}'
			. '});'
			. 'document.addEventListener("keydown",function(e){if(e.key==="Escape"){var ms=document.querySelectorAll(".vst-auth-modal");for(var i=0;i<ms.length;i++){if(!ms[i].hidden){cl(ms[i]);}}}});'
			. '})();';
		wp_register_script( 'vst-authorized-seller', false, array(), VST_VERSION, true );
		wp_enqueue_script( 'vst-authorized-seller' );
		wp_add_inline_script( 'vst-authorized-seller', $js );
	}
}
