<?php
/**
 * "Nereden alınır" (≥1.1.0): aynı ürün birden çok platformdaysa her teklif için platform düğmesi ("Amazon'dan satın al",
 * "Etsy'de gör", "eBay'de gör"). Ana teklif ilk sırada. Fiyat YOK (güvenli mod); bağlantılar sponsored/nofollow, tıklama sayacı
 * teklif başına (data-pa-click). Yalnız birden çok teklif varken basılır (tek teklif üst bloktadır).
 *
 * @var array $d Ürün verisi (pa_product_data).
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( count( $d['offers'] ?? array() ) < 2 ) {
	return;
}
?>
<section class="pa-sec2 pa-offers" id="pa-offers" aria-labelledby="pa-h-offers">
	<h2 class="pa-sec2__t" id="pa-h-offers"><?php echo esc_html( pa_t( 'pa_where_to_buy' ) ); ?></h2>
	<p class="pa-sec2__d"><?php echo esc_html( pa_t( 'pa_where_to_buy_note' ) ); ?></p>
	<ul class="pa-offers__list">
		<?php foreach ( $d['offers'] as $pa_i => $pa_o ) : ?>
			<li class="pa-offers__row<?php echo 0 === $pa_i ? ' is-main' : ''; ?>">
				<span class="pa-offers__name">
					<?php echo esc_html( $pa_o['platform']['name'] ); ?>
					<?php if ( ! empty( $pa_o['dup'] ) && '' !== $pa_o['marketplace'] ) : ?>
						<small><?php echo esc_html( $pa_o['marketplace'] ); ?></small>
					<?php endif; ?>
				</span>
				<?php echo pa_offer_link( $pa_o, 'pa_buy', 0 === $pa_i ? 'pa-btn pa-btn--buy' : 'pa-btn pa-btn--ghost' ); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
			</li>
		<?php endforeach; ?>
	</ul>
</section>
