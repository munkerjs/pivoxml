<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
$pm_help = $p['help'] && ( $tel || $wa || $mail );
?>
<div class="pm-faq<?php echo $pm_help ? ' has-help' : ''; ?>" data-pm-c="faq">
	<div class="pm-faq__main">
		<?php if ( $p['search'] ) : ?>
			<label class="pm-faq__search">
				<?php echo pm_icon( 'search' ); // phpcs:ignore ?>
				<span class="pm-sr">Sorularda ara</span>
				<input type="search" placeholder="Sorunuzu yazın: kargo, iade, fatura…" autocomplete="off" />
			</label>
		<?php endif; ?>
		<?php if ( count( $cats ) > 1 ) : ?>
			<div class="pm-faq__tabs" role="tablist" aria-label="Konular">
				<button type="button" role="tab" aria-selected="true" data-cat="">Tümü</button>
				<?php foreach ( $cats as $k => $label ) : ?>
					<button type="button" role="tab" aria-selected="false" data-cat="<?php echo esc_attr( $k ); ?>"><?php echo esc_html( $label ); ?></button>
				<?php endforeach; ?>
			</div>
		<?php endif; ?>
		<div class="pm-faq__list">
			<?php foreach ( $items as $i => $it ) : ?>
				<details class="pm-faq__item" data-cat="<?php echo esc_attr( $it['cat'] ); ?>"<?php echo 0 === $i ? ' open' : ''; ?>>
					<summary><span><?php echo esc_html( $it['q'] ); ?></span><?php echo pm_icon( 'chevron-down' ); // phpcs:ignore ?></summary>
					<div class="pm-faq__a"><?php echo wp_kses_post( wpautop( esc_html( $it['a'] ) ) ); ?></div>
				</details>
			<?php endforeach; ?>
		</div>
		<p class="pm-faq__none" hidden>Aradığınız soruyu bulamadık. Bize doğrudan ulaşabilirsiniz.</p>
	</div>
	<?php if ( $pm_help ) : ?>
		<aside class="pm-faq__help">
			<span class="pm-faq__help-ic"><?php echo pm_icon( 'headset' ); // phpcs:ignore ?></span>
			<h2>Cevabını bulamadın mı?</h2>
			<p>Ekibimiz yardım etmeye hazır.<?php echo $hours ? ' ' . esc_html( $hours ) . '.' : ''; ?></p>
			<div class="pm-faq__help-b">
				<?php if ( $tel ) : ?><a class="pm-btn pm-btn--block" href="tel:<?php echo esc_attr( preg_replace( '/[^0-9+]/', '', $tel ) ); ?>"><?php echo pm_icon( 'phone' ); // phpcs:ignore ?><?php echo esc_html( $tel ); ?></a><?php endif; ?>
				<?php if ( $wa ) : ?><a class="pm-btn pm-btn--block pm-faq__wa" href="<?php echo esc_url( 'https://wa.me/' . $wa ); ?>" target="_blank" rel="noopener"><?php echo pm_icon( 'brand-whatsapp' ); // phpcs:ignore ?>WhatsApp ile yaz</a><?php endif; ?>
				<?php if ( $mail && is_email( $mail ) ) : ?><a class="pm-btn pm-btn--block" href="<?php echo esc_url( 'mailto:' . $mail, array( 'mailto' ) ); ?>"><?php echo pm_icon( 'mail' ); // phpcs:ignore ?><?php echo esc_html( $mail ); ?></a><?php endif; ?>
				<?php if ( ! empty( $p['contact']['url'] ) ) : ?><a class="pm-btn pm-btn--primary pm-btn--block" href="<?php echo esc_url( $p['contact']['url'] ); ?>"><?php echo esc_html( $p['contact']['label'] ? $p['contact']['label'] : 'İletişim sayfası' ); ?></a><?php endif; ?>
			</div>
		</aside>
	<?php endif; ?>
</div>
