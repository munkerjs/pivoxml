<?php
/**
 * Araç çubuğu (tek satır): mobil filtre düğmesi, renkli hızlı filtreler, sıralama + sayfa başına seçicileri;
 * altında sonuç sayısı ve aktif filtreler. Ürünler her zaman ızgara.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_pp = (int) pm_get_param( 'per_page' );
?>
<div class="pm-toolbar">
	<?php $pm_camp = function_exists( 'pm_campaign_chips' ) ? pm_campaign_chips() : array(); ?>
	<?php if ( $pm_camp ) : ?>
		<ul class="pm-chips pm-toolbar__camp" aria-label="<?php echo esc_attr( pm_txt( 'a11y_camp_type' ) ); ?>">
			<?php foreach ( $pm_camp as $c ) : ?>
				<li><a class="pm-chip pm-chip--camp<?php echo $c['on'] ? ' is-on' : ''; ?>" rel="nofollow" href="<?php echo esc_url( $c['url'] ); ?>"><?php echo pm_icon( $c['icon'] ); // phpcs:ignore ?><?php echo esc_html( $c['label'] ); ?></a></li>
			<?php endforeach; ?>
		</ul>
	<?php endif; ?>
	<div class="pm-toolbar__row">
		<button type="button" class="pm-btn pm-btn--sm pm-toolbar__filter" data-pm-open="filters"><?php echo pm_icon( 'adjustments-horizontal' ); // phpcs:ignore ?><?php echo esc_html( pm_txt( 'cat_filter_btn' ) ); ?><?php echo $active ? ' <span class="pm-toolbar__n">' . count( $active ) . '</span>' : ''; // phpcs:ignore ?></button>
		<?php if ( $quick ) : ?>
			<ul class="pm-chips pm-toolbar__quick" aria-label="<?php echo esc_attr( pm_txt( 'a11y_quick_filters' ) ); ?>">
				<?php foreach ( $quick as $k => $q ) : ?>
					<?php $pm_on = $quick_on === $k; ?>
					<li><a class="pm-chip pm-chip--<?php echo esc_attr( $q['tone'] ?? 'mint' ); ?><?php echo $pm_on ? ' is-on' : ''; ?>" rel="nofollow" href="<?php echo esc_url( $pm_on ? pm_filter_url( array(), array( 'pm_quick' ) ) : pm_filter_url( array( 'pm_quick' => $k ) ) ); ?>" aria-pressed="<?php echo $pm_on ? 'true' : 'false'; ?>"><?php echo pm_icon( $q['icon'] ); // phpcs:ignore ?><?php echo esc_html( $q['label'] ); ?></a></li>
				<?php endforeach; ?>
			</ul>
		<?php endif; ?>
		<div class="pm-toolbar__right">
			<div class="pm-select pm-toolbar__sort"><?php echo pm_icon( 'list' ); // phpcs:ignore ?><?php woocommerce_catalog_ordering(); ?></div>
			<label class="pm-select pm-toolbar__pp"><span class="pm-sr"><?php echo esc_html( pm_txt( 'a11y_per_page' ) ); ?></span>
				<select data-pm-nav-select="per_page">
					<?php foreach ( PM_PER_PAGE as $pm_n ) : ?>
						<option value="<?php echo (int) $pm_n; ?>"<?php selected( $pm_pp ?: (int) \Pivomart\Settings::get( 'archive.per_page', 24 ), $pm_n ); ?>><?php echo esc_html( pm_txt( 'cat_per_page', array( 'adet' => (int) $pm_n ) ) ); ?></option>
					<?php endforeach; ?>
				</select>
			</label>
		</div>
	</div>
	<div class="pm-toolbar__count"><?php woocommerce_result_count(); ?></div>
	<?php if ( $active ) : ?>
		<ul class="pm-chips pm-toolbar__active" aria-label="<?php echo esc_attr( pm_txt( 'a11y_active_filters' ) ); ?>">
			<?php foreach ( $active as $a ) : ?>
				<li><a class="pm-chip pm-chip--active" rel="nofollow" href="<?php echo esc_url( $a['url'] ); ?>"><?php echo esc_html( $a['label'] ); ?><?php echo pm_icon( 'x' ); // phpcs:ignore ?></a></li>
			<?php endforeach; ?>
			<li><a class="pm-chip pm-chip--clear" rel="nofollow" href="<?php echo esc_url( pm_filter_url( array(), array( 'pm_cat', 'pm_brand', 'pm_stock', 'pm_quick', 'min_price', 'max_price' ) ) ); ?>"><?php echo esc_html( pm_txt( 'cat_clear_all' ) ); ?></a></li>
		</ul>
	<?php endif; ?>
</div>
