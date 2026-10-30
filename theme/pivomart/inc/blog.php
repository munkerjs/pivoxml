<?php
/**
 * Blog yardımcıları: okuma süresi, yazı kartı, stil yükleme.
 *
 * @package Pivomart
 */

use Pivomart\Settings;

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

/** Blog ayarı (Pivomart → Blog). */
function pm_blog( string $k ) {
	return Settings::get( 'blog.' . $k );
}

/** Blog ızgarası sınıf/stil (düzen, kart stili, sütun, görsel oranı). */
function pm_blog_grid_attrs(): string {
	$layout = in_array( pm_blog( 'layout' ), array( 'grid', 'list', 'magazine' ), true ) ? pm_blog( 'layout' ) : 'magazine';
	$card   = in_array( pm_blog( 'card' ), array( 'shadow', 'border', 'plain', 'overlay' ), true ) ? pm_blog( 'card' ) : 'shadow';
	$ratio  = in_array( pm_blog( 'ratio' ), array( '16/10', '16/9', '4/3', '1/1' ), true ) ? pm_blog( 'ratio' ) : '16/10';
	$cols   = max( 2, min( 4, (int) pm_blog( 'columns' ) ) );
	return 'class="pm-blog__grid pm-blog--' . esc_attr( $layout ) . ' pm-bcards--' . esc_attr( $card ) . '" style="' . esc_attr( '--pm-bcols:' . $cols . ';--pm-bratio:' . str_replace( '/', ' / ', $ratio ) ) . '"';
}

/** Yazı kartı (liste ve "Diğer yazılar"). $big: öne çıkan geniş kart. */
function pm_post_card( int $id, bool $big = false, string $tag = 'h2' ): void {
	$cat  = pm_blog( 'cats' ) ? get_the_category( $id ) : array();
	$cat  = $cat ? $cat[0] : null;
	$tag  = in_array( $tag, array( 'h2', 'h3', 'span' ), true ) ? $tag : 'h2';
	$meta = array();
	if ( pm_blog( 'date' ) ) {
		$meta[] = '<time datetime="' . esc_attr( get_the_date( 'c', $id ) ) . '">' . esc_html( get_the_date( 'j F Y', $id ) ) . '</time>';
	}
	if ( pm_blog( 'author' ) ) {
		$meta[] = esc_html( get_the_author_meta( 'display_name', (int) get_post_field( 'post_author', $id ) ) );
	}
	$rd = pm_blog( 'read_time' ) ? pm_txt( 'blog_read', array( 'dk' => pm_reading_minutes( $id ) ) ) : '';
	if ( '' !== $rd ) {
		$meta[] = esc_html( $rd );
	}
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
			<?php if ( pm_blog( 'excerpt' ) ) : ?><p class="pm-bcard__ex"><?php echo esc_html( wp_trim_words( get_the_excerpt( $id ), $big ? 36 : 22, '…' ) ); ?></p><?php endif; ?>
			<?php if ( $meta ) : ?><p class="pm-bcard__meta"><?php echo implode( ' · ', $meta ); // phpcs:ignore WordPress.Security.EscapeOutput -- parçalar kaçışlı. ?></p><?php endif; ?>
		</div>
	</article>
	<?php
}

/**
 * İçindekiler: yazının H2/H3 başlıklarına kimlik verir ve listesini döndürür.
 *
 * @return array{0:string,1:array<int,array{id:string,t:string,l:int}>} [içerik, başlıklar]
 */
function pm_blog_toc( string $html ): array {
	$items = array();
	$used  = array();
	$html  = (string) preg_replace_callback(
		'#<h([23])([^>]*)>(.*?)</h\1>#is',
		static function ( $m ) use ( &$items, &$used ) {
			$text = trim( wp_strip_all_tags( $m[3] ) );
			if ( '' === $text ) {
				return $m[0];
			}
			if ( preg_match( '/\sid=["\']([^"\']+)["\']/i', $m[2], $idm ) ) {
				$id = $idm[1];
			} else {
				$base = sanitize_title( $text ) ?: 'baslik';
				$id   = $base;
				for ( $i = 2; isset( $used[ $id ] ); $i++ ) {
					$id = $base . '-' . $i;
				}
				$m[2] .= ' id="' . esc_attr( $id ) . '"';
			}
			$used[ $id ] = true;
			$items[]     = array( 'id' => $id, 't' => $text, 'l' => (int) $m[1] );
			return '<h' . $m[1] . $m[2] . '>' . $m[3] . '</h' . $m[1] . '>';
		},
		$html
	);
	return array( $html, $items );
}
