<?php
/**
 * Bulunamadı: açıklama + arama + son incelemeler.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();
$pa_latest = get_posts( array( 'post_type' => 'product', 'posts_per_page' => 4, 'fields' => 'ids' ) );
?>
<div class="pa-wrap pa-sec">
	<header class="pa-phead pa-phead--center">
		<h1 class="pa-phead__t"><?php echo esc_html( pa_t( 'not_found_title' ) ); ?></h1>
		<p class="pa-phead__d"><?php echo esc_html( pa_t( 'not_found_text' ) ); ?></p>
		<?php pa_search_form( 'pa-s-404', 'pa-search--lg' ); ?>
	</header>
	<?php if ( $pa_latest ) : ?>
		<?php pa_section_head( pa_t( 'latest_title' ), pa_shop_url() ); ?>
		<div class="pa-grid">
			<?php
			foreach ( $pa_latest as $pa_id ) {
				pa_product_card( (int) $pa_id );
			}
			?>
		</div>
	<?php endif; ?>
</div>
<?php
get_footer();
