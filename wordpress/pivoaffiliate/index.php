<?php
/**
 * Blog listesi ve yazı arşivleri (kategori/etiket/yazar/tarih). Ön sayfa front-page.php, arama search.php,
 * ürün listeleri woocommerce/archive-product.php.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

$pa_title = pa_t( 'blog_title' );
if ( is_home() && (int) get_option( 'page_for_posts' ) ) {
	$pa_title = get_the_title( (int) get_option( 'page_for_posts' ) );
} elseif ( is_archive() ) {
	$pa_title = wp_strip_all_tags( get_the_archive_title() );
}
$pa_desc = is_archive() ? get_the_archive_description() : '';
?>
<div class="pa-wrap pa-sec">
	<?php pa_breadcrumbs( array( array( pa_t( 'home' ), home_url( '/' ) ), array( $pa_title, '' ) ) ); ?>
	<header class="pa-phead">
		<h1 class="pa-phead__t"><?php echo esc_html( $pa_title ); ?></h1>
		<?php if ( $pa_desc ) : ?>
			<div class="pa-phead__d"><?php echo wp_kses_post( $pa_desc ); ?></div>
		<?php endif; ?>
	</header>
	<?php if ( have_posts() ) : ?>
		<div class="pa-pgrid">
			<?php
			$pa_i = 0;
			while ( have_posts() ) {
				the_post();
				if ( 'product' === get_post_type() ) {
					pa_product_card( get_the_ID(), 'card', 0 === $pa_i, 'h2' );
				} else {
					pa_post_card( get_post(), 0 === $pa_i, 'h2' );
				}
				++$pa_i;
			}
			?>
		</div>
		<?php pa_pagination(); ?>
	<?php else : ?>
		<p class="pa-empty"><?php echo esc_html( pa_t( 'archive_empty' ) ); ?></p>
	<?php endif; ?>
</div>
<?php
get_footer();
