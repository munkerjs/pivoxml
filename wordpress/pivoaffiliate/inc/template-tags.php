<?php
/**
 * Şablon yardımcıları: logo, yol (breadcrumb), kartlar, sayfalama, arama formu.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Logo ya da site adı. */
function pa_logo(): string {
	$name = get_bloginfo( 'name' );
	$id   = (int) get_theme_mod( 'custom_logo' );
	$img  = $id ? wp_get_attachment_image( $id, 'medium', false, array( 'class' => 'pa-logo__img', 'alt' => $name, 'loading' => 'eager', 'decoding' => 'async' ) ) : '';
	return '<a class="pa-logo" href="' . esc_url( home_url( '/' ) ) . '" rel="home">' . ( $img ? $img : '<span class="pa-logo__text">' . esc_html( $name ) . '</span>' ) . '</a>';
}

/** Site tarih biçimi. */
function pa_date( $ts ): string {
	return $ts ? wp_date( (string) get_option( 'date_format' ), (int) $ts ) : '';
}

/**
 * Yol: [ [ad, adres], … ] — ilk öğe ana sayfa olmalı; son öğe bulunulan sayfa (adres yok). Görünür liste + JSON-LD.
 */
function pa_breadcrumbs( array $items ): void {
	if ( count( $items ) < 2 ) {
		return;
	}
	echo '<nav class="pa-bc" aria-label="' . esc_attr( pa_t( 'breadcrumb_label' ) ) . '"><ol>';
	$last = count( $items ) - 1;
	foreach ( array_values( $items ) as $i => $it ) {
		echo '<li>';
		if ( $i < $last && ! empty( $it[1] ) ) {
			echo '<a href="' . esc_url( $it[1] ) . '">' . esc_html( $it[0] ) . '</a>';
		} else {
			echo '<span aria-current="page">' . esc_html( $it[0] ) . '</span>';
		}
		echo '</li>';
	}
	echo '</ol></nav>';
	pa_print_jsonld( pa_jsonld_breadcrumbs( $items ) );
}

/** Ürün kategorisi + ataları → yol öğeleri. */
function pa_term_trail( ?WP_Term $term ): array {
	if ( ! $term ) {
		return array();
	}
	$out = array();
	foreach ( array_reverse( get_ancestors( $term->term_id, $term->taxonomy, 'taxonomy' ) ) as $aid ) {
		$a = get_term( $aid, $term->taxonomy );
		if ( $a instanceof WP_Term ) {
			$out[] = array( $a->name, (string) get_term_link( $a ) );
		}
	}
	$out[] = array( $term->name, (string) get_term_link( $term ) );
	return $out;
}

/** JSON-LD basar (boş dizi → hiçbir şey). */
function pa_print_jsonld( array $data ): void {
	if ( $data ) {
		echo '<script type="application/ld+json">' . wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG ) . "</script>\n"; // phpcs:ignore WordPress.Security.EscapeOutput
	}
}

/**
 * İnceleme kartı (ürün). $variant: card | wide (öne çıkan büyük) | row (liste). $hl: başlık etiketi (h2 | h3) — sayfanın
 * başlık hiyerarşisine göre (liste sayfasında H1 altında h2, bölüm H2'si altında h3). 1.3.0 vitrin kartı: gri görsel alanı +
 * platform rozeti, mavi kategori etiketi, kalın başlık, marka, kısa karar, tam genişlik "İncelemeyi oku" + altta platform
 * bağlantısı. Fiyat/puan YOK; platform rozeti (`cards.platform`) ve platform bağlantısı (`cards.buy`) ayardan.
 */
