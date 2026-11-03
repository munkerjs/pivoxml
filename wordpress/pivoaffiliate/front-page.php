<?php
/**
 * Ana sayfa (blog düzeni): başlık + arama, öne çıkan incelemeler, kategoriler, son incelemeler, blogdan son yazılar.
 * Düzen `home.layout` (editorial | grid | compact). Statik ön sayfanın içeriği doluysa başlığın altında gösterilir.
 * Öne çıkanlar: WooCommerce "öne çıkan" işaretli ürünler; yoksa en yeniler.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

$pa_layout   = (string) pa_opt( 'home.layout', 'editorial' );
$pa_title    = (string) pa_opt( 'home.hero_title', '' );
$pa_text     = (string) pa_opt( 'home.hero_text', '' );
$pa_title    = '' !== $pa_title ? $pa_title : (string) get_bloginfo( 'name' );
$pa_text     = '' !== $pa_text ? $pa_text : (string) get_bloginfo( 'description' );
$pa_n_feat   = (int) pa_opt( 'home.featured', 3 );
$pa_n_latest = (int) pa_opt( 'home.latest', 8 );
$pa_n_cats   = (int) pa_opt( 'home.categories', 8 );
$pa_n_posts  = (int) pa_opt( 'home.posts', 3 );

$pa_q = static function ( array $args ): array {
	$q = new WP_Query(
		$args + array(
			'post_type'           => 'product',
			'post_status'         => 'publish',
			'fields'              => 'ids',
			'no_found_rows'       => true,
			'ignore_sticky_posts' => true,
		)
	);
	return array_map( 'intval', $q->posts );
};

$pa_featured = array();
if ( $pa_n_feat > 0 ) {
	$pa_fids     = function_exists( 'wc_get_featured_product_ids' ) ? array_map( 'intval', wc_get_featured_product_ids() ) : array();
	$pa_featured = $pa_fids ? $pa_q( array( 'post__in' => $pa_fids, 'posts_per_page' => $pa_n_feat, 'orderby' => 'date' ) ) : array();
	if ( count( $pa_featured ) < $pa_n_feat ) {
		$pa_featured = array_merge( $pa_featured, $pa_q( array( 'posts_per_page' => $pa_n_feat - count( $pa_featured ), 'post__not_in' => $pa_featured ?: array( 0 ) ) ) );
	}
}
$pa_latest = $pa_n_latest > 0 ? $pa_q( array( 'posts_per_page' => $pa_n_latest, 'post__not_in' => $pa_featured ?: array( 0 ) ) ) : array();
$pa_cats   = $pa_n_cats > 0 ? get_terms(
	array(
		'taxonomy'   => 'product_cat',
		'parent'     => 0,
		'hide_empty' => true,
		'number'     => $pa_n_cats,
		'orderby'    => 'count',
		'order'      => 'DESC',
		'exclude'    => array( (int) get_option( 'default_product_cat' ) ),
	)
) : array();
$pa_posts  = $pa_n_posts > 0 ? get_posts( array( 'post_type' => 'post', 'posts_per_page' => $pa_n_posts, 'ignore_sticky_posts' => true ) ) : array();
$pa_front  = 'page' === get_option( 'show_on_front' ) ? get_post( (int) get_option( 'page_on_front' ) ) : null;
?>
<section class="pa-hero">
	<div class="pa-wrap pa-hero__in">
		<h1 class="pa-hero__t"><?php echo esc_html( $pa_title ); ?></h1>
		<?php if ( '' !== $pa_text ) : ?>
			<p class="pa-hero__d"><?php echo esc_html( $pa_text ); ?></p>
		<?php endif; ?>
		<?php pa_search_form( 'pa-s-hero', 'pa-search--lg' ); ?>
	</div>
</section>

<?php if ( $pa_front && '' !== trim( (string) $pa_front->post_content ) ) : ?>
	<section class="pa-wrap pa-sec">
		<div class="pa-prose"><?php echo apply_filters( 'the_content', $pa_front->post_content ); // phpcs:ignore WordPress.Security.EscapeOutput -- the_content. ?></div>
	</section>
<?php endif; ?>

<?php if ( $pa_featured ) : ?>
	<section class="pa-wrap pa-sec" aria-labelledby="pa-h-feat">
		<?php pa_section_head( pa_t( 'featured_title' ), '', 'pa-h-feat' ); ?>
		<div class="pa-feat pa-feat--<?php echo esc_attr( $pa_layout ); ?>">
			<?php
			foreach ( $pa_featured as $pa_i => $pa_id ) {
				pa_product_card( $pa_id, 'editorial' === $pa_layout && 0 === $pa_i ? 'wide' : ( 'compact' === $pa_layout ? 'row' : 'card' ), 0 === $pa_i );
			}
			?>
		</div>
	</section>
<?php endif; ?>

<?php if ( is_array( $pa_cats ) && $pa_cats ) : ?>
	<section class="pa-wrap pa-sec" aria-labelledby="pa-h-cats">
		<?php pa_section_head( pa_t( 'categories_title' ), '', 'pa-h-cats' ); ?>
		<ul class="pa-cats">
			<?php foreach ( $pa_cats as $pa_c ) : ?>
				<?php $pa_thumb = (int) get_term_meta( $pa_c->term_id, 'thumbnail_id', true ); ?>
				<li>
					<a class="pa-cat" href="<?php echo esc_url( get_term_link( $pa_c ) ); ?>">
						<span class="pa-cat__img">
							<?php echo $pa_thumb ? wp_get_attachment_image( $pa_thumb, 'thumbnail', false, array( 'alt' => '', 'loading' => 'lazy' ) ) : pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
						</span>
						<span class="pa-cat__name"><?php echo esc_html( $pa_c->name ); ?></span>
						<span class="pa-cat__n"><?php echo esc_html( pa_t( 'reviews_count', array( 'sayi' => number_format_i18n( (int) $pa_c->count ) ) ) ); ?></span>
					</a>
				</li>
			<?php endforeach; ?>
		</ul>
	</section>
<?php endif; ?>

<?php if ( $pa_latest ) : ?>
	<section class="pa-wrap pa-sec" aria-labelledby="pa-h-latest">
		<?php pa_section_head( pa_t( 'latest_title' ), pa_shop_url(), 'pa-h-latest' ); ?>
		<div class="pa-grid<?php echo 'compact' === $pa_layout ? ' pa-grid--list' : ''; ?>">
			<?php
			foreach ( $pa_latest as $pa_id ) {
				pa_product_card( $pa_id, 'compact' === $pa_layout ? 'row' : 'card' );
			}
			?>
		</div>
	</section>
<?php endif; ?>

<?php if ( $pa_posts ) : ?>
	<section class="pa-wrap pa-sec" aria-labelledby="pa-h-posts">
		<?php pa_section_head( pa_t( 'posts_title' ), pa_blog_url(), 'pa-h-posts' ); ?>
		<div class="pa-grid pa-grid--3">
			<?php
			foreach ( $pa_posts as $pa_p ) {
				pa_post_card( $pa_p );
			}
			?>
		</div>
	</section>
<?php endif; ?>

<?php if ( ! $pa_featured && ! $pa_latest && ! $pa_posts ) : ?>
	<section class="pa-wrap pa-sec"><p class="pa-empty"><?php echo esc_html( pa_t( 'archive_empty' ) ); ?></p></section>
<?php endif; ?>
<?php
get_footer();
