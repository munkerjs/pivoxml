<?php
/**
 * Blog listesi ve yazı arşivleri (kategori, etiket, yazar, tarih). Ürün araması search.php'de.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
$pm_blog  = (int) get_option( 'page_for_posts' );
$pm_title = is_home() ? ( $pm_blog ? get_the_title( $pm_blog ) : pm_txt( 'blog_title' ) ) : wp_strip_all_tags( get_the_archive_title() );
$pm_desc  = is_home() ? ( $pm_blog ? get_post_field( 'post_excerpt', $pm_blog ) : '' ) : wp_strip_all_tags( get_the_archive_description() );
$pm_cats  = get_categories( array( 'hide_empty' => true, 'number' => 12, 'orderby' => 'count', 'order' => 'DESC' ) );
$pm_cur   = is_category() ? get_queried_object_id() : 0;
$pm_first = is_home() && ! is_paged() && 'magazine' === pm_blog( 'layout' );
?>
<div class="pm-page pm-blog">
	<header class="pm-hero">
		<div class="pm-container">
			<nav class="pm-hero__bc" aria-label="<?php echo esc_attr( pm_txt( 'blog_bc_aria' ) ); ?>"><a href="<?php echo esc_url( home_url( '/' ) ); ?>"><?php echo esc_html( pm_txt( 'blog_bc_home' ) ); ?></a><span aria-hidden="true">/</span><?php if ( ! is_home() && $pm_blog ) : ?><a href="<?php echo esc_url( get_permalink( $pm_blog ) ); ?>"><?php echo esc_html( get_the_title( $pm_blog ) ); ?></a><span aria-hidden="true">/</span><?php endif; ?><span aria-current="page"><?php echo esc_html( $pm_title ); ?></span></nav>
			<h1 class="pm-hero__t"><?php echo esc_html( $pm_title ); ?></h1>
			<?php if ( $pm_desc ) : ?><p class="pm-hero__s"><?php echo esc_html( $pm_desc ); ?></p><?php endif; ?>
		</div>
	</header>
	<div class="pm-container">
		<?php if ( pm_blog( 'cats' ) && count( $pm_cats ) > 1 ) : ?>
			<nav class="pm-blog__cats" aria-label="<?php echo esc_attr( pm_txt( 'blog_cats_aria' ) ); ?>">
				<?php if ( $pm_blog && '' !== pm_txt( 'blog_all' ) ) : ?><a href="<?php echo esc_url( get_permalink( $pm_blog ) ); ?>"<?php echo is_home() ? ' aria-current="page"' : ''; ?>><?php echo esc_html( pm_txt( 'blog_all' ) ); ?></a><?php endif; ?>
				<?php foreach ( $pm_cats as $pm_c ) : ?>
					<a href="<?php echo esc_url( get_category_link( $pm_c ) ); ?>"<?php echo $pm_cur === $pm_c->term_id ? ' aria-current="page"' : ''; ?>><?php echo esc_html( $pm_c->name ); ?></a>
				<?php endforeach; ?>
			</nav>
		<?php endif; ?>
		<?php if ( have_posts() ) : ?>
			<div <?php echo pm_blog_grid_attrs(); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>>
				<?php
				$pm_i = 0;
				while ( have_posts() ) :
					the_post();
					pm_post_card( get_the_ID(), $pm_first && 0 === $pm_i );
					++$pm_i;
				endwhile;
				?>
			</div>
			<?php the_posts_pagination( array( 'class' => 'pm-pagination', 'mid_size' => 1, 'prev_text' => esc_html( pm_txt( 'blog_prev' ) ), 'next_text' => esc_html( pm_txt( 'blog_next' ) ) ) ); ?>
		<?php else : ?>
			<p class="pm-empty"><?php echo esc_html( pm_txt( 'blog_empty' ) ); ?></p>
		<?php endif; ?>
	</div>
</div>
<?php
get_footer();
