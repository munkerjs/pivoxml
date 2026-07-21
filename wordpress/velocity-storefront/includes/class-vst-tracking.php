<?php
/**
 * Sipariş Takip sayfası — `[velocity_order_tracking]` shortcode'u.
 *
 * İki sütunlu bir kabuk çizer:
 *   SOL  : siparişin GERÇEK durumuna bağlı dikey adım çizelgesi (timeline) + kargo takip butonu.
 *   SAĞ  : WooCommerce'in KENDİ `[woocommerce_order_tracking]` shortcode'u (form + doğrulama + sonuç).
 *
 * NEDEN do_shortcode('[woocommerce_order_tracking]'), `wc_get_template('order/form-tracking.php')` DEĞİL:
 *   form-tracking.php YALNIZCA formun HTML'ini basar; POST'u işleyen mantık
 *   (nonce doğrulama, sipariş no + fatura e-postası eşleştirmesi, hata bildirimleri, sonuç şablonu)
 *   WC_Shortcode_Order_Tracking::output() içindedir. Sadece şablonu bassaydık o doğrulamayı
 *   BİZ yeniden yazmak zorunda kalırdık — brief'in yasakladığı şey tam olarak bu.
 *   Shortcode'u çağırınca güvenlik + i18n + hata metinleri + sonuç şablonu bedava gelir.
 *
 * SİPARİŞE NASIL ULAŞIYORUZ (bypass YOK):
 *   Kendi sorgumuzu YAPMIYORUZ. WooCommerce sipariş no + e-posta eşleşmesini doğruladıktan SONRA
 *   `woocommerce_track_order` action'ını tetikler; siparişi yalnız oradan yakalarız. Eşleşme
 *   başarısızsa action hiç çalışmaz, biz de sipariş verisi görmeyiz.
 *   Kişisel veriyi (adres/telefon/kalemler) WooCommerce'in kendi şablonuna bırakırız; sol kartta
 *   yalnız sipariş numarası + statü adı gösterilir.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Tracking
 */
class VST_Tracking {

	const SHORTCODE = 'velocity_order_tracking';
	const HANDLE    = 'vst-tracking';

	/**
	 * WooCommerce'in doğruladığı sipariş (yalnız başarılı sorguda dolar).
	 *
	 * @var WC_Order|null
	 */
	private $order = null;

	public function hooks() {
		add_shortcode( self::SHORTCODE, array( $this, 'render' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'maybe_enqueue' ) );
	}

	/* ------------------------------------------------------------------ Statü → adım eşlemesi */

	/**
	 * Dikey çizelgenin adımları (sırayla). Açıklamalar müşteriye ne olduğunu anlatır.
	 *
	 * @return array<int,array<string,string>>
	 */
	private function steps() {
		return array(
			array(
				'key'   => 'received',
				'label' => __( 'Sipariş Alındı', 'velocity-storefront' ),
				'desc'  => __( 'Siparişiniz bize ulaştı, ödemeniz kontrol ediliyor.', 'velocity-storefront' ),
			),
			array(
				'key'   => 'preparing',
				'label' => __( 'Hazırlanıyor', 'velocity-storefront' ),
				'desc'  => __( 'Ürünleriniz kalite kontrolden geçiyor ve korunaklı şekilde paketleniyor.', 'velocity-storefront' ),
			),
			array(
				'key'   => 'shipped',
				'label' => __( 'Kargoya Verildi', 'velocity-storefront' ),
				'desc'  => __( 'Paketiniz kargo firmasına teslim edildi, dağıtım rotasında.', 'velocity-storefront' ),
			),
			array(
				'key'   => 'delivered',
				'label' => __( 'Teslim Edildi', 'velocity-storefront' ),
				'desc'  => __( 'Siparişiniz adresinize ulaştı. Afiyet olsun!', 'velocity-storefront' ),
			),
		);
	}

