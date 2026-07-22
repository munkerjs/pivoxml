<?php
/**
 * Özel "Velocity" footer — çok sütunlu (Popüler Ürünler / Kategoriler / Hızlı Erişim / Sözleşmeler /
 * İletişim Bilgileri) + alt bar (telif + logo + ödeme rozetleri). Tema footer'ının yerine geçer.
 *
 * Veri: `vst_footer` option (SaaS sihirbazından beslenir) + WooCommerce mağaza ayarları fallback.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Footer
 */
class VST_Footer {

	const OPTION = 'vst_footer';

	public function hooks() {
		add_filter( 'body_class', array( $this, 'body_class' ) );
		add_action( 'wp_footer', array( $this, 'render' ), 5 );
	}

	public function config() {
		$data = get_option( self::OPTION, array() );
		if ( ! is_array( $data ) ) {
			$data = array();
		}
		return wp_parse_args(
			$data,
			array(
				'enabled'   => true,
				'about'     => get_bloginfo( 'description' ),
				'address'   => get_option( 'woocommerce_store_address', '' ),
				'phones'    => array(),
				'email'     => get_option( 'admin_email' ),
				'hours'     => __( 'Çalışma Saatlerimiz Pazartesi – Cuma 09:00 – 18:00, Cumartesi 09:00 – 14:00 arasındadır.', 'velocity-storefront' ),
				'copyright' => sprintf( '© %s – %s. %s', gmdate( 'Y' ), get_bloginfo( 'name' ), __( 'Tüm Hakları Saklıdır.', 'velocity-storefront' ) ),
				'social'    => array(),
				'payments'  => array( 'paytr', 'mastercard', 'visa', 'amex', 'troy' ),
			)
		);
	}

	private function enabled() {
		// Velocity TEMASI aktifse footer'ı tema render eder.
		if ( function_exists( 'vt_footer' ) ) {
			return false;
		}
		$c = $this->config();
		return ! empty( $c['enabled'] );
	}

	public function body_class( $classes ) {
		if ( $this->enabled() ) {
			$classes[] = 'vst-has-footer';
		}
		return $classes;
	}

	/* ------------------------------------------------------------------ render */

	public function render() {
		if ( ! $this->enabled() || is_admin() ) {
			return;
		}
		$c = $this->config();

		echo '<footer class="vst-footer">';
		echo '<div class="vst-footer-cols"><div class="vst-footer-wrap">';

		echo $this->col_products();   // phpcs:ignore WordPress.Security.EscapeOutput
		echo $this->col_categories(); // phpcs:ignore WordPress.Security.EscapeOutput
		echo $this->col_quick();      // phpcs:ignore WordPress.Security.EscapeOutput
		echo $this->col_policies();   // phpcs:ignore WordPress.Security.EscapeOutput
		echo $this->col_contact( $c ); // phpcs:ignore WordPress.Security.EscapeOutput

		echo '</div></div>';

		// Alt bar: telif + logo + ödeme
		echo '<div class="vst-footer-bar"><div class="vst-footer-wrap">';
		echo '<div class="vst-footer-copy">' . esc_html( $c['copyright'] ) . '</div>';
		echo '<div class="vst-footer-logo">';
		if ( has_custom_logo() ) {
			echo wp_kses_post( wp_get_attachment_image( get_theme_mod( 'custom_logo' ), 'medium' ) );
		} else {
			echo '<span>' . esc_html( get_bloginfo( 'name' ) ) . '</span>';
		}
		echo '</div>';
		echo '<div class="vst-footer-pay">' . $this->payments( $c['payments'] ) . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput -- payments() esc_* ile üretir
		echo '</div></div>';

		echo '</footer>';
	}

	private function heading( $t ) {
		return '<h4 class="vst-footer-h">' . esc_html( $t ) . '</h4>';
	}

	private function link_list( $items ) {
		$out = '<ul class="vst-footer-links">';
		foreach ( $items as $label => $url ) {
			if ( '' === $url ) {
				continue;
			}
			$out .= '<li><a href="' . esc_url( $url ) . '">' . esc_html( $label ) . '</a></li>';
		}
		$out .= '</ul>';
		return $out;
	}

