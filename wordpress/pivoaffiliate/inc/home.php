<?php
/**
 * Ana sayfa bölümleri (1.2.0). Sıra/görünürlük `home.sections` ("hero,cats,featured,…"; inc/core/settings.php
 * pa_home_sections). Her bölüm `pa_home_<anahtar>()` — verisi yoksa hiçbir şey basmaz. Başlık mimarisi: sayfanın TEK
 * H1'i hero başlığıdır (logo değil); bölüm başlıkları H2, kart başlıkları H3. Fiyat/puan YOK (güvenli mod).
 * Aynı ürün sayfada tekrar etmesin diye gösterilen ürünler `pa_home_seen()` ile izlenir.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/** Sayfada gösterilen ürün kimlikleri (ekle + oku). */
function pa_home_seen( array $add = array() ): array {
	static $seen = array();
	$seen = array_values( array_unique( array_merge( $seen, array_map( 'intval', $add ) ) ) );
	return $seen;
}

/** Ürün kimlikleri (yayında, en yeni önce). */
function pa_home_query( array $args ): array {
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
}

/** Öne çıkanlar (Woo "öne çıkan"; yetmezse en yeniler) — $exclude dışında $n tane. */
function pa_home_featured_ids( int $n, array $exclude = array() ): array {
	if ( $n <= 0 ) {
		return array();
	}
	$fids = function_exists( 'wc_get_featured_product_ids' ) ? array_diff( array_map( 'intval', wc_get_featured_product_ids() ), $exclude ) : array();
	$ids  = $fids ? pa_home_query( array( 'post__in' => array_values( $fids ), 'posts_per_page' => $n, 'orderby' => 'date' ) ) : array();
	if ( count( $ids ) < $n ) {
		$ids = array_merge( $ids, pa_home_query( array( 'posts_per_page' => $n - count( $ids ), 'post__not_in' => array_merge( $exclude, $ids ) ?: array( 0 ) ) ) );
	}
	return $ids;
}

/** Bölüm adresi ayarı: yalnız http(s) / site içi yol. */
function pa_home_url_opt( string $path ): string {
	$u = trim( (string) pa_opt( $path, '' ) );
	return ( '' !== $u && ( preg_match( '#^https?://#i', $u ) || str_starts_with( $u, '/' ) ) ) ? $u : '';
}