	/**
	 * Sipariş statüsü (wc- öneki OLMADAN) → adım indeksi.
	 * `vst-production` ve `vst-shipped` bu eklentinin VST_Order_Statuses::builtin_statuses()
	 * içinde tanımladığı özel statülerdir.
	 *
	 * @return array<string,int>
	 */
	private function status_steps() {
		return array(
			'checkout-draft' => 0,
			'pending'        => 0,
			'on-hold'        => 0,
			'processing'     => 1,
			'vst-production' => 1,
			'vst-shipped'    => 2,
			'completed'      => 3,
		);
	}

	/**
	 * Akışı durduran statüler (iptal/iade/başarısız) → müşteriye gösterilecek açıklama.
	 * Başlık metni WooCommerce'in kendi statü adından gelir (çeviri/özelleştirmeye saygılı).
	 *
	 * @return array<string,string>
	 */
	private function halted_statuses() {
		return array(
			'cancelled' => __( 'Bu sipariş iptal edildi. Ödemeniz alındıysa iadesi yapılacaktır.', 'velocity-storefront' ),
			'refunded'  => __( 'Bu siparişin bedeli iade edildi. İadenin hesabınıza geçmesi bankanıza göre birkaç iş günü sürebilir.', 'velocity-storefront' ),
			'failed'    => __( 'Bu siparişin ödemesi tamamlanamadı. Dilerseniz yeniden deneyebilir veya bize ulaşabilirsiniz.', 'velocity-storefront' ),
		);
	}

	/**
	 * Statüden aktif adım indeksini bul.
	 * Tanımadığımız statüler (SaaS'ten gelen özel statüler) "Hazırlanıyor" sayılır; başlıkta
	 * zaten siparişin GERÇEK statü adı yazdığı için müşteriye yanlış bilgi verilmez.
	 * `vst_tracking_status_step` filtresiyle özel statüler doğru adıma bağlanabilir.
	 *
	 * @param string $status Sipariş statüsü (wc- öneksiz).
	 * @return int
	 */
	private function step_index_for( $status ) {
		$map   = $this->status_steps();
		$index = isset( $map[ $status ] ) ? $map[ $status ] : 1;

		/**
		 * Özel sipariş statüsünü adım indeksine bağla.
		 *
		 * @param int    $index  0..3 arası adım indeksi.
		 * @param string $status Sipariş statüsü (wc- öneksiz).
		 */
		$index = (int) apply_filters( 'vst_tracking_status_step', $index, $status );

		return max( 0, min( count( $this->steps() ) - 1, $index ) );
	}

	/* ------------------------------------------------------------------ Sipariş yakalama */

	/**
	 * WooCommerce sipariş no + e-posta eşleşmesini DOĞRULADIKTAN sonra tetiklenir.
	 *
	 * @param int $order_id Sipariş no.
	 */
	public function capture_order( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( $order instanceof WC_Order ) {
			$this->order = $order;
		}
	}

	/**
	 * Yedek yakalama yolu: sonuç şablonu render edilirken $args['order'] üzerinden.
	 * (Bir tema/eklenti shortcode'u ezip action'ı atlarsa çizelge yine gerçek kalsın diye.)
	 *
	 * @param string $template_name Şablon adı.
	 * @param string $template_path Şablon yolu.
	 * @param string $located       Bulunan dosya.
	 * @param array  $args          Şablon değişkenleri.
	 */
	public function capture_from_template( $template_name, $template_path = '', $located = '', $args = array() ) {
		if ( 'order/tracking.php' !== $template_name || $this->order instanceof WC_Order ) {
			return;
		}
		if ( is_array( $args ) && isset( $args['order'] ) && $args['order'] instanceof WC_Order ) {
			$this->order = $args['order'];
		}
	}

	/* ------------------------------------------------------------------ Varlıklar */

