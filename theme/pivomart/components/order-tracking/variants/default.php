<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-track" data-pm-c="order-tracking" data-pm-eager>
	<div class="pm-track__main">
		<div class="pm-track__card">
			<span class="pm-track__ic"><?php echo pm_icon( 'package-export' ); // phpcs:ignore ?></span>
			<h2 class="pm-track__t"><?php echo esc_html( $p['title'] ); ?></h2>
			<?php if ( $p['text'] ) : ?><p class="pm-track__s"><?php echo esc_html( $p['text'] ); ?></p><?php endif; ?>
			<div class="pm-track__wc"><?php echo $html; // phpcs:ignore WordPress.Security.EscapeOutput -- WooCommerce kısa kod çıktısı (form + nonce). ?></div>
		</div>
		<?php if ( $account ) : ?>
			<p class="pm-track__acc"><?php echo pm_icon( 'user' ); // phpcs:ignore ?><span>Üye misin? Tüm siparişlerini <a href="<?php echo esc_url( wc_get_account_endpoint_url( 'orders' ) ); ?>">Hesabım › Siparişlerim</a> sayfasında görebilirsin.</span></p>
		<?php endif; ?>
	</div>
	<aside class="pm-track__side">
		<h2 class="pm-track__st">Siparişin hangi aşamada?</h2>
		<ol class="pm-track__steps">
			<?php foreach ( $steps as $i => $s ) : ?>
				<li><span class="pm-track__n"><?php echo pm_icon( $s['icon'] ); // phpcs:ignore ?></span><div><strong><?php echo esc_html( $s['title'] ); ?></strong><p><?php echo esc_html( $s['text'] ); ?></p></div></li>
			<?php endforeach; ?>
		</ol>
		<?php if ( $tel || $wa ) : ?>
			<div class="pm-track__help">
				<strong>Yardım mı lazım?</strong>
				<div class="pm-track__help-b">
					<?php if ( $tel ) : ?><a class="pm-btn pm-btn--sm" href="tel:<?php echo esc_attr( preg_replace( '/[^0-9+]/', '', $tel ) ); ?>"><?php echo pm_icon( 'phone' ); // phpcs:ignore ?><?php echo esc_html( $tel ); ?></a><?php endif; ?>
					<?php if ( $wa ) : ?><a class="pm-btn pm-btn--sm" href="<?php echo esc_url( 'https://wa.me/' . $wa ); ?>" target="_blank" rel="noopener"><?php echo pm_icon( 'brand-whatsapp' ); // phpcs:ignore ?>WhatsApp</a><?php endif; ?>
				</div>
			</div>
		<?php endif; ?>
	</aside>
</div>
