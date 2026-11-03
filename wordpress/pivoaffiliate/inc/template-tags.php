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
 * başlık hiyerarşisine göre (liste sayfasında H1 altında h2, bölüm H2'si altında h3). Fiyat/puan YOK; platform rozeti
 * (`cards.platform`) ve platform bağlantısı (`cards.buy`) ayardan.
 */
function pa_product_card( int $id, string $variant = 'card', bool $eager = false, string $hl = 'h3' ): void {
	$d = pa_product_data( $id );
	if ( '' === $d['name'] ) {
		return;
	}
	$cat  = pa_product_leaf_cat( $id );
	$size = 'wide' === $variant ? 'woocommerce_single' : 'woocommerce_thumbnail';
	$hl   = 'h2' === $hl ? 'h2' : 'h3';
	$plat = pa_opt( 'cards.platform', true ) ? (string) ( $d['offer']['platform']['name'] ?? $d['platform']['name'] ?? '' ) : '';
	?>
	<article class="pa-card pa-card--<?php echo esc_attr( $variant ); ?>">
		<a class="pa-card__media" href="<?php echo esc_url( $d['permalink'] ); ?>" tabindex="-1" aria-hidden="true">
			<?php
			echo $d['image_id'] // phpcs:ignore WordPress.Security.EscapeOutput
				? wp_get_attachment_image( $d['image_id'], $size, false, array( 'alt' => '', 'loading' => $eager ? 'eager' : 'lazy', 'decoding' => 'async', 'sizes' => 'wide' === $variant ? '(min-width: 900px) 600px, 100vw' : '(min-width: 900px) 280px, 50vw' ) )
				: '<span class="pa-card__ph">' . pa_icon( 'category' ) . '</span>';
			?>
			<?php if ( '' !== $plat ) : ?>
				<span class="pa-card__plat"><?php echo esc_html( $plat ); ?></span>
			<?php endif; ?>
		</a>
		<div class="pa-card__body">
			<?php if ( $cat ) : ?>
				<a class="pa-card__cat" href="<?php echo esc_url( get_term_link( $cat ) ); ?>"><?php echo esc_html( $cat->name ); ?></a>
			<?php endif; ?>
			<<?php echo $hl; // phpcs:ignore WordPress.Security.EscapeOutput -- h2|h3 ?> class="pa-card__title"><a href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( $d['name'] ); ?></a></<?php echo $hl; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
			<?php if ( '' !== $d['verdict'] ) : ?>
				<p class="pa-card__text"><?php echo esc_html( $d['verdict'] ); ?></p>
			<?php endif; ?>
			<div class="pa-card__foot">
				<a class="pa-card__more" href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( pa_t( 'read_review' ) ); ?><?php echo pa_icon( 'arrow-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
				<?php echo pa_opt( 'cards.buy', true ) ? pa_buy_link( $d, 'pa_card_buy', 'pa-btn pa-btn--sm pa-btn--ghost' ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
			</div>
		</div>
	</article>
	<?php
}

/** Blog yazısı kartı. */
function pa_post_card( WP_Post $post, bool $eager = false ): void {
	$cats = get_the_category( $post->ID );
	?>
	<article class="pa-card pa-card--post">
		<?php if ( has_post_thumbnail( $post ) ) : ?>
			<a class="pa-card__media pa-card__media--wide" href="<?php echo esc_url( get_permalink( $post ) ); ?>" tabindex="-1" aria-hidden="true">
				<?php echo get_the_post_thumbnail( $post, 'pa-wide', array( 'alt' => '', 'loading' => $eager ? 'eager' : 'lazy', 'decoding' => 'async', 'sizes' => '(min-width: 900px) 380px, 100vw' ) ); ?>
			</a>
		<?php endif; ?>
		<div class="pa-card__body">
			<?php if ( $cats ) : ?>
				<a class="pa-card__cat" href="<?php echo esc_url( get_category_link( $cats[0] ) ); ?>"><?php echo esc_html( $cats[0]->name ); ?></a>
			<?php endif; ?>
			<h3 class="pa-card__title"><a href="<?php echo esc_url( get_permalink( $post ) ); ?>"><?php echo esc_html( get_the_title( $post ) ); ?></a></h3>
			<p class="pa-card__text"><?php echo esc_html( pa_clip( (string) get_the_excerpt( $post ), 150 ) ); ?></p>
			<div class="pa-card__foot">
				<time class="pa-card__date" datetime="<?php echo esc_attr( get_the_date( 'c', $post ) ); ?>"><?php echo esc_html( get_the_date( '', $post ) ); ?></time>
				<a class="pa-card__more" href="<?php echo esc_url( get_permalink( $post ) ); ?>"><?php echo esc_html( pa_t( 'read_more' ) ); ?><?php echo pa_icon( 'arrow-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
			</div>
		</div>
	</article>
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

/** Arama formu ($id benzersiz olmalı). */
function pa_search_form( string $id = 'pa-s', string $class = '' ): void {
	?>
	<form role="search" method="get" class="pa-search <?php echo esc_attr( $class ); ?>" action="<?php echo esc_url( home_url( '/' ) ); ?>">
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