	/** Shortcode sayfada varsa CSS'i head'de yükle (FOUC olmasın). */
	public function maybe_enqueue() {
		$this->register_style();

		if ( ! is_singular() ) {
			return;
		}
		$post = get_post();
		if ( $post instanceof WP_Post && has_shortcode( (string) $post->post_content, self::SHORTCODE ) ) {
			wp_enqueue_style( self::HANDLE );
		}
	}

	private function register_style() {
		if ( ! wp_style_is( self::HANDLE, 'registered' ) ) {
			wp_register_style( self::HANDLE, VST_URL . 'assets/tracking.css', array(), VST_VERSION );
		}
	}

	/**
	 * Render sırasında da yükle: shortcode Elementor widget'ı / template part / widget içindeyse
	 * has_shortcode( post_content ) onu göremez.
	 */
	private function enqueue_style() {
		$this->register_style();
		wp_enqueue_style( self::HANDLE );
	}

	/* ------------------------------------------------------------------ Render */

	/**
	 * `[velocity_order_tracking]` çıktısı.
	 *
	 * @param array|string $atts Shortcode nitelikleri (kullanılmıyor).
	 * @return string
	 */
	public function render( $atts = array() ) {
		unset( $atts );
		$this->enqueue_style();

		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'wc_get_order' ) ) {
			return '<div class="vst-track"><div class="vst-track-card vst-track-note">'
				. '<p>' . esc_html__( 'Sipariş takibi şu anda kullanılamıyor.', 'velocity-storefront' ) . '</p>'
				. '</div></div>';
		}

		// WooCommerce'in kendi shortcode'unu çalıştır; başarılı doğrulamada siparişi yakala.
		$this->order = null;
		add_action( 'woocommerce_track_order', array( $this, 'capture_order' ) );
		add_action( 'woocommerce_before_template_part', array( $this, 'capture_from_template' ), 10, 4 );

		$wc_html = shortcode_exists( 'woocommerce_order_tracking' )
			? do_shortcode( '[woocommerce_order_tracking]' )
			: '';

		remove_action( 'woocommerce_track_order', array( $this, 'capture_order' ) );
		remove_action( 'woocommerce_before_template_part', array( $this, 'capture_from_template' ), 10 );

		$order       = $this->order;
		$this->order = null;

		ob_start();
		?>
		<div class="vst-track">
			<div class="vst-track-side">
				<?php echo $this->render_status_card( $order ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- İçeride kaçışlı üretiliyor. ?>
			</div>
			<div class="vst-track-main">
				<div class="vst-track-card">
					<h2 class="vst-track-title"><?php esc_html_e( 'Siparişini Sorgula', 'velocity-storefront' ); ?></h2>
					<p class="vst-track-lead">
						<?php esc_html_e( 'Sipariş numaranı ve siparişte kullandığın fatura e-posta adresini gir; siparişinin güncel durumunu anında görelim.', 'velocity-storefront' ); ?>
					</p>
					<div class="vst-track-wc">
						<?php
						// WooCommerce'in kendi çıktısı (form + nonce + doğrulama + sonuç şablonu).
						// wp_kses'ten GEÇİRİLMEZ: form/input/nonce alanlarını budar ve sayfa çalışmaz.
						echo $wc_html; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- WooCommerce çekirdek çıktısı.
						?>
					</div>
				</div>
			</div>
		</div>
		<?php
		return (string) ob_get_clean();
	}

	/**
	 * Sol kart: gerçek durum çizelgesi (sipariş varsa) veya bilgilendirme (sorgu yoksa).
	 *
	 * @param WC_Order|null $order Doğrulanmış sipariş.
	 * @return string
	 */
	private function render_status_card( $order ) {
		$has_order = $order instanceof WC_Order;
		$status    = $has_order ? $order->get_status() : '';
		$halted    = $this->halted_statuses();
		$is_halted = $has_order && isset( $halted[ $status ] );
		$current   = ( $has_order && ! $is_halted ) ? $this->step_index_for( $status ) : null;

		ob_start();
		?>
		<div class="vst-track-card vst-track-status<?php echo $is_halted ? ' is-halted' : ''; ?>">
			<?php if ( $has_order ) : ?>
				<div class="vst-track-badge<?php echo $is_halted ? ' is-halted' : ''; ?>">
					<?php echo esc_html( wc_get_order_status_name( $status ) ); ?>
				</div>
				<h2 class="vst-track-title">
					<?php
					printf(
						/* translators: %s: sipariş numarası. */
						esc_html__( '#%s numaralı sipariş', 'velocity-storefront' ),
						esc_html( $order->get_order_number() )
					);
					?>
				</h2>
				<?php if ( $is_halted ) : ?>
					<p class="vst-track-lead"><?php echo esc_html( $halted[ $status ] ); ?></p>
				<?php else : ?>
					<p class="vst-track-lead"><?php esc_html_e( 'Siparişinin yolculuğu aşağıda. Durum değiştikçe bu adımlar da güncellenir.', 'velocity-storefront' ); ?></p>
				<?php endif; ?>
			<?php else : ?>
				<div class="vst-track-badge is-idle"><?php esc_html_e( 'Sorgu bekleniyor', 'velocity-storefront' ); ?></div>
				<h2 class="vst-track-title"><?php esc_html_e( 'Siparişin şu an nerede?', 'velocity-storefront' ); ?></h2>
				<p class="vst-track-lead">
					<?php esc_html_e( 'Aşağıdaki adımlar siparişlerin izlediği yolu gösterir. Yandaki formdan sorgu yaptığında burada siparişinin gerçek durumu işaretlenir.', 'velocity-storefront' ); ?>
				</p>
			<?php endif; ?>

			<?php echo $this->render_steps( $current, $is_halted ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- İçeride kaçışlı üretiliyor. ?>

			<?php echo $this->render_shipment( $has_order ? $order : null ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- İçeride kaçışlı üretiliyor. ?>
		</div>
		<?php
		return (string) ob_get_clean();
	}

	/**
	 * Dikey adım çizelgesi.
	 *
	 * @param int|null $current Aktif adım indeksi; null = henüz sorgu yok.
	 * @param bool     $void    İptal/iade → adımlar sönük gösterilir.
	 * @return string
	 */
	private function render_steps( $current, $void = false ) {
		$steps = $this->steps();

		$html = '<ol class="vst-track-steps' . ( $void ? ' is-void' : '' ) . ( null === $current ? ' is-idle' : '' ) . '">';

		foreach ( $steps as $i => $step ) {
			if ( $void || null === $current ) {
				$state = 'is-todo';
			} elseif ( $i < $current ) {
				$state = 'is-done';
			} elseif ( $i === $current ) {
				$state = 'is-current';
			} else {
				$state = 'is-todo';
			}

			$html .= '<li class="vst-track-step ' . esc_attr( $state ) . '"'
				. ( 'is-current' === $state ? ' aria-current="step"' : '' ) . '>';
			$html .= '<span class="vst-track-icon" aria-hidden="true">'
				. wp_kses( $this->step_icon( $step['key'] ), $this->svg_allowed() )
				. '</span>';
			$html .= '<span class="vst-track-step-body">';
			$html .= '<span class="vst-track-step-label">' . esc_html( $step['label'] ) . '</span>';
			$html .= '<span class="vst-track-step-desc">' . esc_html( $step['desc'] ) . '</span>';
			$html .= '</span>';
			$html .= '</li>';
		}

		$html .= '</ol>';

		return $html;
	}

	/**
	 * Kargo takip kutusu — takip no eklenti meta'sında varsa.
	 * (Meta'lar VST_Order_Statuses tarafından admin ekranında veya SaaS REST ile yazılır.)
	 *
	 * @param WC_Order|null $order Sipariş.
	 * @return string
	 */
	private function render_shipment( $order ) {
		if ( ! $order instanceof WC_Order || ! class_exists( 'VST_Order_Statuses' ) ) {
			return '';
		}

		$number = trim( (string) $order->get_meta( VST_Order_Statuses::META_TRACKING_NO ) );
		if ( '' === $number ) {
			return '';
		}
		$carrier = trim( (string) $order->get_meta( VST_Order_Statuses::META_TRACKING_CARRIER ) );
		$url     = trim( (string) $order->get_meta( VST_Order_Statuses::META_TRACKING_URL ) );

		$html  = '<div class="vst-track-shipment">';
		$html .= '<div class="vst-track-shipment-row">';
		$html .= '<span class="vst-track-shipment-label">' . esc_html__( 'Kargo Firması', 'velocity-storefront' ) . '</span>';
		$html .= '<span class="vst-track-shipment-value">' . esc_html( '' !== $carrier ? $carrier : __( 'Belirtilmedi', 'velocity-storefront' ) ) . '</span>';
		$html .= '</div>';
		$html .= '<div class="vst-track-shipment-row">';
		$html .= '<span class="vst-track-shipment-label">' . esc_html__( 'Takip No', 'velocity-storefront' ) . '</span>';
		$html .= '<span class="vst-track-shipment-value vst-track-code">' . esc_html( $number ) . '</span>';
		$html .= '</div>';

		if ( '' !== $url ) {
			$html .= '<a class="vst-track-cta" href="' . esc_url( $url ) . '" target="_blank" rel="noopener nofollow">'
				. esc_html__( 'Kargonu Takip Et', 'velocity-storefront' ) . '</a>';
		}

		$html .= '</div>';

		return $html;
	}

	/* ------------------------------------------------------------------ İkonlar */

	/**
	 * Adım ikonu (statik SVG — kullanıcı verisi değil, yine de wp_kses'ten geçirilir).
	 *
	 * @param string $key Adım anahtarı.
	 * @return string
	 */
	private function step_icon( $key ) {
		$open  = '<svg viewbox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">';
		$icons = array(
			'received'  => '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
			'preparing' => '<path d="M21 8v8a2 2 0 0 1-1 1.73l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 16V8a2 2 0 0 1 1-1.73l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8z"/><path d="M3.3 7 12 12l8.7-5"/><path d="M12 22V12"/>',
			'shipped'   => '<rect x="1" y="4" width="14" height="11" rx="1"/><path d="M15 8h4l3 3v4h-7z"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
			'delivered' => '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/><path d="m9 15 2 2 4-4"/>',
		);

		$body = isset( $icons[ $key ] ) ? $icons[ $key ] : '<circle cx="12" cy="12" r="8"/>';

		return $open . $body . '</svg>';
	}

	/**
	 * wp_kses için izinli SVG etiketleri.
	 *
	 * @return array
	 */
	private function svg_allowed() {
		return array(
			'svg'      => array(
				'viewbox'         => true,
				'width'           => true,
				'height'          => true,
				'fill'            => true,
				'stroke'          => true,
				'stroke-width'    => true,
				'stroke-linecap'  => true,
				'stroke-linejoin' => true,
				'class'           => true,
				'aria-hidden'     => true,
				'xmlns'           => true,
			),
			'path'     => array(
				'd'      => true,
				'fill'   => true,
				'stroke' => true,
			),
			'circle'   => array(
				'cx'   => true,
				'cy'   => true,
				'r'    => true,
				'fill' => true,
			),
			'rect'     => array(
				'x'      => true,
				'y'      => true,
				'width'  => true,
				'height' => true,
				'rx'     => true,
				'fill'   => true,
			),
			'line'     => array(
				'x1' => true,
				'y1' => true,
				'x2' => true,
				'y2' => true,
			),
			'polyline' => array( 'points' => true ),
		);
	}
}
