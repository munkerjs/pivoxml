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

/**
 * Yazı sayfası sağ kenar çubuğu: kategoriler (yazı sayılı) + son yazılar (küçük görselli). Ayar `blog.single_sidebar`
 * ('right' | 'none'). "Blog Kenar Çubuğu" widget alanı doluysa onun içeriği de en alta eklenir.
 */
function pm_blog_sidebar( int $current ): void {
	$cats   = get_categories( array( 'hide_empty' => true, 'orderby' => 'count', 'order' => 'DESC', 'number' => 12 ) );
	$recent = get_posts( array( 'numberposts' => 5, 'post__not_in' => array( $current ), 'fields' => 'ids', 'ignore_sticky_posts' => true ) );
	?>
	<aside class="pm-article__side" aria-label="<?php echo esc_attr( pm_txt( 'blog_side_aria' ) ); ?>">
		<?php if ( $cats ) : ?>
			<section class="pm-side-box">
				<h2 class="pm-side-box__t"><?php echo esc_html( pm_txt( 'blog_side_cats' ) ); ?></h2>
				<ul class="pm-side-cats">
					<?php foreach ( $cats as $c ) : ?>
						<li><a href="<?php echo esc_url( get_category_link( $c ) ); ?>"><span><?php echo esc_html( $c->name ); ?></span><b><?php echo (int) $c->count; ?></b></a></li>
					<?php endforeach; ?>
				</ul>
			</section>
		<?php endif; ?>
		<?php if ( $recent ) : ?>
			<section class="pm-side-box">
				<h2 class="pm-side-box__t"><?php echo esc_html( pm_txt( 'blog_side_recent' ) ); ?></h2>
				<ul class="pm-side-posts">
					<?php foreach ( $recent as $id ) : ?>
						<li>
							<a class="pm-side-posts__img" href="<?php echo esc_url( get_permalink( $id ) ); ?>" tabindex="-1" aria-hidden="true">
								<?php if ( has_post_thumbnail( $id ) ) : ?><?php echo get_the_post_thumbnail( $id, 'thumbnail', array( 'loading' => 'lazy', 'alt' => '' ) ); ?><?php else : ?><?php echo pm_icon( 'notebook' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php endif; ?>
							</a>
							<div><a class="pm-side-posts__t" href="<?php echo esc_url( get_permalink( $id ) ); ?>"><?php echo esc_html( get_the_title( $id ) ); ?></a><time datetime="<?php echo esc_attr( get_the_date( 'c', $id ) ); ?>"><?php echo esc_html( get_the_date( 'j F Y', $id ) ); ?></time></div>
						</li>
					<?php endforeach; ?>
				</ul>
			</section>
		<?php endif; ?>
		<?php if ( is_active_sidebar( 'pm-blog-sidebar' ) ) : ?><div class="pm-side-widgets"><?php dynamic_sidebar( 'pm-blog-sidebar' ); ?></div><?php endif; ?>
	</aside>
	<?php
}

add_action(
	'widgets_init',
	static function (): void {
		register_sidebar(
			array(
				'id'            => 'pm-blog-sidebar',
				'name'          => 'Blog Kenar Çubuğu',
				'description'   => 'Yazı sayfasının sağındaki kenar çubuğunda, kategoriler ve son yazıların altında görünür.',
				'before_widget' => '<section id="%1$s" class="pm-side-box %2$s">',
				'after_widget'  => '</section>',
				'before_title'  => '<h2 class="pm-side-box__t">',
				'after_title'   => '</h2>',
			)
		);
	}
);
