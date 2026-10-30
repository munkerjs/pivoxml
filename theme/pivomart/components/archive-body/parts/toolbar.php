<?php
/**
 * Araç çubuğu: hızlı filtre + sıralama çipleri (tek satır, telefonda yana kayar), sonuç sayısı, sayfa başına,
 * mobil filtre düğmesi, aktif filtreler. Ürünler her zaman ızgara.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_pp = (int) pm_get_param( 'per_page' );
?>
<div class="pm-toolbar">
	<?php $pm_sort = pm_sort_chips(); ?>
	<div class="pm-toolbar__chips">
		<?php if ( $quick ) : ?>
			<ul class="pm-chips pm-toolbar__quick" aria-label="Hızlı filtreler">
				<?php foreach ( $quick as $k => $q ) : ?>
					<?php $pm_on = $quick_on === $k; ?>
					<li><a class="pm-chip pm-chip--<?php echo esc_attr( $q['tone'] ?? 'mint' ); ?><?php echo $pm_on ? ' is-on' : ''; ?>" rel="nofollow" href="<?php echo esc_url( $pm_on ? pm_filter_url( array(), array( 'pm_quick' ) ) : pm_filter_url( array( 'pm_quick' => $k ) ) ); ?>" aria-pressed="<?php echo $pm_on ? 'true' : 'false'; ?>"><?php echo pm_icon( $q['icon'] ); // phpcs:ignore ?><?php echo esc_html( $q['label'] ); ?></a></li>
				<?php endforeach; ?>
			</ul>
		<?php endif; ?>
		<?php if ( $pm_sort ) : ?>
			<ul class="pm-chips pm-toolbar__sort" aria-label="Sıralama">
				<?php foreach ( $pm_sort as $o ) : ?>
					<li><a class="pm-chip pm-chip--sort<?php echo $o['on'] ? ' is-on' : ''; ?>" rel="nofollow" href="<?php echo esc_url( $o['url'] ); ?>"<?php echo $o['on'] ? ' aria-current="true"' : ''; ?>><?php echo esc_html( $o['label'] ); ?></a></li>
				<?php endforeach; ?>
			</ul>
		<?php endif; ?>
	</div>
	<div class="pm-toolbar__row">
		<button type="button" class="pm-btn pm-btn--sm pm-toolbar__filter" data-pm-open="filters"><?php echo pm_icon( 'adjustments-horizontal' ); // phpcs:ignore ?>Filtrele<?php echo $active ? ' <span class="pm-toolbar__n">' . count( $active ) . '</span>' : ''; // phpcs:ignore ?></button>
		<div class="pm-toolbar__count"><?php woocommerce_result_count(); ?></div>
		<div class="pm-toolbar__right">
			<label class="pm-toolbar__pp"><span class="pm-sr">Sayfa başına</span>
				<select data-pm-nav-select="per_page">
					<?php foreach ( PM_PER_PAGE as $pm_n ) : ?>
						<option value="<?php echo (int) $pm_n; ?>"<?php selected( $pm_pp ?: (int) \Pivomart\Settings::get( 'archive.per_page', 24 ), $pm_n ); ?>><?php echo (int) $pm_n; ?> ürün</option>
					<?php endforeach; ?>
				</select>
			</label>
		</div>
	</div>
	<?php if ( $active ) : ?>
		<ul class="pm-chips pm-toolbar__active" aria-label="Seçili filtreler">
			<?php foreach ( $active as $a ) : ?>
				<li><a class="pm-chip pm-chip--active" rel="nofollow" href="<?php echo esc_url( $a['url'] ); ?>"><?php echo esc_html( $a['label'] ); ?><?php echo pm_icon( 'x' ); // phpcs:ignore ?></a></li>
			<?php endforeach; ?>
			<li><a class="pm-chip pm-chip--clear" rel="nofollow" href="<?php echo esc_url( pm_filter_url( array(), array( 'pm_brand', 'pm_stock', 'pm_quick', 'min_price', 'max_price' ) ) ); ?>">Tümünü temizle</a></li>
		</ul>
	<?php endif; ?>
</div>
