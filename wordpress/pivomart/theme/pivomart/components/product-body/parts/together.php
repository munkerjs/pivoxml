<?php
/**
 * "Sıkça birlikte alınanlar" — çapraz satışlar; onay kutuları, canlı toplam, tek tıkla hepsini sepete ekleme.
 * Değişkenler: $items (WC_Product[]; ilk eleman ana ürün).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_cur = get_woocommerce_currency_symbol();
?>
<section class="pm-pd__sec pm-tog" data-pm-c="together">
	<div class="pm-sec-head"><span class="pm-sec-head__t"><?php echo esc_html( pm_txt( 'pd_tog_title' ) ); ?></span></div>
	<div class="pm-tog__box">
		<ul class="pm-tog__list">
			<?php foreach ( $items as $i => $p ) : ?>
				<?php $pm_price = pm_display_price( $p ); ?>
				<li class="pm-tog__item">
					<label>
						<input type="checkbox" checked data-id="<?php echo (int) $p->get_id(); ?>" data-price="<?php echo esc_attr( (string) $pm_price ); ?>"<?php echo 0 === $i ? ' disabled' : ''; ?>>
						<?php echo $p->get_image( PM_IMG, array( 'loading' => 'lazy', 'class' => 'pm-tog__img' ) ); // phpcs:ignore ?>
						<span class="pm-tog__t"><?php echo 0 === $i && '' !== pm_txt( 'pd_tog_this' ) ? '<b>' . esc_html( pm_txt( 'pd_tog_this' ) ) . '</b> ' : ''; ?><?php echo esc_html( $p->get_name() ); ?></span>
						<span class="price"><?php echo wp_kses_post( wc_price( $pm_price ) ); ?></span>
					</label>
				</li>
			<?php endforeach; ?>
		</ul>
		<div class="pm-tog__sum">
			<span><?php echo esc_html( pm_txt( 'pd_tog_total' ) ); ?></span>
			<strong class="pm-tog__total" data-cur="<?php echo esc_attr( html_entity_decode( $pm_cur ) ); ?>"></strong>
			<button type="button" class="pm-btn pm-btn--primary pm-tog__add"><?php echo esc_html( pm_txt( 'pd_tog_add' ) ); ?></button>
		</div>
	</div>
</section>
