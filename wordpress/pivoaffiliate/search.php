<?php
/**
 * Arama sonuçları: ürün incelemeleri ve blog yazıları birlikte (inc/woo.php pre_get_posts). Sonuç yoksa son incelemeler.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

global $wp_query;
$pa_q = get_search_query( false );
?>
<div class="pa-wrap pa-sec">
	<header class="pa-phead">
		<h1 class="pa-phead__t"><?php echo esc_html( pa_t( 'search_title', array( 'arama' => $pa_q ) ) ); ?></h1>
		<?php if ( have_posts() ) : ?>
			<p class="pa-phead__d"><?php echo esc_html( pa_t( 'search_count', array( 'sayi' => number_format_i18n( (int) $wp_query->found_posts ) ) ) ); ?></p>
		<?php endif; ?>
		<?php pa_search_form( 'pa-s-page', 'pa-search--lg' ); ?>
	</header>
	<?php if ( have_posts() ) : ?>
		<div class="pa-results">
			<?php
			while ( have_posts() ) {
				the_post();
				$pa_type = get_post_type();
				echo '<div class="pa-result"><span class="pa-tag">' . esc_html( pa_t( 'product' === $pa_type ? 'type_review' : ( 'page' === $pa_type ? 'type_page' : 'type_post' ) ) ) . '</span>';
				if ( 'product' === $pa_type ) {
					pa_product_card( get_the_ID(), 'row' );
				} else {
					pa_post_card( get_post() );
				}
				echo '</div>';
			}
			?>
		</div>
		<?php pa_pagination(); ?>
	<?php else : ?>
		<p class="pa-empty"><?php echo esc_html( pa_t( 'search_empty' ) ); ?></p>
		<?php
		$pa_latest = get_posts( array( 'post_type' => 'product', 'posts_per_page' => 4, 'fields' => 'ids' ) );
		if ( $pa_latest ) {
			pa_section_head( pa_t( 'latest_title' ), pa_shop_url() );
			echo '<div class="pa-grid">';
			foreach ( $pa_latest as $pa_id ) {
				pa_product_card( (int) $pa_id );
			}
			echo '</div>';
		}
		?>
	<?php endif; ?>
</div>
<?php
get_footer();
