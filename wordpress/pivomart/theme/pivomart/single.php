<?php
/**
 * Blog yazısı: sayfa yolu, başlık, tarih/okuma süresi, öne çıkan görsel, metin, etiketler, paylaş, sağ kenar çubuğu
 * (kategoriler + son yazılar, `blog.single_sidebar`), diğer yazılar.
 * Elementor'la yapılmış yazı olduğu gibi gösterilir.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
$pm_elementor = class_exists( '\Elementor\Plugin' ) && \Elementor\Plugin::$instance->documents->get( get_the_ID() ) && \Elementor\Plugin::$instance->documents->get( get_the_ID() )->is_built_with_elementor();
while ( have_posts() ) :
	the_post();
	if ( $pm_elementor ) {
		the_content();
		continue;
	}
	$pm_blog = (int) get_option( 'page_for_posts' );
	$pm_cat  = get_the_category();
	$pm_cat  = $pm_cat ? $pm_cat[0] : null;
	?>
	<?php
	$pm_img_mode = (string) pm_blog( 'single_image' );
	$pm_body     = apply_filters( 'the_content', get_the_content() ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals -- çekirdek kanca.
	$pm_toc      = array();
	if ( pm_blog( 'single_toc' ) ) {
		list( $pm_body, $pm_toc ) = pm_blog_toc( (string) $pm_body );
	}
	?>
	<?php if ( pm_blog( 'single_progress' ) ) : ?><div class="pm-progress" aria-hidden="true"><i></i></div><?php endif; ?>
	<article class="pm-page pm-blog pm-article" style="<?php echo esc_attr( '--pm-article-fs:' . max( 15, min( 22, (int) pm_blog( 'font_size' ) ) ) . 'px' ); ?>">
		<header class="pm-article__head pm-container">
			<nav class="pm-hero__bc" aria-label="<?php echo esc_attr( pm_txt( 'blog_bc_aria' ) ); ?>"><a href="<?php echo esc_url( home_url( '/' ) ); ?>"><?php echo esc_html( pm_txt( 'blog_bc_home' ) ); ?></a><span aria-hidden="true">/</span><?php if ( $pm_blog ) : ?><a href="<?php echo esc_url( get_permalink( $pm_blog ) ); ?>"><?php echo esc_html( get_the_title( $pm_blog ) ); ?></a><span aria-hidden="true">/</span><?php endif; ?><?php if ( $pm_cat ) : ?><a href="<?php echo esc_url( get_category_link( $pm_cat ) ); ?>"><?php echo esc_html( $pm_cat->name ); ?></a><?php endif; ?></nav>
			<h1 class="pm-article__t"><?php the_title(); ?></h1>
			<p class="pm-article__meta"><time datetime="<?php echo esc_attr( get_the_date( 'c' ) ); ?>"><?php echo esc_html( get_the_date( 'j F Y' ) ); ?></time><?php $pm_upd = get_the_modified_date( 'Ymd' ) > get_the_date( 'Ymd' ) ? pm_txt( 'blog_updated', array( 'tarih' => get_the_modified_date( 'j F Y' ) ) ) : ''; ?><?php if ( '' !== $pm_upd ) : ?> · <?php echo esc_html( $pm_upd ); ?><?php endif; ?><?php $pm_rd = pm_blog( 'read_time' ) ? pm_txt( 'blog_read', array( 'dk' => pm_reading_minutes( get_the_ID() ) ) ) : ''; ?><?php if ( '' !== $pm_rd ) : ?> · <?php echo esc_html( $pm_rd ); ?><?php endif; ?></p>
		</header>
		<?php
		$pm_side    = 'none' !== (string) pm_blog( 'single_sidebar' );
		$pm_has_img = has_post_thumbnail() && 'hidden' !== $pm_img_mode;
		// Kenar çubuğunda "metin genişliğinde" görsel ana sütuna girer; geniş görsel üstte kalır.
		$pm_img_in  = $pm_side && $pm_has_img && 'wide' !== $pm_img_mode;
		?>
		<?php if ( $pm_has_img && ! $pm_img_in ) : ?>
			<figure class="pm-article__img pm-container<?php echo 'wide' === $pm_img_mode ? ' is-wide' : ''; ?>"><?php the_post_thumbnail( 'large', array( 'loading' => 'eager', 'fetchpriority' => 'high' ) ); ?></figure>
		<?php endif; ?>
		<div class="pm-container<?php echo $pm_side ? ' pm-article__layout' : ''; ?>">
			<?php if ( $pm_side ) : ?><div class="pm-article__main"><?php endif; ?>
			<?php if ( $pm_img_in ) : ?>
				<figure class="pm-article__img"><?php the_post_thumbnail( 'large', array( 'loading' => 'eager', 'fetchpriority' => 'high' ) ); ?></figure>
			<?php endif; ?>
			<?php if ( count( $pm_toc ) > 1 ) : ?>
				<nav class="pm-toc" aria-label="<?php echo esc_attr( pm_txt( 'blog_toc' ) ); ?>">
					<p class="pm-toc__t"><?php echo esc_html( pm_txt( 'blog_toc' ) ); ?></p>
					<ol><?php foreach ( $pm_toc as $pm_h ) : ?><li class="pm-toc__l<?php echo (int) $pm_h['l']; ?>"><a href="#<?php echo esc_attr( $pm_h['id'] ); ?>"><?php echo esc_html( $pm_h['t'] ); ?></a></li><?php endforeach; ?></ol>
				</nav>
			<?php endif; ?>
			<div class="pm-content pm-article__body"><?php echo $pm_body; // phpcs:ignore WordPress.Security.EscapeOutput -- the_content çıktısı. ?></div>
			<?php if ( pm_blog( 'single_author' ) ) : ?>
				<?php $pm_au = (int) get_the_author_meta( 'ID' ); ?>
				<aside class="pm-author">
					<?php echo get_avatar( $pm_au, 64, '', '', array( 'class' => 'pm-author__img' ) ); ?>
					<div><p class="pm-author__n"><?php echo esc_html( get_the_author_meta( 'display_name', $pm_au ) ); ?></p><?php $pm_bio = get_the_author_meta( 'description', $pm_au ); ?><?php if ( $pm_bio ) : ?><p class="pm-author__b"><?php echo esc_html( $pm_bio ); ?></p><?php endif; ?></div>
				</aside>
			<?php endif; ?>
			<?php if ( pm_blog( 'single_tags' ) || pm_blog( 'single_share' ) ) : ?>
				<footer class="pm-article__foot">
					<?php if ( pm_blog( 'single_tags' ) ) { the_tags( '<p class="pm-article__tags">', '', '</p>' ); } ?>
					<?php if ( pm_blog( 'single_share' ) ) : ?>
						<button type="button" class="pm-btn pm-btn--sm" data-pm-share data-title="<?php echo esc_attr( get_the_title() ); ?>" data-url="<?php echo esc_url( get_permalink() ); ?>"><?php echo pm_icon( 'share' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pm_txt( 'blog_share' ) ); ?></button>
					<?php endif; ?>
				</footer>
			<?php endif; ?>
			<?php if ( $pm_side ) : ?></div><?php pm_blog_sidebar( (int) get_the_ID() ); ?><?php endif; ?>
		</div>
		<?php
		$pm_n    = max( 0, min( 6, (int) pm_blog( 'single_related' ) ) );
		$pm_more = $pm_n ? get_posts( array( 'numberposts' => $pm_n, 'post__not_in' => array( get_the_ID() ), 'category__in' => $pm_cat ? array( $pm_cat->term_id ) : array(), 'fields' => 'ids' ) ) : array();
		if ( $pm_n && count( $pm_more ) < $pm_n ) {
			$pm_more = array_unique( array_merge( $pm_more, get_posts( array( 'numberposts' => $pm_n, 'post__not_in' => array_merge( array( get_the_ID() ), $pm_more ), 'fields' => 'ids' ) ) ) );
		}
		$pm_more = array_slice( $pm_more, 0, $pm_n );
		if ( $pm_more ) :
			?>
			<section class="pm-container pm-article__more" aria-labelledby="pm-more-t">
				<h2 class="pm-sec-head__t" id="pm-more-t"><?php echo esc_html( pm_txt( 'blog_more' ) ); ?></h2>
				<div <?php echo pm_blog_grid_attrs(); // phpcs:ignore WordPress.Security.EscapeOutput ?>><?php foreach ( $pm_more as $pm_id ) { pm_post_card( (int) $pm_id, false, 'h3' ); } ?></div>
			</section>
		<?php endif; ?>
	</article>
	<?php
endwhile;
get_footer();
