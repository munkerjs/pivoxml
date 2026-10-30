<?php
/**
 * Blog yardımcıları: okuma süresi, yazı kartı, stil yükleme.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

/** Blog sayfalarında blog stili (kategori/etiket arşivi, yazı, blog ana sayfası). */
function pm_is_blog(): bool {
	return is_home() || is_singular( 'post' ) || is_category() || is_tag() || ( is_author() ) || ( is_date() );
}
add_filter( 'pm_request_components', static fn( array $ids ) => pm_is_blog() ? array_merge( $ids, array( 'blog' ) ) : $ids );

/** Tahmini okuma süresi (dakika, en az 1). */
function pm_reading_minutes( int $post_id ): int {
	$words = count( preg_split( '/\s+/u', trim( wp_strip_all_tags( (string) get_post_field( 'post_content', $post_id ) ) ) ) ?: array() );
	return max( 1, (int) round( $words / 200 ) );
}

/** Yazı kartı (liste ve "Diğer yazılar"). $big: öne çıkan geniş kart. */
function pm_post_card( int $id, bool $big = false, string $tag = 'h2' ): void {
	$cat  = get_the_category( $id );
	$cat  = $cat ? $cat[0] : null;
	$tag  = in_array( $tag, array( 'h2', 'h3', 'span' ), true ) ? $tag : 'h2';
	?>
	<article class="pm-bcard<?php echo $big ? ' pm-bcard--big' : ''; ?>">
		<a class="pm-bcard__img" href="<?php echo esc_url( get_permalink( $id ) ); ?>" tabindex="-1" aria-hidden="true">
			<?php if ( has_post_thumbnail( $id ) ) : ?>
				<?php echo get_the_post_thumbnail( $id, $big ? 'large' : 'medium_large', array( 'loading' => $big ? 'eager' : 'lazy', 'alt' => '' ) ); ?>
			<?php else : ?>
				<span class="pm-bcard__ph"><?php echo pm_icon( 'notebook' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
			<?php endif; ?>
		</a>
		<div class="pm-bcard__body">
			<?php if ( $cat ) : ?><a class="pm-bcard__cat" href="<?php echo esc_url( get_category_link( $cat ) ); ?>"><?php echo esc_html( $cat->name ); ?></a><?php endif; ?>
			<<?php echo $tag; // phpcs:ignore WordPress.Security.EscapeOutput -- sabit. ?> class="pm-bcard__t"><a href="<?php echo esc_url( get_permalink( $id ) ); ?>"><?php echo esc_html( get_the_title( $id ) ); ?></a></<?php echo $tag; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
			<p class="pm-bcard__ex"><?php echo esc_html( wp_trim_words( get_the_excerpt( $id ), $big ? 36 : 22, '…' ) ); ?></p>
			<p class="pm-bcard__meta"><time datetime="<?php echo esc_attr( get_the_date( 'c', $id ) ); ?>"><?php echo esc_html( get_the_date( 'j F Y', $id ) ); ?></time><?php $pm_rd = pm_txt( 'blog_read', array( 'dk' => pm_reading_minutes( $id ) ) ); ?><?php if ( '' !== $pm_rd ) : ?> · <?php echo esc_html( $pm_rd ); ?><?php endif; ?></p>
		</div>
	</article>
	<?php
}