	/** Sayfa slug'ından link (yoksa boş). */
	private function page( $slug ) {
		$p = get_page_by_path( $slug, OBJECT, 'page' );
		return $p ? get_permalink( $p ) : '';
	}

	private function col_products() {
		$out = '<div class="vst-footer-col">' . $this->heading( __( 'POPÜLER ÜRÜNLER', 'velocity-storefront' ) );
		$items = array();
		if ( function_exists( 'wc_get_products' ) ) {
			$products = wc_get_products( array( 'limit' => 6, 'orderby' => 'popularity', 'order' => 'DESC', 'status' => 'publish' ) );
			foreach ( $products as $p ) {
				$items[ $p->get_name() ] = $p->get_permalink();
			}
		}
		$out .= $items ? $this->link_list( $items ) : '<p class="vst-footer-muted">—</p>';
		return $out . '</div>';
	}

	private function col_categories() {
		$out = '<div class="vst-footer-col">' . $this->heading( __( 'KATEGORİLER', 'velocity-storefront' ) );
		$items = array();
		if ( taxonomy_exists( 'product_cat' ) ) {
			$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false, 'number' => 6, 'parent' => 0 ) );
			if ( ! is_wp_error( $terms ) ) {
				foreach ( $terms as $t ) {
					$items[ $t->name ] = get_term_link( $t );
				}
			}
		}
		$out .= $items ? $this->link_list( $items ) : '<p class="vst-footer-muted">—</p>';
		return $out . '</div>';
	}

	private function col_quick() {
		$acct = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : '';
		$items = array(
			__( 'Hakkımızda', 'velocity-storefront' )         => $this->page( 'hakkimizda' ),
			__( 'İletişim', 'velocity-storefront' )           => $this->page( 'iletisim' ),
			__( 'Sipariş & Kargo Takip', 'velocity-storefront' ) => $acct,
			__( 'Yardım Dokümanı', 'velocity-storefront' )    => $this->page( 'yardim' ) ?: $this->page( 'iletisim' ),
		);
		return '<div class="vst-footer-col">' . $this->heading( __( 'HIZLI ERİŞİM', 'velocity-storefront' ) ) . $this->link_list( $items ) . '</div>';
	}

	private function col_policies() {
		$giz = $this->page( 'gizlilik-politikasi' );
		$items = array(
			__( 'Mesafeli Satış Sözleşmesi', 'velocity-storefront' ) => $this->page( 'mesafeli-satis-sozlesmesi' ),
			__( 'İptal ve İade Koşulları', 'velocity-storefront' )   => $this->page( 'iade-ve-iptal-kosullari' ),
			__( 'Çerez Politikası', 'velocity-storefront' )          => $this->page( 'cerez-politikasi' ) ?: $giz,
			__( 'Gizlilik Politikası', 'velocity-storefront' )       => $giz,
			__( 'Ödeme ve Teslimat', 'velocity-storefront' )         => $this->page( 'odeme-ve-teslimat' ) ?: $this->page( 'on-bilgilendirme' ),
			__( 'Kişisel Verilerin Korunması', 'velocity-storefront' ) => $giz,
		);
		return '<div class="vst-footer-col">' . $this->heading( __( 'SÖZLEŞME VE POLİTİKALAR', 'velocity-storefront' ) ) . $this->link_list( $items ) . '</div>';
	}

	private function col_contact( $c ) {
		$out = '<div class="vst-footer-col vst-footer-contact">' . $this->heading( __( 'İletişim Bilgileri', 'velocity-storefront' ) );
		if ( ! empty( $c['address'] ) ) {
			$out .= '<p class="vst-ct">' . $this->ic( 'pin' ) . '<span>' . esc_html( $c['address'] ) . '</span></p>';
		}
		foreach ( (array) $c['phones'] as $ph ) {
			$ph = trim( (string) $ph );
			if ( '' === $ph ) {
				continue;
			}
			$out .= '<p class="vst-ct">' . $this->ic( 'phone' ) . '<a href="tel:' . esc_attr( preg_replace( '/\s+/', '', $ph ) ) . '">' . esc_html( $ph ) . '</a></p>';
		}
		if ( ! empty( $c['email'] ) ) {
			$out .= '<p class="vst-ct">' . $this->ic( 'mail' ) . '<a href="mailto:' . esc_attr( $c['email'] ) . '">' . esc_html( $c['email'] ) . '</a></p>';
		}
		if ( ! empty( $c['hours'] ) ) {
			$out .= '<p class="vst-ct">' . $this->ic( 'clock' ) . '<span>' . esc_html( $c['hours'] ) . '</span></p>';
		}
		// Sosyal
		if ( ! empty( $c['social'] ) && is_array( $c['social'] ) ) {
			$out .= '<div class="vst-footer-social">';
			foreach ( $c['social'] as $s ) {
				if ( empty( $s['url'] ) ) {
					continue;
				}
				$out .= '<a href="' . esc_url( $s['url'] ) . '" target="_blank" rel="noopener" aria-label="' . esc_attr( $s['type'] ?? '' ) . '">' . $this->ic( 'ext' ) . '</a>';
			}
			$out .= '</div>';
		}
		return $out . '</div>';
	}

	/**
	 * Ödeme rozetleri — `vst_settings.payment_badges` (görsel destekli) öncelikli; yoksa eski
	 * `vst_footer.payments` (string dizisi) yedeği. media_id varsa görsel, yoksa metin/CSS rozet.
	 *
	 * @param array $fallback Eski string anahtar dizisi (settings yoksa kullanılır).
	 */
	private function payments( $fallback ) {
		$labels = array(
			'paytr'      => 'PayTR',
			'iyzico'     => 'iyzico',
			'mastercard' => 'mastercard',
			'visa'       => 'VISA',
			'amex'       => 'AMEX',
			'troy'       => 'troy',
			'paypal'     => 'PayPal',
			'stripe'     => 'Stripe',
		);
		$out = '';
		foreach ( $this->payment_badges( $fallback ) as $key => $media_id ) {
			$key = sanitize_key( $key );
			if ( ! isset( $labels[ $key ] ) ) {
				continue;
			}
			if ( $media_id > 0 ) {
				$img = wp_get_attachment_image( $media_id, 'medium', false, array( 'class' => 'vst-pay-img', 'alt' => $labels[ $key ] ) );
				if ( $img ) {
					$out .= '<span class="vst-pay vst-pay--img vst-pay--' . esc_attr( $key ) . '">' . wp_kses_post( $img ) . '</span>';
					continue;
				}
			}
			$out .= '<span class="vst-pay vst-pay--' . esc_attr( $key ) . '">' . esc_html( $labels[ $key ] ) . '</span>';
		}
		return $out;
	}

	/**
	 * Render edilecek rozetleri {key => media_id} olarak döndür.
	 * `vst_settings.payment_badges` varsa yalnız açık olanları; yoksa eski string dizisini kullan.
	 *
	 * @param array $fallback Eski string anahtar dizisi.
	 * @return array<string,int>
	 */
	private function payment_badges( $fallback ) {
		$plugin = class_exists( 'VST_Plugin' ) ? VST_Plugin::instance() : null;
		if ( $plugin && ! empty( $plugin->settings ) && method_exists( $plugin->settings, 'payment_badges' ) ) {
			$out = array();
			foreach ( $plugin->settings->payment_badges() as $b ) {
				if ( ! empty( $b['enabled'] ) && ! empty( $b['key'] ) ) {
					$out[ sanitize_key( $b['key'] ) ] = isset( $b['media_id'] ) ? (int) $b['media_id'] : 0;
				}
			}
			return $out;
		}
		// Yedek: eski vst_footer.payments (string dizisi), görsel yok.
		$out = array();
		foreach ( (array) $fallback as $k ) {
			$k = sanitize_key( $k );
			if ( '' !== $k ) {
				$out[ $k ] = 0;
			}
		}
		return $out;
	}

	private function ic( $name ) {
		$s = array(
			'pin'   => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
			'phone' => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.6a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.5-1.2a2 2 0 0 1 2.1-.4c.8.3 1.7.6 2.6.7a2 2 0 0 1 1.7 2z"/></svg>',
			'mail'  => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
			'clock' => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
			'ext'   => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/></svg>',
		);
		return isset( $s[ $name ] ) ? $s[ $name ] : '';
	}
}
