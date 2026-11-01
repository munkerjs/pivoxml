<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

$pm_main = $GLOBALS['product'] ?? null;
?>
<div class="pm-show pm-show--<?php echo esc_attr( $variant ); ?>" style="--pm-cols:<?php echo (int) $p['columns']; ?>">
	<div class="pm-sec-head">
		<?php if ( 'tabs' === $variant ) : ?>
			<div class="pm-show__tabs" role="tablist">
				<?php foreach ( $groups as $i => $g ) : ?>
					<button type="button" role="tab" aria-selected="<?php echo 0 === $i ? 'true' : 'false'; ?>" aria-controls="pm-show-<?php echo esc_attr( $uid . '-' . $i ); ?>"><?php echo esc_html( $g['label'] ); ?></button>
				<?php endforeach; ?>
			</div>
		<?php elseif ( $p['title'] ) : ?>
			<h2 class="pm-sec-head__t"><?php echo esc_html( $p['title'] ); ?></h2>
		<?php endif; ?>
		<?php if ( $groups[0]['url'] && $p['more'] ) : ?>
			<a class="pm-sec-head__more" href="<?php echo esc_url( $groups[0]['url'] ); ?>"><?php echo esc_html( $p['more'] ); ?><?php echo pm_icon( 'arrow-right' ); // phpcs:ignore ?></a>
		<?php endif; ?>
	</div>
	<?php foreach ( $groups as $i => $g ) : ?>
		<?php
		wc_set_loop_prop( 'name', 'showcase_' . sanitize_key( $g['label'] ) );
		?>
		<div class="pm-rail" id="pm-show-<?php echo esc_attr( $uid . '-' . $i ); ?>" data-pm-c="rail"<?php echo $i ? ' hidden' : ''; ?> role="<?php echo 'tabs' === $variant ? 'tabpanel' : 'region'; ?>">
			<ul class="products pm-rail__track<?php echo 'grid' === $variant ? ' pm-show__grid' : ''; ?>">
				<?php
				foreach ( $g['ids'] as $pm_id ) {
					$pm_p = wc_get_product( $pm_id );
					if ( $pm_p && $pm_p->is_visible() ) {
						echo \Pivomart\Render::component( array( 'c' => 'product-card', 'v' => $card ), array( 'product' => $pm_p ) ); // phpcs:ignore WordPress.Security.EscapeOutput
					}
				}
				?>
			</ul>
			<?php if ( 'grid' !== $variant ) : ?>
				<button type="button" class="pm-rail__nav pm-rail__prev" aria-label="<?php echo esc_attr( pm_txt( 'cmp_prev' ) ); ?>"><?php echo pm_icon( 'chevron-left' ); // phpcs:ignore ?></button>
				<button type="button" class="pm-rail__nav pm-rail__next" aria-label="<?php echo esc_attr( pm_txt( 'cmp_next' ) ); ?>"><?php echo pm_icon( 'chevron-right' ); // phpcs:ignore ?></button>
			<?php endif; ?>
		</div>
	<?php endforeach; ?>
</div>
<?php
$GLOBALS['product'] = $pm_main;
