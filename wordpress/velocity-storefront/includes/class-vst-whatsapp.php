<?php
/**
 * WhatsApp Destek Hattı — TEMA BAĞIMSIZ. Yüzen buton (wp_footer) + `[velocity_whatsapp]` shortcode.
 * Numara/mesaj/aç-kapa pivoxml Tasarım tabından push edilir (vst_settings['whatsapp']). wa.me linki üretir.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Whatsapp
 */
class VST_Whatsapp {

	public function hooks() {
		add_shortcode( 'velocity_whatsapp', array( $this, 'shortcode' ) );
		add_shortcode( 'vst_whatsapp', array( $this, 'shortcode' ) ); // takma ad
		add_shortcode( 'velocity_whatsapp_card', array( $this, 'card_shortcode' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'assets' ) );
		add_action( 'wp_footer', array( $this, 'floating' ) );
		// Ürün detayında yeşil "WhatsApp ile Soru Sor" kartı (Yetkili Satıcı ile aynı yer/mantık) — @38.
		add_action( 'woocommerce_single_product_summary', array( $this, 'auto_card' ), 38 );
	}

	/** vst_settings['whatsapp'] (varsayılanlarla). */
	private function conf() {
		$s = get_option( 'vst_settings', array() );
		$w = ( is_array( $s ) && isset( $s['whatsapp'] ) && is_array( $s['whatsapp'] ) ) ? $s['whatsapp'] : array();
		return array(
			'enabled'     => ! empty( $w['enabled'] ),
			'number'      => isset( $w['number'] ) ? (string) $w['number'] : '',
			'message'     => ( isset( $w['message'] ) && '' !== trim( (string) $w['message'] ) ) ? (string) $w['message'] : __( 'Merhaba, bilgi almak istiyorum.', 'velocity-storefront' ),
			'float'       => ! empty( $w['float'] ),
			'label'       => ( isset( $w['label'] ) && '' !== trim( (string) $w['label'] ) ) ? (string) $w['label'] : __( 'WhatsApp Destek', 'velocity-storefront' ),
			'card'        => ! empty( $w['card'] ),
			'cardHeading' => ( isset( $w['cardHeading'] ) && '' !== trim( (string) $w['cardHeading'] ) ) ? (string) $w['cardHeading'] : __( 'WhatsApp ile Soru Sor', 'velocity-storefront' ),
			'cardText'    => ( isset( $w['cardText'] ) && '' !== trim( (string) $w['cardText'] ) ) ? (string) $w['cardText'] : __( 'Bu üründe WhatsApp ile sipariş aktif. Ürün hakkında soru sorabilir, sipariş süreçlerini görüşebilirsiniz. Lütfen bize yazmak için buraya tıklayın.', 'velocity-storefront' ),
		);
	}

	/** Numarayı uluslararası biçime getir (yalnız rakam; 0/5 başlıyorsa +90 önekle). */
	private function normalize( $raw ) {
		$d = preg_replace( '/\D/', '', (string) $raw );
		if ( '' === $d ) {
			return '';
		}
		if ( 0 === strpos( $d, '90' ) ) {
			return $d;
		}
		if ( 0 === strpos( $d, '0' ) ) {
			return '90' . substr( $d, 1 );
		}
		if ( 10 === strlen( $d ) && 0 === strpos( $d, '5' ) ) {
			return '90' . $d;
		}
		return $d;
	}

	/** wa.me linki (numara yoksa ''). */
	private function link() {
		$c   = $this->conf();
		$num = $this->normalize( $c['number'] );
		if ( '' === $num ) {
			return '';
		}
		return 'https://wa.me/' . $num . '?text=' . rawurlencode( $c['message'] );
	}

	/** WhatsApp marka logosu (satır içi SVG). */
	private function icon() {
		return '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.002-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>';
	}

	/** Satır içi buton (shortcode). */
	public function render_for( $args = array() ) {
		$c = $this->conf();
		if ( ! $c['enabled'] ) {
			return '';
		}
		$link = $this->link();
		if ( '' === $link ) {
			return '';
		}
		$label = ( isset( $args['label'] ) && '' !== $args['label'] ) ? (string) $args['label'] : $c['label'];
		return '<a class="vst-wa-btn" href="' . esc_url( $link ) . '" target="_blank" rel="noopener nofollow">' . $this->icon() . '<span>' . esc_html( $label ) . '</span></a>'; // phpcs:ignore WordPress.Security.EscapeOutput -- icon() statik güvenli SVG; label esc_html'li.
	}