function pa_product_card( int $id, string $variant = 'card', bool $eager = false, string $hl = 'h3' ): void {
	$d = pa_product_data( $id );
	if ( '' === $d['name'] ) {
		return;
	}
	$cat  = pa_product_leaf_cat( $id );
	// Kırpılmamış boyut: kare küçük görsel (woocommerce_thumbnail) ürünü keser.
	$size = 'woocommerce_single';
	$hl   = 'h2' === $hl ? 'h2' : 'h3';
	$plat = pa_opt( 'cards.platform', true ) ? (string) ( $d['offer']['platform']['name'] ?? $d['platform']['name'] ?? '' ) : '';
	$pkey = sanitize_html_class( (string) ( $d['offer']['platform']['key'] ?? $d['platform']['key'] ?? '' ) );
	?>
	<article class="pa-card pa-card--<?php echo esc_attr( $variant ); ?>">
		<a class="pa-card__media" href="<?php echo esc_url( $d['permalink'] ); ?>" tabindex="-1" aria-hidden="true">
			<?php
			echo $d['image_id'] // phpcs:ignore WordPress.Security.EscapeOutput
				? wp_get_attachment_image( $d['image_id'], $size, false, array( 'alt' => '', 'loading' => $eager ? 'eager' : 'lazy', 'decoding' => 'async', 'sizes' => 'wide' === $variant ? '(min-width: 900px) 600px, 100vw' : '(min-width: 900px) 280px, 50vw' ) )
				: '<span class="pa-card__ph">' . pa_icon( 'category' ) . '</span>';
			?>
			<?php if ( '' !== $plat ) : ?>
				<span class="pa-card__plat<?php echo '' !== $pkey ? ' is-' . esc_attr( $pkey ) : ''; ?>"><?php echo esc_html( $plat ); ?></span>
			<?php endif; ?>
			<?php if ( $d['unavailable'] ) : ?>
				<span class="pa-card__flag"><?php echo esc_html( pa_t( 'card_unavailable' ) ); ?></span>
			<?php endif; ?>
		</a>
		<div class="pa-card__body">
			<?php if ( $cat && pa_opt( 'cards.category', true ) ) : ?>
				<a class="pa-card__cat" href="<?php echo esc_url( get_term_link( $cat ) ); ?>"><?php echo esc_html( $cat->name ); ?></a>
			<?php endif; ?>
			<<?php echo $hl; // phpcs:ignore WordPress.Security.EscapeOutput -- h2|h3 ?> class="pa-card__title"><a href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( $d['name'] ); ?></a></<?php echo $hl; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
			<?php if ( '' !== $d['brand'] && pa_opt( 'cards.brand', true ) ) : ?>
				<p class="pa-card__brand"><?php echo pa_icon( 'tag' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><?php echo esc_html( $d['brand'] ); ?></span></p>
			<?php endif; ?>
			<?php if ( '' !== $d['verdict'] && pa_opt( 'cards.verdict', true ) ) : ?>
				<p class="pa-card__text"><?php echo esc_html( $d['verdict'] ); ?></p>
			<?php endif; ?>
			<div class="pa-card__foot">
				<a class="pa-card__more" href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo pa_icon( 'news' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><?php echo esc_html( pa_t( 'read_review' ) ); ?></span></a>
				<?php echo pa_opt( 'cards.buy', true ) ? pa_buy_link( $d, 'pa_card_buy', 'pa-card__buy' ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
			</div>
		</div>
	</article>
	<?php
}

/**
 * Küçük satır kartı (ana sayfa "öne çıkanlar" listesi, kenar çubukları): metin solda, gri görsel kutusu sağda. Başlık
 * etiketi $hl (h3 | p) — kenar çubuğunda başlık hiyerarşisini bozmasın diye p.
 */
function pa_mini_card( int $id, string $hl = 'h3' ): void {
	$d = pa_product_data( $id );
	if ( '' === $d['name'] ) {
		return;
	}
	$cat = pa_product_leaf_cat( $id );
	$hl  = in_array( $hl, array( 'h3', 'h4', 'p' ), true ) ? $hl : 'h3';
	?>
	<div class="pa-mini">
		<div class="pa-mini__txt">
			<?php if ( $cat ) : ?>
				<span class="pa-mini__cat"><?php echo esc_html( $cat->name ); ?></span>
			<?php endif; ?>
			<<?php echo $hl; // phpcs:ignore WordPress.Security.EscapeOutput ?> class="pa-mini__t"><a href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( $d['name'] ); ?></a></<?php echo $hl; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
			<?php if ( '' !== $d['brand'] ) : ?>
				<span class="pa-mini__b"><?php echo esc_html( $d['brand'] ); ?></span>
			<?php endif; ?>
		</div>
		<a class="pa-mini__img" href="<?php echo esc_url( $d['permalink'] ); ?>" tabindex="-1" aria-hidden="true">
			<?php echo $d['image_id'] ? wp_get_attachment_image( $d['image_id'], 'woocommerce_single', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '96px' ) ) : pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
		</a>
	</div>
	<?php
}

/** Blog yazısı kartı: katlanmış köşeli görsel, "Kategori / tarih", başlık, okuma süresi, "Devamını oku" hap düğmesi. */
function pa_post_card( WP_Post $post, bool $eager = false, string $hl = 'h3' ): void {
	$cats = get_the_category( $post->ID );
	$hl   = 'h2' === $hl ? 'h2' : 'h3';
	?>
	<article class="pa-pcard">
		<a class="pa-pcard__media pa-fold" href="<?php echo esc_url( get_permalink( $post ) ); ?>" tabindex="-1" aria-hidden="true">
			<?php echo has_post_thumbnail( $post ) ? get_the_post_thumbnail( $post, 'pa-wide', array( 'alt' => '', 'loading' => $eager ? 'eager' : 'lazy', 'decoding' => 'async', 'sizes' => '(min-width: 900px) 380px, 100vw' ) ) : '<span class="pa-pcard__ph">' . pa_icon( 'news' ) . '</span>'; // phpcs:ignore WordPress.Security.EscapeOutput ?>
		</a>
		<div class="pa-pcard__body">
			<p class="pa-pcard__meta">
				<?php if ( $cats ) : ?>
					<a href="<?php echo esc_url( get_category_link( $cats[0] ) ); ?>"><?php echo esc_html( $cats[0]->name ); ?></a><span aria-hidden="true">/</span>
				<?php endif; ?>
				<time datetime="<?php echo esc_attr( get_the_date( 'c', $post ) ); ?>"><?php echo esc_html( get_the_date( '', $post ) ); ?></time>
			</p>
			<<?php echo $hl; // phpcs:ignore WordPress.Security.EscapeOutput ?> class="pa-pcard__t"><a href="<?php echo esc_url( get_permalink( $post ) ); ?>"><?php echo esc_html( get_the_title( $post ) ); ?></a></<?php echo $hl; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
			<p class="pa-pcard__sub"><?php echo pa_icon( 'clock' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'reading_time', array( 'dakika' => pa_reading_minutes( (string) $post->post_content ) ) ) ); ?></p>
			<a class="pa-pill" href="<?php echo esc_url( get_permalink( $post ) ); ?>"><?php echo esc_html( pa_t( 'read_more' ) ); ?><?php echo pa_icon( 'arrow-up-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"> — <?php echo esc_html( get_the_title( $post ) ); ?></span></a>
		</div>
	</article>
	<?php
}

/**
 * Kenar çubuğu (blog yazısı, inceleme sayfası, blog listesi): sekme başlıklı kutu içinde son incelemeler, son yazılar,
 * kategoriler (inceleme sayılarıyla). $exclude: gösterilmeyecek ürün/yazı kimliği. Başlıklar p (sayfa hiyerarşisini bozmaz).
 */
function pa_sidebar( int $exclude = 0, string $first = '', array $products = array() ): void {
	$reviews = pa_home_query( array( 'posts_per_page' => 4, 'post__not_in' => array_merge( array( $exclude ?: 0 ), $products ) ) );
	$posts   = get_posts( array( 'post_type' => 'post', 'posts_per_page' => 4, 'post__not_in' => array( $exclude ?: 0 ), 'ignore_sticky_posts' => true ) );
	$cats    = array_slice( pa_cat_tree(), 0, 10 );
	?>
	<aside class="pa-aside">
		<div class="pa-tabbox">
			<p class="pa-tabbox__tab"><?php echo pa_icon( 'adjustments' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( pa_t( 'sidebar_title' ) ); ?></p>
			<div class="pa-tabbox__body">
				<?php echo $first; // phpcs:ignore WordPress.Security.EscapeOutput -- çağıran kaçışlı üretir (ör. "Bu sayfada"). ?>
				<?php if ( $products ) : ?>
					<div class="pa-aside__sec pa-aside__sec--products">
						<p class="pa-aside__h"><?php echo esc_html( pa_t( 'in_this_post' ) ); ?></p>
						<?php
						foreach ( array_slice( $products, 0, 6 ) as $pid ) {
							pa_mini_card( (int) $pid, 'p' );
						}
						?>
					</div>
				<?php endif; ?>
				<?php if ( $reviews ) : ?>
					<div class="pa-aside__sec">
						<p class="pa-aside__h"><?php echo esc_html( pa_t( 'latest_title' ) ); ?></p>
						<?php
						foreach ( $reviews as $rid ) {
							pa_mini_card( $rid, 'p' );
						}
						?>
					</div>
				<?php endif; ?>
				<?php if ( $posts ) : ?>
					<div class="pa-aside__sec">
						<p class="pa-aside__h"><?php echo esc_html( pa_t( 'recent_posts' ) ); ?></p>
						<ul class="pa-aside__posts">
							<?php foreach ( $posts as $p ) : ?>
								<li>
									<a class="pa-aside__thumb" href="<?php echo esc_url( get_permalink( $p ) ); ?>" tabindex="-1" aria-hidden="true"><?php echo has_post_thumbnail( $p ) ? get_the_post_thumbnail( $p, 'thumbnail', array( 'alt' => '', 'loading' => 'lazy' ) ) : pa_icon( 'news' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
									<span><time datetime="<?php echo esc_attr( get_the_date( 'c', $p ) ); ?>"><?php echo esc_html( get_the_date( '', $p ) ); ?></time><a href="<?php echo esc_url( get_permalink( $p ) ); ?>"><?php echo esc_html( get_the_title( $p ) ); ?></a></span>
								</li>
							<?php endforeach; ?>
						</ul>
					</div>
				<?php endif; ?>
				<?php if ( $cats ) : ?>
					<div class="pa-aside__sec">
						<p class="pa-aside__h"><?php echo esc_html( pa_t( 'categories' ) ); ?></p>
						<ul class="pa-aside__cats">
							<?php foreach ( $cats as $c ) : ?>
								<li><a href="<?php echo esc_url( $c['url'] ); ?>"><span><?php echo esc_html( $c['name'] ); ?></span><span class="pa-aside__n"><?php echo esc_html( number_format_i18n( $c['count'] ) ); ?></span></a></li>
							<?php endforeach; ?>
						</ul>
					</div>
				<?php endif; ?>
				<?php pa_ad( 'sidebar' ); ?>
			</div>
		</div>
	</aside>
	<?php
}

/** Ana sorgunun sayfalaması (erişilebilir). */
function pa_pagination(): void {
	$links = paginate_links(
		array(
			'type'      => 'array',
			'mid_size'  => 1,
			'prev_text' => pa_icon( 'chevron-left' ) . '<span class="pa-sr">' . esc_html( pa_t( 'pagination_prev' ) ) . '</span>',
			'next_text' => '<span class="pa-sr">' . esc_html( pa_t( 'pagination_next' ) ) . '</span>' . pa_icon( 'chevron-right' ),
		)
	);
	if ( ! $links ) {
		return;
	}
	echo '<nav class="pa-pager" aria-label="' . esc_attr( pa_t( 'pagination_label' ) ) . '"><ul>';
	foreach ( $links as $l ) {
		echo '<li>' . $l . '</li>'; // phpcs:ignore WordPress.Security.EscapeOutput -- paginate_links çıktısı.
	}
	echo '</ul></nav>';
}

/**
 * Arama formu ($id benzersiz olmalı). $cats: başta kategori seçimi (üst kategoriler; `product_cat` sorgu değişkeni —
 * seçilirse yalnız o kategorinin incelemeleri aranır).
 */
function pa_search_form( string $id = 'pa-s', string $class = '', bool $cats = false ): void {
	$tree = $cats ? pa_cat_tree() : array();
	$cur  = isset( $_GET['product_cat'] ) ? sanitize_title( wp_unslash( (string) $_GET['product_cat'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	?>
	<form role="search" method="get" class="pa-search <?php echo esc_attr( $class ); ?><?php echo $tree ? ' has-cats' : ''; ?>" action="<?php echo esc_url( home_url( '/' ) ); ?>">
		<?php if ( $tree ) : ?>
			<label class="pa-sr" for="<?php echo esc_attr( $id ); ?>-c"><?php echo esc_html( pa_t( 'categories' ) ); ?></label>
			<span class="pa-search__cat">
				<select id="<?php echo esc_attr( $id ); ?>-c" name="product_cat">
					<option value=""><?php echo esc_html( pa_t( 'all_categories' ) ); ?></option>
					<?php foreach ( $tree as $c ) : ?>
						<option value="<?php echo esc_attr( $c['slug'] ?? '' ); ?>"<?php selected( $cur, $c['slug'] ?? '' ); ?>><?php echo esc_html( $c['name'] ); ?></option>
					<?php endforeach; ?>
				</select>
				<?php echo pa_icon( 'chevron-down' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
			</span>
		<?php endif; ?>
		<label class="pa-sr" for="<?php echo esc_attr( $id ); ?>"><?php echo esc_html( pa_t( 'search' ) ); ?></label>
		<input id="<?php echo esc_attr( $id ); ?>" type="search" name="s" value="<?php echo esc_attr( get_search_query() ); ?>" placeholder="<?php echo esc_attr( pa_t( 'search_placeholder' ) ); ?>" autocomplete="off" enterkeyhint="search">
		<button type="submit" class="pa-search__btn"><?php echo pa_icon( 'search' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'search' ) ); ?></span></button>
	</form>
	<?php
}

/** Bölüm başlığı + isteğe bağlı "Tümünü gör". */
function pa_section_head( string $title, string $url = '', string $id = '' ): void {
	echo '<div class="pa-sh"><h2 class="pa-sh__t"' . ( '' !== $id ? ' id="' . esc_attr( $id ) . '"' : '' ) . '>' . esc_html( $title ) . '</h2>';
	if ( '' !== $url ) {
		echo '<a class="pa-sh__more" href="' . esc_url( $url ) . '">' . esc_html( pa_t( 'view_all' ) ) . pa_icon( 'arrow-right' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</div>';
}

/** Ürün listesi adresi (Woo mağaza sayfası; yoksa ürün arşivi). */
function pa_shop_url(): string {
	$id = function_exists( 'wc_get_page_id' ) ? (int) wc_get_page_id( 'shop' ) : 0;
	return $id > 0 ? (string) get_permalink( $id ) : (string) get_post_type_archive_link( 'product' );
}

/** Blog sayfası adresi (yazı sayfası yoksa ''). */
function pa_blog_url(): string {
	$id = (int) get_option( 'page_for_posts' );
	return $id > 0 ? (string) get_permalink( $id ) : '';
}