/** Hero: giriş slaytı (H1 + metin + düğme, isteğe bağlı görsel) + öne çıkan ürün slaytları; yanda 2 ürün kutusu. */
function pa_home_hero(): void {
	$title = (string) pa_opt( 'home.hero_title', '' );
	$title = '' !== $title ? $title : (string) get_bloginfo( 'name' );
	$text  = (string) pa_opt( 'home.hero_text', '' );
	$text  = '' !== $text ? $text : (string) get_bloginfo( 'description' );
	$img   = pa_home_url_opt( 'home.hero_image' );
	$btn   = (string) pa_opt( 'home.hero_button', '' );
	$btn   = '' !== $btn ? $btn : pa_t( 'hero_cta' );
	$url   = pa_home_url_opt( 'home.hero_url' );
	$url   = '' !== $url ? $url : pa_shop_url();
	$ids   = pa_home_featured_ids( (int) pa_opt( 'home.hero_slides', 4 ) + 2 );
	$side  = array_slice( $ids, -2 );
	$slides = count( $ids ) > 2 ? array_slice( $ids, 0, -2 ) : array();
	if ( count( $ids ) <= 2 ) {
		$side = $ids;
	}
	pa_home_seen( $ids );
	?>
	<section class="pa-wrap pa-hhero<?php echo $side ? ' has-side' : ''; ?>">
		<div class="pa-hhero__main" data-pa-slider>
			<div class="pa-hhero__track" data-pa-track>
				<div class="pa-slide pa-slide--intro<?php echo '' !== $img ? ' has-img' : ''; ?>">
					<?php if ( '' !== $img ) : ?>
						<img class="pa-slide__bg" src="<?php echo esc_url( $img ); ?>" alt="" fetchpriority="high" decoding="async">
					<?php endif; ?>
					<div class="pa-slide__txt">
						<h1 class="pa-slide__h1"><?php echo esc_html( $title ); ?></h1>
						<?php if ( '' !== $text ) : ?>
							<p class="pa-slide__d"><?php echo esc_html( $text ); ?></p>
						<?php endif; ?>
						<a class="pa-btn pa-btn--buy" href="<?php echo esc_url( $url ); ?>"><?php echo esc_html( $btn ); ?><?php echo pa_icon( 'arrow-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
					</div>
				</div>
				<?php foreach ( $slides as $i => $id ) : ?>
					<?php
					$d   = pa_product_data( $id );
					$cat = pa_product_leaf_cat( $id );
					if ( '' === $d['name'] ) {
						continue;
					}
					?>
					<div class="pa-slide">
						<div class="pa-slide__txt">
							<?php if ( $cat ) : ?>
								<span class="pa-slide__cat"><?php echo esc_html( $cat->name ); ?></span>
							<?php endif; ?>
							<p class="pa-slide__t"><?php echo esc_html( $d['name'] ); ?></p>
							<?php if ( '' !== $d['verdict'] ) : ?>
								<p class="pa-slide__d"><?php echo esc_html( pa_clip( $d['verdict'], 140 ) ); ?></p>
							<?php endif; ?>
							<a class="pa-btn pa-btn--buy" href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( pa_t( 'read_review' ) ); ?><?php echo pa_icon( 'arrow-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></a>
						</div>
						<?php if ( $d['image_id'] ) : ?>
							<div class="pa-slide__img"><?php echo wp_get_attachment_image( $d['image_id'], 'woocommerce_single', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '(min-width: 900px) 420px, 60vw' ) ); ?></div>
						<?php endif; ?>
					</div>
				<?php endforeach; ?>
			</div>
			<?php if ( $slides ) : ?>
				<button type="button" class="pa-hhero__nav pa-hhero__nav--prev" data-pa-step="-1"><?php echo pa_icon( 'chevron-left' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'pagination_prev' ) ); ?></span></button>
				<button type="button" class="pa-hhero__nav pa-hhero__nav--next" data-pa-step="1"><?php echo pa_icon( 'chevron-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'pagination_next' ) ); ?></span></button>
				<div class="pa-hhero__dots">
					<?php for ( $i = 0; $i <= count( $slides ); $i++ ) : ?>
						<button type="button" data-pa-dot aria-current="<?php echo 0 === $i ? 'true' : 'false'; ?>"><span class="pa-sr"><?php echo esc_html( (string) ( $i + 1 ) ); ?></span></button>
					<?php endfor; ?>
				</div>
			<?php endif; ?>
		</div>
		<?php if ( $side ) : ?>
			<div class="pa-hhero__side">
				<?php foreach ( $side as $id ) : ?>
					<?php
					$d   = pa_product_data( $id );
					$cat = pa_product_leaf_cat( $id );
					if ( '' === $d['name'] ) {
						continue;
					}
					?>
					<a class="pa-hbox" href="<?php echo esc_url( $d['permalink'] ); ?>">
						<span class="pa-hbox__txt">
							<?php if ( $cat ) : ?>
								<span class="pa-hbox__cat"><?php echo esc_html( $cat->name ); ?></span>
							<?php endif; ?>
							<span class="pa-hbox__t"><?php echo esc_html( $d['name'] ); ?></span>
							<span class="pa-hbox__more"><?php echo esc_html( pa_t( 'read_review' ) ); ?><?php echo pa_icon( 'arrow-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
						</span>
						<?php if ( $d['image_id'] ) : ?>
							<?php echo wp_get_attachment_image( $d['image_id'], 'woocommerce_thumbnail', false, array( 'class' => 'pa-hbox__img', 'alt' => '', 'loading' => 'eager', 'decoding' => 'async' ) ); ?>
						<?php endif; ?>
					</a>
				<?php endforeach; ?>
			</div>
		<?php endif; ?>
	</section>
	<?php
}

/** Kategori şeridi: yuvarlak görsel + ad + inceleme sayısı. */
function pa_home_cats(): void {
	$n    = (int) pa_opt( 'home.categories', 8 );
	$cats = $n > 0 ? array_slice( pa_cat_tree(), 0, $n ) : array();
	if ( ! $cats ) {
		return;
	}
	?>
	<section class="pa-wrap pa-sec pa-hcats" aria-labelledby="pa-h-cats">
		<?php pa_section_head( pa_t( 'categories_title' ), pa_categories_url(), 'pa-h-cats' ); ?>
		<ul class="pa-hcats__list">
			<?php foreach ( $cats as $c ) : ?>
				<li>
					<a class="pa-hcat" href="<?php echo esc_url( $c['url'] ); ?>">
						<span class="pa-hcat__img"><?php echo $c['thumb'] ? wp_get_attachment_image( $c['thumb'], 'woocommerce_thumbnail', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async' ) ) : pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
						<span class="pa-hcat__name"><?php echo esc_html( $c['name'] ); ?></span>
						<span class="pa-hcat__n"><?php echo esc_html( pa_t( 'reviews_count', array( 'sayi' => number_format_i18n( $c['count'] ) ) ) ); ?></span>
					</a>
				</li>
			<?php endforeach; ?>
		</ul>
	</section>
	<?php
}

/** Öne çıkan incelemeler (düzen home.layout). */
function pa_home_featured(): void {
	$layout = (string) pa_opt( 'home.layout', 'editorial' );
	$ids    = pa_home_featured_ids( (int) pa_opt( 'home.featured', 3 ), pa_home_seen() );
	if ( ! $ids ) {
		return;
	}
	pa_home_seen( $ids );
	?>
	<section class="pa-wrap pa-sec" aria-labelledby="pa-h-feat">
		<?php pa_section_head( pa_t( 'featured_title' ), '', 'pa-h-feat' ); ?>
		<div class="pa-feat pa-feat--<?php echo esc_attr( $layout ); ?>">
			<?php
			foreach ( $ids as $i => $id ) {
				pa_product_card( $id, 'editorial' === $layout && 0 === $i ? 'wide' : ( 'compact' === $layout ? 'row' : 'card' ) );
			}
			?>
		</div>
	</section>
	<?php
}

/** Sekmeli liste: En yeniler / Öne çıkanlar / ilk N üst kategori. Paneller önceden çizilir (JS yoksa ilk panel). */
function pa_home_tabs(): void {
	$per  = (int) pa_opt( 'home.tab_items', 8 );
	$tabs = array();
	$new  = pa_home_query( array( 'posts_per_page' => $per ) );
	if ( $new ) {
		$tabs[] = array( pa_t( 'tab_newest' ), $new );
	}
	$fids = function_exists( 'wc_get_featured_product_ids' ) ? array_map( 'intval', wc_get_featured_product_ids() ) : array();
	$feat = $fids ? pa_home_query( array( 'post__in' => $fids, 'posts_per_page' => $per ) ) : array();
	if ( $feat ) {
		$tabs[] = array( pa_t( 'tab_featured' ), $feat );
	}
	foreach ( array_slice( pa_cat_tree(), 0, (int) pa_opt( 'home.tabs', 3 ) ) as $c ) {
		$ids = pa_home_query( array( 'posts_per_page' => $per, 'tax_query' => array( array( 'taxonomy' => 'product_cat', 'field' => 'term_id', 'terms' => $c['id'] ) ) ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
		if ( $ids ) {
			$tabs[] = array( $c['name'], $ids );
		}
	}
	if ( ! $tabs ) {
		return;
	}
	?>
	<section class="pa-wrap pa-sec pa-htabs" aria-labelledby="pa-h-tabs" data-pa-tabs>
		<div class="pa-htabs__head">
			<h2 class="pa-sh__t" id="pa-h-tabs"><?php echo esc_html( pa_t( 'tabs_title' ) ); ?></h2>
			<?php if ( count( $tabs ) > 1 ) : ?>
				<div class="pa-htabs__list" role="tablist" aria-labelledby="pa-h-tabs">
					<?php foreach ( $tabs as $i => $t ) : ?>
						<button type="button" role="tab" id="pa-tab-<?php echo esc_attr( (string) $i ); ?>" aria-controls="pa-tabp-<?php echo esc_attr( (string) $i ); ?>" aria-selected="<?php echo 0 === $i ? 'true' : 'false'; ?>"<?php echo 0 === $i ? '' : ' tabindex="-1"'; ?>><?php echo esc_html( $t[0] ); ?></button>
					<?php endforeach; ?>
				</div>
			<?php endif; ?>
		</div>
		<?php foreach ( $tabs as $i => $t ) : ?>
			<div class="pa-grid" role="tabpanel" id="pa-tabp-<?php echo esc_attr( (string) $i ); ?>" aria-labelledby="pa-tab-<?php echo esc_attr( (string) $i ); ?>"<?php echo 0 === $i ? '' : ' hidden'; ?>>
				<?php
				foreach ( $t[1] as $id ) {
					pa_product_card( $id );
				}
				?>
			</div>
		<?php endforeach; ?>
	</section>
	<?php
}

/** Banner kutuları (ayar: başlık/metin/bağlantı/görsel; başlığı boş olan gizli). */
function pa_home_banners(): void {
	$items = array();
	foreach ( array( 1, 2, 3 ) as $i ) {
		$t = (string) pa_opt( "home.banner{$i}_title", '' );
		if ( '' !== $t ) {
			$items[] = array( $t, (string) pa_opt( "home.banner{$i}_text", '' ), pa_home_url_opt( "home.banner{$i}_url" ), pa_home_url_opt( "home.banner{$i}_image" ) );
		}
	}
	if ( ! $items ) {
		return;
	}
	?>
	<section class="pa-wrap pa-sec pa-hban pa-hban--<?php echo esc_attr( (string) count( $items ) ); ?>">
		<?php foreach ( $items as $i => $b ) : ?>
			<?php $tag = '' !== $b[2] ? 'a' : 'div'; ?>
			<<?php echo $tag; // phpcs:ignore WordPress.Security.EscapeOutput -- a|div ?> class="pa-ban pa-ban--<?php echo esc_attr( (string) ( $i + 1 ) ); ?>"<?php echo '' !== $b[2] ? ' href="' . esc_url( $b[2] ) . '"' : ''; ?>>
				<?php if ( '' !== $b[3] ) : ?>
					<img class="pa-ban__img" src="<?php echo esc_url( $b[3] ); ?>" alt="" loading="lazy" decoding="async">
				<?php endif; ?>
				<span class="pa-ban__txt">
					<span class="pa-ban__t"><?php echo esc_html( $b[0] ); ?></span>
					<?php if ( '' !== $b[1] ) : ?>
						<span class="pa-ban__d"><?php echo esc_html( $b[1] ); ?></span>
					<?php endif; ?>
					<?php if ( '' !== $b[2] ) : ?>
						<span class="pa-ban__more"><?php echo esc_html( pa_t( 'view_all' ) ); ?><?php echo pa_icon( 'arrow-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
					<?php endif; ?>
				</span>
			</<?php echo $tag; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
		<?php endforeach; ?>
	</section>
	<?php
}

/** Son incelemeler (gösterilmeyenlerden). */
function pa_home_latest(): void {
	$n = (int) pa_opt( 'home.latest', 8 );
	if ( $n <= 0 ) {
		return;
	}
	$ids = pa_home_query( array( 'posts_per_page' => $n, 'post__not_in' => pa_home_seen() ?: array( 0 ) ) );
	if ( ! $ids ) {
		return;
	}
	$compact = 'compact' === pa_opt( 'home.layout', 'editorial' );
	?>
	<section class="pa-wrap pa-sec" aria-labelledby="pa-h-latest">
		<?php pa_section_head( pa_t( 'latest_title' ), pa_shop_url(), 'pa-h-latest' ); ?>
		<div class="pa-grid<?php echo $compact ? ' pa-grid--list' : ''; ?>">
			<?php
			foreach ( $ids as $id ) {
				pa_product_card( $id, $compact ? 'row' : 'card' );
			}
			?>
		</div>
	</section>
	<?php
}

/** Marka şeridi (`_vst_brand`; bağlantı = ürünler sayfası marka süzgeci). */
function pa_home_brands(): void {
	$n      = (int) pa_opt( 'home.brands', 12 );
	$brands = $n > 0 ? pa_meta_facet( '_vst_brand', 0, $n ) : array();
	if ( count( $brands ) < 2 ) {
		return;
	}
	?>
	<section class="pa-wrap pa-sec pa-hbrands" aria-labelledby="pa-h-brands">
		<?php pa_section_head( pa_t( 'brands_title' ), '', 'pa-h-brands' ); ?>
		<ul class="pa-hbrands__list">
			<?php foreach ( $brands as $b ) : ?>
				<li><a href="<?php echo esc_url( add_query_arg( 'marka', rawurlencode( $b['name'] ), pa_shop_url() ) ); ?>" rel="nofollow"><span class="pa-hbrands__n"><?php echo esc_html( $b['name'] ); ?></span><span class="pa-hbrands__c"><?php echo esc_html( pa_t( 'reviews_count', array( 'sayi' => number_format_i18n( $b['count'] ) ) ) ); ?></span></a></li>
			<?php endforeach; ?>
		</ul>
	</section>
	<?php
}

/** Blogdan son yazılar. */
function pa_home_posts(): void {
	$n     = (int) pa_opt( 'home.posts', 3 );
	$posts = $n > 0 ? get_posts( array( 'post_type' => 'post', 'posts_per_page' => $n, 'ignore_sticky_posts' => true ) ) : array();
	if ( ! $posts ) {
		return;
	}
	?>
	<section class="pa-wrap pa-sec" aria-labelledby="pa-h-posts">
		<?php pa_section_head( pa_t( 'posts_title' ), pa_blog_url(), 'pa-h-posts' ); ?>
		<div class="pa-grid pa-grid--3">
			<?php
			foreach ( $posts as $p ) {
				pa_post_card( $p );
			}
			?>
		</div>
	</section>
	<?php
}

/** Statik ana sayfanın içeriği (Ayarlar → Okuma → statik sayfa). */
function pa_home_content(): void {
	$front = 'page' === get_option( 'show_on_front' ) ? get_post( (int) get_option( 'page_on_front' ) ) : null;
	if ( ! $front || '' === trim( (string) $front->post_content ) ) {
		return;
	}
	?>
	<section class="pa-wrap pa-sec">
		<div class="pa-prose"><?php echo apply_filters( 'the_content', $front->post_content ); // phpcs:ignore WordPress.Security.EscapeOutput -- the_content. ?></div>
	</section>
	<?php
}

/** Bilgi şeridi: yalnız doğrulanabilir, yanıltıcı olmayan ifadeler (dil paketinden; vaat/indirim YOK). */
function pa_home_trust(): void {
	$icons = array( 1 => 'circle-check', 2 => 'info-circle', 3 => 'external-link', 4 => 'calendar' );
	?>
	<section class="pa-htrust">
		<ul class="pa-wrap pa-htrust__list">
			<?php foreach ( $icons as $i => $ic ) : ?>
				<li><?php echo pa_icon( $ic ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><strong><?php echo esc_html( pa_t( "trust_{$i}_t" ) ); ?></strong><?php echo esc_html( pa_t( "trust_{$i}_d" ) ); ?></span></li>
			<?php endforeach; ?>
		</ul>
	</section>
	<?php
}