	/** [velocity_whatsapp label="..."]. */
	public function shortcode( $atts ) {
		$atts = shortcode_atts( array( 'label' => '' ), $atts, 'velocity_whatsapp' );
		return $this->render_for( array( 'label' => sanitize_text_field( (string) $atts['label'] ) ) );
	}

	/** Yüzen (fixed) WhatsApp butonu — footer'a basılır. */
	public function floating() {
		$c = $this->conf();
		if ( ! $c['enabled'] || ! $c['float'] ) {
			return;
		}
		$link = $this->link();
		if ( '' === $link ) {
			return;
		}
		echo '<a class="vst-wa-float" href="' . esc_url( $link ) . '" target="_blank" rel="noopener nofollow" aria-label="' . esc_attr( $c['label'] ) . '">' . $this->icon() . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput -- icon() statik güvenli SVG.
	}

	/** Ürün detayı yeşil WhatsApp kartı (tüm kart tıklanınca WhatsApp açılır). */
	public function render_card() {
		$c = $this->conf();
		if ( ! $c['enabled'] ) {
			return '';
		}
		$link = $this->link();
		if ( '' === $link ) {
			return '';
		}
		return '<a class="vst-wa-card" href="' . esc_url( $link ) . '" target="_blank" rel="noopener nofollow">'
			. '<span class="vst-wa-card-ico">' . $this->icon() . '</span>' // phpcs:ignore WordPress.Security.EscapeOutput -- icon() statik güvenli SVG.
			. '<span class="vst-wa-card-body"><span class="vst-wa-card-title">' . esc_html( $c['cardHeading'] ) . '</span>'
			. '<span class="vst-wa-card-text">' . esc_html( $c['cardText'] ) . '</span></span></a>';
	}

	/** Ürün sayfası otomatik kart. */
	public function auto_card() {
		$c = $this->conf();
		if ( ! $c['enabled'] || ! $c['card'] ) {
			return;
		}
		echo $this->render_card(); // phpcs:ignore WordPress.Security.EscapeOutput -- render_card zaten kaçışlı.
	}

	/** [velocity_whatsapp_card] — istediğin yere WhatsApp kartı. */
	public function card_shortcode() {
		return $this->render_card();
	}

	/** Tema-bağımsız stil (satır içi; harici dosya yok). */
	public function assets() {
		if ( is_admin() ) {
			return;
		}
		$css = '.vst-wa-btn{display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:10px;background:#25d366;color:#fff!important;font-weight:700;font-size:14px;line-height:1;text-decoration:none;border:0}'
			. '.vst-wa-btn:hover{background:#1ebe5d;color:#fff!important}'
			. '.vst-wa-float{position:fixed;right:18px;bottom:18px;z-index:2147482000;display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:#25d366;color:#fff!important;box-shadow:0 6px 18px rgba(0,0,0,.28);text-decoration:none}'
			. '.vst-wa-float:hover{background:#1ebe5d}'
			. '.vst-wa-float svg{width:28px;height:28px}'
			. '@media(max-width:768px){.vst-wa-float{bottom:76px}}'
			// Ürün detayı yeşil WhatsApp kartı (görseldeki gibi).
			. '.vst-wa-card{display:flex;gap:15px;align-items:center;margin:16px 0;padding:15px 18px;border-radius:14px;background:#e7f6ea;border:1px solid #cfe9d5;text-decoration:none}'
			. '.vst-wa-card:hover{background:#ddf1e2}'
			. '.vst-wa-card-ico{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:50%;background:#25d366;color:#fff}'
			. '.vst-wa-card-ico svg{width:30px;height:30px}'
			. '.vst-wa-card-body{display:flex;flex-direction:column;gap:3px;min-width:0}'
			. '.vst-wa-card-title{font-weight:800;font-size:16px;color:#14532d}'
			. '.vst-wa-card-text{font-size:13.5px;line-height:1.5;color:#3f6e4b}'
			. '@media(max-width:600px){.vst-wa-card{gap:12px;padding:13px 14px}.vst-wa-card-ico{width:44px;height:44px}.vst-wa-card-ico svg{width:26px;height:26px}}';
		wp_register_style( 'vst-whatsapp', false, array(), VST_VERSION );
		wp_enqueue_style( 'vst-whatsapp' );
		wp_add_inline_style( 'vst-whatsapp', $css );
	}
}
