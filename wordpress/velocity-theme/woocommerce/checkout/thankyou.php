<?php
/**
 * Sipariş Alındı (order-received / teşekkür) sayfası — Velocity override.
 *
 * WC varsayılanına SADIK: null-sipariş fallback + `failed` dalı + üç hook (woocommerce_before_thankyou,
 * woocommerce_thankyou_{payment}, woocommerce_thankyou) KORUNUR — böylece ürün tablosu, adresler, kargo
 * takip ve TR fatura bilgileri (eklenti hook'ları) altta normal render edilir. ÜSTÜNE: başarı hero'su,
 * sipariş özeti kartları, DURUM ZAMAN ÇİZELGESİ (süreçler) ve sonraki-adım/aksiyon blokları eklenir.
 *
 * @see https://docs.woocommerce.com/document/template-structure/
 * @package WooCommerce\Templates
 * @version 8.1.0
 */

defined( 'ABSPATH' ) || exit;

$vt_icons = array(
	'check' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
	'box'   => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
	'truck' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
	'home'  => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
);
?>
<div class="woocommerce-order vt-thankyou">

	<?php if ( $order ) : ?>

		<?php do_action( 'woocommerce_before_thankyou', $order->get_id() ); ?>

		<?php if ( $order->has_status( 'failed' ) ) : ?>

			<div class="vt-ty-hero vt-ty-hero--fail">
				<span class="vt-ty-badge vt-ty-badge--fail">!</span>
				<h1 class="vt-ty-title"><?php esc_html_e( 'Ödeme tamamlanamadı', 'velocity-theme' ); ?></h1>
				<p class="vt-ty-sub woocommerce-thankyou-order-failed"><?php esc_html_e( 'Unfortunately your order cannot be processed as the originating bank/merchant has declined your transaction. Please attempt your purchase again.', 'woocommerce' ); ?></p>
				<p class="vt-ty-actions woocommerce-thankyou-order-failed-actions">
					<a href="<?php echo esc_url( $order->get_checkout_payment_url() ); ?>" class="button pay vt-btn"><?php esc_html_e( 'Tekrar Öde', 'velocity-theme' ); ?></a>
					<?php if ( is_user_logged_in() ) : ?>
						<a href="<?php echo esc_url( wc_get_page_permalink( 'myaccount' ) ); ?>" class="button vt-btn vt-btn--soft"><?php esc_html_e( 'Hesabım', 'velocity-theme' ); ?></a>
					<?php endif; ?>
				</p>
			</div>

		<?php else : ?>

			<?php
			$vt_status    = $order->get_status();
			$vt_cancelled = in_array( $vt_status, array( 'cancelled', 'refunded' ), true );
			?>

			<div class="vt-ty-hero <?php echo $vt_cancelled ? 'vt-ty-hero--muted' : ''; ?>">
				<?php if ( $vt_cancelled ) : ?>
					<span class="vt-ty-badge vt-ty-badge--muted">i</span>
					<h1 class="vt-ty-title"><?php echo esc_html( 'refunded' === $vt_status ? __( 'Siparişiniz iade edildi', 'velocity-theme' ) : __( 'Siparişiniz iptal edildi', 'velocity-theme' ) ); ?></h1>
				<?php else : ?>
					<span class="vt-ty-badge vt-ty-badge--ok"><?php echo $vt_icons['check']; // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
					<h1 class="vt-ty-title"><?php esc_html_e( 'Siparişiniz Alındı!', 'velocity-theme' ); ?></h1>
				<?php endif; ?>
				<p class="vt-ty-sub woocommerce-thankyou-order-received">
					<?php
					echo esc_html(
						apply_filters(
							'woocommerce_thankyou_order_received_text',
							/* translators: %s: sipariş numarası */
							sprintf( __( 'Teşekkürler! Sipariş numaranız #%s. Onay e-postanızı gönderdik.', 'velocity-theme' ), $order->get_order_number() ),
							$order
						)
					);
					?>
				</p>
			</div>

			<!-- Sipariş özeti kartları -->
			<ul class="woocommerce-order-overview vt-ty-overview order_details">
				<li class="woocommerce-order-overview__order order">
					<span class="vt-ty-ov-k"><?php esc_html_e( 'Sipariş No', 'velocity-theme' ); ?></span>
					<strong><?php echo esc_html( $order->get_order_number() ); ?></strong>
				</li>
				<li class="woocommerce-order-overview__date date">
					<span class="vt-ty-ov-k"><?php esc_html_e( 'Tarih', 'velocity-theme' ); ?></span>
					<strong><?php echo esc_html( wc_format_datetime( $order->get_date_created() ) ); ?></strong>
				</li>
				<li class="woocommerce-order-overview__total total">
					<span class="vt-ty-ov-k"><?php esc_html_e( 'Toplam', 'velocity-theme' ); ?></span>
					<strong><?php echo wp_kses_post( $order->get_formatted_order_total() ); ?></strong>
				</li>
				<?php if ( $order->get_payment_method_title() ) : ?>
					<li class="woocommerce-order-overview__payment-method method">
						<span class="vt-ty-ov-k"><?php esc_html_e( 'Ödeme', 'velocity-theme' ); ?></span>
						<strong><?php echo wp_kses_post( $order->get_payment_method_title() ); ?></strong>
					</li>
				<?php endif; ?>
				<li class="woocommerce-order-overview__status status">
					<span class="vt-ty-ov-k"><?php esc_html_e( 'Durum', 'velocity-theme' ); ?></span>
					<strong><?php echo esc_html( wc_get_order_status_name( $vt_status ) ); ?></strong>
				</li>
			</ul>

			<?php if ( ! $vt_cancelled ) : ?>
				<?php
				// ---- Durum zaman çizelgesi (SÜREÇLER) ----
				$vt_steps = array(
					array( 'label' => __( 'Sipariş Alındı', 'velocity-theme' ), 'icon' => 'check' ),
					array( 'label' => __( 'Hazırlanıyor', 'velocity-theme' ), 'icon' => 'box' ),
					array( 'label' => __( 'Kargoya Verildi', 'velocity-theme' ), 'icon' => 'truck' ),
					array( 'label' => __( 'Teslim Edildi', 'velocity-theme' ), 'icon' => 'home' ),
				);
				$vt_active = 0;
				if ( in_array( $vt_status, array( 'processing', 'vst-production', 'on-hold' ), true ) ) {
					$vt_active = 1;
				} elseif ( 'vst-shipped' === $vt_status ) {
					$vt_active = 2;
				} elseif ( 'completed' === $vt_status ) {
					$vt_active = 3;
				}
				?>
				<div class="vt-ty-steps" style="--vt-ty-pct: <?php echo esc_attr( count( $vt_steps ) < 2 ? 0 : round( $vt_active / ( count( $vt_steps ) - 1 ) * 100 ) ); ?>">
					<?php foreach ( $vt_steps as $i => $st ) : ?>
						<?php $state = $i < $vt_active ? 'done' : ( $i === $vt_active ? 'current' : 'todo' ); ?>
						<div class="vt-ty-step is-<?php echo esc_attr( $state ); ?>">
							<span class="vt-ty-dot"><?php echo 'done' === $state ? $vt_icons['check'] : $vt_icons[ $st['icon'] ]; // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
							<span class="vt-ty-step-l"><?php echo esc_html( $st['label'] ); ?></span>
						</div>
					<?php endforeach; ?>
				</div>
			<?php endif; ?>

			<!-- Sonraki adımlar + aksiyonlar -->
			<div class="vt-ty-next">
				<?php if ( ! $vt_cancelled ) : ?>
					<p class="vt-ty-note"><?php esc_html_e( 'Siparişiniz hazırlanıyor. Kargoya verildiğinde e-posta ile bilgilendirilecek ve takip numarası bu sayfada görünecektir.', 'velocity-theme' ); ?></p>
				<?php endif; ?>
				<div class="vt-ty-actions">
					<?php
					$vt_track = get_page_by_path( 'siparis-takip' );
					if ( $vt_track ) :
						?>
						<a class="vt-btn" href="<?php echo esc_url( get_permalink( $vt_track ) ); ?>"><?php esc_html_e( 'Siparişi Takip Et', 'velocity-theme' ); ?></a>
					<?php endif; ?>
					<a class="vt-btn vt-btn--soft" href="<?php echo esc_url( wc_get_page_permalink( 'shop' ) ); ?>"><?php esc_html_e( 'Alışverişe Devam Et', 'velocity-theme' ); ?></a>
				</div>
			</div>

		<?php endif; ?>

		<?php do_action( 'woocommerce_thankyou_' . $order->get_payment_method(), $order->get_id() ); ?>
		<?php do_action( 'woocommerce_thankyou', $order->get_id() ); ?>

	<?php else : ?>

		<div class="vt-ty-hero">
			<span class="vt-ty-badge vt-ty-badge--ok"><?php echo $vt_icons['check']; // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
			<h1 class="vt-ty-title"><?php esc_html_e( 'Teşekkürler! Siparişiniz alındı.', 'velocity-theme' ); ?></h1>
		</div>

	<?php endif; ?>

</div>
