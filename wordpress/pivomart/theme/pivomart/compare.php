<?php
/**
 * Ürün karşılaştırma tablosu (/karsilastir/?ids=…). Kimlik yoksa betik tarayıcıdaki listeyle yeniden açar.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
$pm_ps   = pm_compare_products();
$pm_rows = $pm_ps ? pm_compare_rows( $pm_ps ) : array();
?>
<div class="pm-container pm-page pm-cmp">
	<nav class="pm-bc" aria-label="<?php echo esc_attr( pm_txt( 'blog_bc_aria' ) ); ?>"><a href="<?php echo esc_url( home_url( '/' ) ); ?>"><?php echo esc_html( pm_txt( 'blog_bc_home' ) ); ?></a><span aria-hidden="true">/</span><span aria-current="page"><?php echo esc_html( pm_txt( 'cmp_page_title' ) ); ?></span></nav>
	<div class="pm-cmp__head">
		<h1><?php echo esc_html( pm_txt( 'cmp_page_title' ) ); ?></h1>
		<?php if ( count( $pm_ps ) > 1 ) : ?>
			<label class="pm-cmp__diff"><input type="checkbox" data-pm-cmp-diff> <?php echo esc_html( pm_txt( 'cmp_diff' ) ); ?></label>
		<?php endif; ?>
	</div>
	<?php if ( ! $pm_ps ) : ?>
		<div class="pm-cmp__empty" data-pm-cmp-page>
			<?php echo pm_icon( 'git-compare' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
			<p><?php echo esc_html( pm_txt( 'cmp_empty' ) ); ?></p>
			<a class="pm-btn pm-btn--primary" href="<?php echo esc_url( function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'shop' ) : home_url( '/' ) ); ?>"><?php echo esc_html( pm_txt( 'wish_browse' ) ); ?></a>
		</div>
	<?php else : ?>
		<div class="pm-cmp__wrap">
			<table class="pm-cmp__t" data-pm-cmp-page>
				<thead>
					<tr>
						<th scope="col"><span class="pm-sr"><?php echo esc_html( pm_txt( 'cmp_feature' ) ); ?></span></th>
						<?php foreach ( $pm_ps as $pm_p ) : ?>
							<th scope="col">
								<button type="button" class="pm-cmp__x" data-pm-cmp-x="<?php echo (int) $pm_p->get_id(); ?>" aria-label="<?php echo esc_attr( pm_txt( 'cmp_remove' ) ); ?>"><?php echo pm_icon( 'x' ); // phpcs:ignore ?></button>
								<div class="pm-cmp__p">
									<a href="<?php echo esc_url( $pm_p->get_permalink() ); ?>" tabindex="-1" aria-hidden="true"><?php echo $pm_p->get_image( 'woocommerce_thumbnail', array( 'loading' => 'lazy', 'alt' => '' ) ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
									<a class="pm-cmp__n" href="<?php echo esc_url( $pm_p->get_permalink() ); ?>"><?php echo esc_html( $pm_p->get_name() ); ?></a>
									<span class="price"><?php echo $pm_p->get_price_html(); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
									<?php if ( $pm_p->is_purchasable() && $pm_p->is_in_stock() ) : ?>
										<a class="pm-btn pm-btn--sm pm-btn--primary" href="<?php echo esc_url( $pm_p->get_permalink() ); ?>"><?php echo esc_html( pm_txt( 'cmp_view' ) ); ?></a>
									<?php endif; ?>
								</div>
							</th>
						<?php endforeach; ?>
					</tr>
				</thead>
				<tbody>
					<?php foreach ( $pm_rows as $pm_label => $pm_vals ) : ?>
						<?php $pm_same = count( array_unique( $pm_vals ) ) < 2 ? '1' : '0'; ?>
						<tr data-same="<?php echo esc_attr( $pm_same ); ?>">
							<th scope="row"><?php echo esc_html( $pm_label ); ?></th>
							<?php foreach ( $pm_ps as $pm_p ) : ?>
								<td><?php echo esc_html( $pm_vals[ $pm_p->get_id() ] ?? '—' ); ?></td>
							<?php endforeach; ?>
						</tr>
					<?php endforeach; ?>
				</tbody>
			</table>
		</div>
	<?php endif; ?>
</div>
<?php
get_footer();
