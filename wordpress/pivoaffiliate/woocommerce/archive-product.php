<?php
/**
 * Ürün listeleri (Ürünler sayfası, kategori, etiket, Woo ürün araması) — blog kartı düzeninde inceleme listesi.
 * Fiyat, sıralama kutusu ve sepet düğmesi yok; kart: görsel, kategori, başlık, kısa karar, "İncelemeyi oku" + platform bağlantısı.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

$pa_term  = is_product_taxonomy() ? get_queried_object() : null;
$pa_title = $pa_term instanceof WP_Term ? $pa_term->name : ( is_search() ? pa_t( 'search_title', array( 'arama' => get_search_query( false ) ) ) : woocommerce_page_title( false ) );
$pa_bc    = array( array( pa_t( 'home' ), home_url( '/' ) ) );
if ( $pa_term instanceof WP_Term ) {
	$pa_trail = pa_term_trail( $pa_term );
	array_pop( $pa_trail );
	$pa_bc = array_merge( $pa_bc, $pa_trail );
}
$pa_bc[]  = array( $pa_title, '' );
$pa_desc  = $pa_term instanceof WP_Term ? term_description( $pa_term ) : '';
$pa_subs  = $pa_term instanceof WP_Term && is_taxonomy_hierarchical( $pa_term->taxonomy )
	? get_terms( array( 'taxonomy' => $pa_term->taxonomy, 'parent' => $pa_term->term_id, 'hide_empty' => true ) )
	: array();
?>
<div class="pa-wrap pa-sec">
	<?php pa_breadcrumbs( $pa_bc ); ?>
	<header class="pa-phead">
		<h1 class="pa-phead__t"><?php echo esc_html( $pa_title ); ?></h1>
		<?php if ( $pa_desc ) : ?>
			<div class="pa-phead__d pa-prose"><?php echo wp_kses_post( $pa_desc ); ?></div>
		<?php endif; ?>
		<?php if ( is_array( $pa_subs ) && $pa_subs ) : ?>
			<ul class="pa-chips" aria-label="<?php echo esc_attr( pa_t( 'subcategories' ) ); ?>">
				<?php foreach ( $pa_subs as $pa_s ) : ?>
					<li><a class="pa-chip" href="<?php echo esc_url( get_term_link( $pa_s ) ); ?>"><?php echo esc_html( $pa_s->name ); ?> <span>(<?php echo esc_html( number_format_i18n( (int) $pa_s->count ) ); ?>)</span></a></li>
				<?php endforeach; ?>
			</ul>
		<?php endif; ?>
	</header>
	<?php
	if ( woocommerce_product_loop() && have_posts() ) :
		?>
		<div class="pa-grid">
			<?php
			$pa_i = 0;
			while ( have_posts() ) {
				the_post();
				pa_product_card( get_the_ID(), 'card', $pa_i < 2 );
				++$pa_i;
			}
			?>
		</div>
		<?php
		pa_pagination();
	else :
		?>
		<p class="pa-empty"><?php echo esc_html( pa_t( 'archive_empty' ) ); ?></p>
	<?php endif; ?>
</div>
<?php
get_footer();
