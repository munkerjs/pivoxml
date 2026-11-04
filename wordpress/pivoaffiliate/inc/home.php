<?php
/**
 * Ana sayfa bölümleri (1.2.0; 1.3.0 vitrin tasarımı). Sıra/görünürlük `home.sections` ("hero,cats,featured,…"; inc/core/settings.php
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
	// Küçük katalog: gösterilmemiş inceleme kalmadıysa bölüm boş kalmasın — sayfadakiler yeniden kullanılır.
	if ( ! $ids && $exclude ) {
		$ids = pa_home_featured_ids( $n );
	}
	return $ids;
}

/** Bölüm adresi ayarı: yalnız http(s) / site içi yol. */
function pa_home_url_opt( string $path ): string {
	$u = trim( (string) pa_opt( $path, '' ) );
	return ( '' !== $u && ( preg_match( '#^https?://#i', $u ) || str_starts_with( $u, '/' ) ) ) ? $u : '';
}

/**
 * Sekme başlıklı kutu başlığı (1.3.0): H2 kutunun sol üstünde "sekme" olarak durur; isteğe bağlı sağda "Tümünü gör".
 * Ardından `<div class="pa-box">` gelir (kutuyu çağıran açar/kapatır).
 */
function pa_box_head( string $title, string $url = '', string $id = '', string $more = '' ): void {
	echo '<div class="pa-boxhead"><h2 class="pa-boxhead__t"' . ( '' !== $id ? ' id="' . esc_attr( $id ) . '"' : '' ) . '>' . esc_html( $title ) . '</h2>';
	if ( '' !== $url ) {
		echo '<a class="pa-boxhead__more" href="' . esc_url( $url ) . '">' . esc_html( '' !== $more ? $more : pa_t( 'view_all' ) ) . pa_icon( 'arrow-up-right' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
	}
	echo '</div>';
}

/** Yuvarlak "İncele" düğmesi (vitrin kartları; kartın tamamı zaten bağlantıysa span). */
function pa_round_cta( string $text, string $url = '' ): string {
	$in = pa_icon( 'arrow-up-right' ) . '<span>' . esc_html( $text ) . '</span>';
	return '' !== $url ? '<a class="pa-round" href="' . esc_url( $url ) . '">' . $in . '</a>' : '<span class="pa-round" aria-hidden="true">' . $in . '</span>';
}

/**
 * Hero: kaydırmalı vitrin kartları (masaüstünde yan yana 2, mobilde 1). İlk kart giriş kartıdır (sayfanın TEK H1'i; görsel
 * `home.hero_image` ya da öne çıkan ürünlerin görsellerinden kolaj), ardından öne çıkan ürün kartları (kategori, ad, kısa
 * karar, yuvarlak "İncelemeyi oku"). Kartlar sırayla pastel zeminli; köşesi katlanmış dosya biçiminde.
 */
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
	$ids   = pa_home_featured_ids( (int) pa_opt( 'home.hero_slides', 4 ) );
	pa_home_seen( $ids );
	$collage = array_slice( array_filter( array_map( static fn( $i ) => pa_product_data( $i )['image_id'], $ids ) ), 0, 3 );
	?>
	<section class="pa-hband pa-hband--hero">
		<div class="pa-wrap pa-hhero" data-pa-slider data-pa-auto="<?php echo pa_opt( 'home.hero_autoplay', true ) ? '1' : '0'; ?>">
			<div class="pa-hhero__track" data-pa-track>
				<div class="pa-hcard pa-hcard--intro pa-tint-1">
					<div class="pa-hcard__txt">
						<h1 class="pa-hcard__h1"><?php echo esc_html( $title ); ?></h1>
						<?php if ( '' !== $text ) : ?>
							<p class="pa-hcard__d"><?php echo esc_html( $text ); ?></p>
						<?php endif; ?>
						<?php echo pa_round_cta( $btn, $url ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
					</div>
					<?php if ( '' !== $img ) : ?>
						<div class="pa-hcard__img"><img src="<?php echo esc_url( $img ); ?>" alt="" fetchpriority="high" decoding="async"></div>
					<?php elseif ( $collage ) : ?>
						<div class="pa-hcard__img pa-hcard__img--collage">
							<?php foreach ( $collage as $k => $iid ) : ?>
								<?php echo wp_get_attachment_image( (int) $iid, 'woocommerce_thumbnail', false, array( 'alt' => '', 'class' => 'pa-col pa-col--' . ( $k + 1 ), 'loading' => 'eager', 'decoding' => 'async', 'sizes' => '220px' ) ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
							<?php endforeach; ?>
						</div>
					<?php endif; ?>
				</div>
				<?php foreach ( $ids as $i => $id ) : ?>
					<?php
					$d   = pa_product_data( $id );
					$cat = pa_product_leaf_cat( $id );
					if ( '' === $d['name'] ) {
						continue;
					}
					?>
					<div class="pa-hcard pa-tint-<?php echo esc_attr( (string) ( ( $i + 1 ) % 4 + 1 ) ); ?>">
						<div class="pa-hcard__txt">
							<?php if ( $cat ) : ?>
								<span class="pa-hcard__eye"><?php echo esc_html( $cat->name ); ?></span>
							<?php endif; ?>
							<p class="pa-hcard__t"><a href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( $d['name'] ); ?></a></p>
							<?php if ( '' !== $d['brand'] ) : ?>
								<p class="pa-hcard__brand"><?php echo esc_html( $d['brand'] ); ?></p>
							<?php endif; ?>
							<?php echo pa_round_cta( pa_t( 'read_review' ), $d['permalink'] ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
						</div>
						<?php if ( $d['image_id'] ) : ?>
							<div class="pa-hcard__img"><?php echo wp_get_attachment_image( $d['image_id'], 'woocommerce_single', false, array( 'alt' => '', 'loading' => $i < 1 ? 'eager' : 'lazy', 'decoding' => 'async', 'sizes' => '(min-width: 900px) 300px, 45vw' ) ); ?></div>
						<?php endif; ?>
					</div>
				<?php endforeach; ?>
			</div>
			<?php if ( $ids ) : ?>
				<button type="button" class="pa-hhero__nav pa-hhero__nav--prev" data-pa-step="-1"><?php echo pa_icon( 'chevron-left' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'pagination_prev' ) ); ?></span></button>
				<button type="button" class="pa-hhero__nav pa-hhero__nav--next" data-pa-step="1"><?php echo pa_icon( 'chevron-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'pagination_next' ) ); ?></span></button>
				<div class="pa-hhero__dots">
					<?php for ( $i = 0; $i <= count( $ids ); $i++ ) : ?>
						<button type="button" data-pa-dot aria-current="<?php echo 0 === $i ? 'true' : 'false'; ?>"><span class="pa-sr"><?php echo esc_html( (string) ( $i + 1 ) ); ?></span></button>
					<?php endfor; ?>
				</div>
			<?php endif; ?>
		</div>
	</section>
	<?php
}

/**
 * Popüler kategoriler: kategori kutuları (ad, ilk 3 alt kategori ya da inceleme sayısı, görsel, ok düğmesi) + sağda bir
 * vitrin kutusu (Banner 1 ayarlıysa o, yoksa öne çıkan bir inceleme).
 */
function pa_home_cats(): void {
	$n    = (int) pa_opt( 'home.categories', 8 );
	$cats = $n > 0 ? array_slice( pa_cat_tree(), 0, $n ) : array();
	if ( ! $cats ) {
		return;
	}
	$b1    = (string) pa_opt( 'home.banner1_title', '' );
	$promo = '' === $b1 ? pa_home_featured_ids( 1, pa_home_seen() ) : array();
	pa_home_seen( $promo );
	?>
	<section class="pa-wrap pa-hsec pa-hcats" aria-labelledby="pa-h-cats">
		<?php pa_box_head( pa_t( 'popular_cats' ), pa_categories_url(), 'pa-h-cats', pa_t( 'all_categories_view' ) ); ?>
		<div class="pa-box pa-hcats__box<?php echo ( '' !== $b1 || $promo ) ? ' has-promo' : ''; ?>">
			<ul class="pa-hcats__grid">
				<?php foreach ( $cats as $c ) : ?>
					<li class="pa-ccard">
						<div class="pa-ccard__txt">
							<h3 class="pa-ccard__t"><a href="<?php echo esc_url( $c['url'] ); ?>"><?php echo esc_html( $c['name'] ); ?></a></h3>
							<?php if ( $c['children'] ) : ?>
								<ul class="pa-ccard__subs">
									<?php foreach ( array_slice( $c['children'], 0, 3 ) as $sub ) : ?>
										<li><a href="<?php echo esc_url( $sub['url'] ); ?>"><?php echo esc_html( $sub['name'] ); ?></a></li>
									<?php endforeach; ?>
								</ul>
							<?php else : ?>
								<p class="pa-ccard__n"><?php echo esc_html( pa_t( 'reviews_count', array( 'sayi' => number_format_i18n( $c['count'] ) ) ) ); ?></p>
							<?php endif; ?>
						</div>
						<span class="pa-ccard__img"><?php echo $c['thumb'] ? wp_get_attachment_image( $c['thumb'], 'woocommerce_thumbnail', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '80px' ) ) : pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span>
						<a class="pa-ccard__go" href="<?php echo esc_url( $c['url'] ); ?>"><?php echo pa_icon( 'arrow-up-right' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span class="pa-sr"><?php echo esc_html( pa_t( 'go_category', array( 'kategori' => $c['name'] ) ) ); ?></span></a>
					</li>
				<?php endforeach; ?>
			</ul>
			<?php if ( '' !== $b1 ) : ?>
				<?php pa_home_banner_box( 1, 'pa-promo pa-tint-3' ); ?>
			<?php elseif ( $promo ) : ?>
				<?php pa_home_promo( $promo[0], 'pa-promo pa-tint-3', pa_t( 'spotlight_eyebrow' ) ); ?>
			<?php endif; ?>
		</div>
	</section>
	<?php
}

/** Ürün vitrin kutusu (kategori bölümü yanında, "bu hafta" bölümünde, geniş banner): üst yazı, ad, yuvarlak düğme, görsel. */
function pa_home_promo( int $id, string $class, string $eyebrow ): void {
	$d = pa_product_data( $id );
	if ( '' === $d['name'] ) {
		return;
	}
	?>
	<div class="<?php echo esc_attr( $class ); ?>">
		<div class="pa-promo__txt">
			<span class="pa-promo__eye"><?php echo esc_html( $eyebrow ); ?></span>
			<p class="pa-promo__t"><a href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( $d['name'] ); ?></a></p>
			<?php if ( '' !== $d['verdict'] ) : ?>
				<p class="pa-promo__d"><?php echo esc_html( pa_clip( $d['verdict'], 120 ) ); ?></p>
			<?php endif; ?>
			<?php echo pa_round_cta( pa_t( 'read_review' ), $d['permalink'] ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
		</div>
		<?php if ( $d['image_id'] ) : ?>
			<div class="pa-promo__img"><?php echo wp_get_attachment_image( $d['image_id'], 'woocommerce_single', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '(min-width: 900px) 360px, 70vw' ) ); ?></div>
		<?php endif; ?>
	</div>
	<?php
}

/** Ayarlı banner kutusu (home.banner{n}_*). */
function pa_home_banner_box( int $n, string $class ): void {
	$t   = (string) pa_opt( "home.banner{$n}_title", '' );
	$txt = (string) pa_opt( "home.banner{$n}_text", '' );
	$url = pa_home_url_opt( "home.banner{$n}_url" );
	$img = pa_home_url_opt( "home.banner{$n}_image" );
	$tag = '' !== $url ? 'a' : 'div';
	?>
	<<?php echo $tag; // phpcs:ignore WordPress.Security.EscapeOutput -- a|div ?> class="<?php echo esc_attr( $class ); ?>"<?php echo '' !== $url ? ' href="' . esc_url( $url ) . '"' : ''; ?>>
		<span class="pa-promo__txt">
			<span class="pa-promo__t"><?php echo esc_html( $t ); ?></span>
			<?php if ( '' !== $txt ) : ?>
				<span class="pa-promo__d"><?php echo esc_html( $txt ); ?></span>
			<?php endif; ?>
			<?php echo '' !== $url ? pa_round_cta( pa_t( 'view_all' ) ) : ''; // phpcs:ignore WordPress.Security.EscapeOutput ?>
		</span>
		<?php if ( '' !== $img ) : ?>
			<span class="pa-promo__img"><img src="<?php echo esc_url( $img ); ?>" alt="" loading="lazy" decoding="async"></span>
		<?php endif; ?>
	</<?php echo $tag; // phpcs:ignore WordPress.Security.EscapeOutput ?>>
	<?php
}

/**
 * Öne çıkan inceleme (`home.layout`): editorial = büyük kutu (solda kategori/ad/karar/"kimler için"/düğmeler, ortada
 * büyük görsel, sağda 2 küçük inceleme); grid = eşit kartlar; compact = liste.
 */
function pa_home_featured(): void {
	$layout = (string) pa_opt( 'home.layout', 'editorial' );
	$ids    = pa_home_featured_ids( max( 1, (int) pa_opt( 'home.featured', 3 ) ), pa_home_seen() );
	if ( ! $ids || (int) pa_opt( 'home.featured', 3 ) <= 0 ) {
		return;
	}
	pa_home_seen( $ids );
	?>
	<section class="pa-wrap pa-hsec" aria-labelledby="pa-h-feat">
		<?php pa_box_head( pa_t( 'spotlight_title' ), '', 'pa-h-feat' ); ?>
		<div class="pa-box">
			<?php if ( 'editorial' === $layout ) : ?>
				<?php
				$d   = pa_product_data( $ids[0] );
				$cat = pa_product_leaf_cat( $ids[0] );
				?>
				<div class="pa-feat1<?php echo count( $ids ) > 1 ? ' has-side' : ''; ?>">
					<div class="pa-feat1__main">
						<div class="pa-feat1__txt">
							<?php if ( $cat ) : ?>
								<a class="pa-card__cat" href="<?php echo esc_url( get_term_link( $cat ) ); ?>"><?php echo esc_html( $cat->name ); ?></a>
							<?php endif; ?>
							<h3 class="pa-feat1__t"><a href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo esc_html( $d['name'] ); ?></a></h3>
							<?php if ( '' !== $d['brand'] ) : ?>
								<p class="pa-card__brand"><?php echo pa_icon( 'tag' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><?php echo esc_html( $d['brand'] ); ?></span></p>
							<?php endif; ?>
							<?php if ( '' !== $d['verdict'] ) : ?>
								<p class="pa-feat1__d"><?php echo esc_html( pa_clip( $d['verdict'], 220 ) ); ?></p>
							<?php endif; ?>
							<?php if ( $d['best_for'] ) : ?>
								<ul class="pa-chips">
									<?php foreach ( array_slice( $d['best_for'], 0, 3 ) as $bf ) : ?>
										<li><?php echo pa_icon( 'check' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><?php echo esc_html( $bf ); ?></li>
									<?php endforeach; ?>
								</ul>
							<?php endif; ?>
							<div class="pa-feat1__btns">
								<a class="pa-card__more" href="<?php echo esc_url( $d['permalink'] ); ?>"><?php echo pa_icon( 'news' ); // phpcs:ignore WordPress.Security.EscapeOutput ?><span><?php echo esc_html( pa_t( 'read_review' ) ); ?></span></a>
								<?php echo pa_buy_link( $d, 'pa_card_buy', 'pa-card__buy' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
							</div>
						</div>
						<a class="pa-feat1__img" href="<?php echo esc_url( $d['permalink'] ); ?>" tabindex="-1" aria-hidden="true">
							<?php echo $d['image_id'] ? wp_get_attachment_image( $d['image_id'], 'woocommerce_single', false, array( 'alt' => '', 'loading' => 'lazy', 'decoding' => 'async', 'sizes' => '(min-width: 900px) 420px, 90vw' ) ) : pa_icon( 'category' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
						</a>
					</div>
					<?php if ( count( $ids ) > 1 ) : ?>
						<div class="pa-feat1__side">
							<?php
							foreach ( array_slice( $ids, 1, 3 ) as $id ) {
								pa_mini_card( $id );
							}
							?>
						</div>
					<?php endif; ?>
				</div>
			<?php else : ?>
				<div class="pa-grid<?php echo 'compact' === $layout ? ' pa-grid--list' : ''; ?>">
					<?php
					foreach ( $ids as $id ) {
						pa_product_card( $id, 'compact' === $layout ? 'row' : 'card' );
					}
					?>
				</div>
			<?php endif; ?>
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
	<section class="pa-wrap pa-hsec pa-htabs" aria-labelledby="pa-h-tabs" data-pa-tabs>
		<div class="pa-htabs__head">
			<h2 class="pa-htabs__t" id="pa-h-tabs"><?php echo esc_html( pa_t( 'tabs_title' ) ); ?></h2>
			<div class="pa-htabs__right">
				<?php if ( count( $tabs ) > 1 ) : ?>
					<div class="pa-seg" role="tablist" aria-labelledby="pa-h-tabs">
						<?php foreach ( $tabs as $i => $t ) : ?>
							<button type="button" role="tab" id="pa-tab-<?php echo esc_attr( (string) $i ); ?>" aria-controls="pa-tabp-<?php echo esc_attr( (string) $i ); ?>" aria-selected="<?php echo 0 === $i ? 'true' : 'false'; ?>"<?php echo 0 === $i ? '' : ' tabindex="-1"'; ?>><?php echo esc_html( $t[0] ); ?></button>
						<?php endforeach; ?>
					</div>
				<?php endif; ?>
				<a class="pa-seg__all" href="<?php echo esc_url( pa_shop_url() ); ?>"><?php echo esc_html( pa_t( 'view_all' ) ); ?></a>
			</div>
		</div>
		<?php foreach ( $tabs as $i => $t ) : ?>
			<div class="pa-grid pa-grid--4" role="tabpanel" id="pa-tabp-<?php echo esc_attr( (string) $i ); ?>" aria-labelledby="pa-tab-<?php echo esc_attr( (string) $i ); ?>"<?php echo 0 === $i ? '' : ' hidden'; ?>>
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

/**
 * Geniş banner(lar): ayarlı Banner 2/3 (Banner 1 kategori kutusunun yanında) — biri yoksa "Haftanın incelemesi" olarak
 * henüz gösterilmemiş bir inceleme geniş vitrin olur. Banner 1 ayarlı ama kategori bölümü gizliyse burada gösterilir.
 */
function pa_home_banners(): void {
	$nums = array();
	foreach ( array( 1, 2, 3 ) as $i ) {
		if ( '' !== (string) pa_opt( "home.banner{$i}_title", '' ) && ( 1 !== $i || ! in_array( 'cats', pa_home_section_list( pa_opt( 'home.sections', '' ) ), true ) ) ) {
			$nums[] = $i;
		}
	}
	?>
	<section class="pa-wrap pa-hsec pa-hban pa-hban--<?php echo esc_attr( (string) max( 1, count( $nums ) ) ); ?>">
		<?php if ( $nums ) : ?>
			<?php
			foreach ( $nums as $k => $n ) {
				pa_home_banner_box( $n, 'pa-promo pa-promo--wide pa-tint-' . ( $k % 4 + 1 ) );
			}
			?>
		<?php else : ?>
			<?php
			$id = pa_home_featured_ids( 1, pa_home_seen() );
			if ( $id ) {
				pa_home_seen( $id );
				pa_home_promo( $id[0], 'pa-promo pa-promo--wide pa-tint-0', pa_t( 'spotlight_eyebrow' ) );
			}
			?>
		<?php endif; ?>
	</section>
	<?php
}

/**
 * Bu haftanın öne çıkanları / son incelemeler: solda sekme başlıklı kutuda 2 sütun küçük satır kartları, sağda büyük
 * vitrin kutusu (ilk inceleme). `home.latest` = toplam inceleme sayısı.
 */
function pa_home_latest(): void {
	$n = (int) pa_opt( 'home.latest', 8 );
	if ( $n <= 0 ) {
		return;
	}
	$ids = pa_home_query( array( 'posts_per_page' => min( 7, $n ), 'post__not_in' => pa_home_seen() ?: array( 0 ) ) );
	if ( count( $ids ) < 3 ) {
		$ids = pa_home_query( array( 'posts_per_page' => min( 7, $n ) ) ); // küçük katalog: tekrar gösterilebilir
	}
	if ( ! $ids ) {
		return;
	}
	pa_home_seen( $ids );
	$promo = count( $ids ) > 2 ? array_shift( $ids ) : 0;
	?>
	<section class="pa-hband">
		<div class="pa-wrap pa-hsec pa-hpicks<?php echo $promo ? ' has-promo' : ''; ?>">
			<div class="pa-hpicks__list">
				<?php pa_box_head( pa_t( 'picks_title' ), pa_shop_url(), 'pa-h-latest' ); ?>
				<div class="pa-box pa-hpicks__grid">
					<?php
					foreach ( $ids as $id ) {
						pa_mini_card( $id );
					}
					?>
				</div>
			</div>
			<?php
			if ( $promo ) {
				pa_home_promo( $promo, 'pa-promo pa-promo--tall pa-tint-2', pa_t( 'nav_latest' ) );
			}
			?>
		</div>
	</section>
	<?php
}

/** Markalar (`_vst_brand`; bağlantı = ürünler sayfası marka süzgeci): kutu ızgarası, marka adı + inceleme sayısı. */
function pa_home_brands(): void {
	$n      = (int) pa_opt( 'home.brands', 12 );
	$brands = $n > 0 ? pa_meta_facet( '_vst_brand', 0, $n ) : array();
	if ( count( $brands ) < 2 ) {
		return;
	}
	?>
	<section class="pa-hband">
		<div class="pa-wrap pa-hsec pa-hbrands" aria-labelledby="pa-h-brands">
			<?php pa_box_head( pa_t( 'brands_title' ), '', 'pa-h-brands' ); ?>
			<ul class="pa-box pa-hbrands__list">
				<?php foreach ( $brands as $b ) : ?>
					<li><a href="<?php echo esc_url( add_query_arg( 'marka', rawurlencode( $b['name'] ), pa_shop_url() ) ); ?>" rel="nofollow"><span class="pa-hbrands__n"><?php echo esc_html( $b['name'] ); ?></span><span class="pa-hbrands__c"><?php echo esc_html( pa_t( 'reviews_count', array( 'sayi' => number_format_i18n( $b['count'] ) ) ) ); ?></span></a></li>
				<?php endforeach; ?>
			</ul>
		</div>
	</section>
	<?php
}

/** Blogdan son yazılar (katlanmış köşeli görselli kartlar). */
function pa_home_posts(): void {
	$n     = (int) pa_opt( 'home.posts', 3 );
	$posts = $n > 0 ? get_posts( array( 'post_type' => 'post', 'posts_per_page' => $n, 'ignore_sticky_posts' => true ) ) : array();
	if ( ! $posts ) {
		return;
	}
	?>
	<section class="pa-wrap pa-hsec" aria-labelledby="pa-h-posts">
		<?php pa_box_head( pa_t( 'posts_title' ), pa_blog_url(), 'pa-h-posts' ); ?>
		<div class="pa-pgrid">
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
	<section class="pa-wrap pa-hsec">
		<div class="pa-prose"><?php echo apply_filters( 'the_content', $front->post_content ); // phpcs:ignore WordPress.Security.EscapeOutput -- the_content. ?></div>
	</section>
	<?php
}

/** Bilgi şeridi: yalnız doğrulanabilir, yanıltıcı olmayan ifadeler (dil paketinden; vaat/indirim YOK). */
function pa_home_trust(): void {
	$icons = array( 1 => 'circle-check', 2 => 'info-circle', 3 => 'external-link', 4 => 'calendar' );
	?>
	<section class="pa-wrap pa-hsec pa-htrust">
		<ul class="pa-htrust__list">
			<?php foreach ( $icons as $i => $ic ) : ?>
				<li><span class="pa-htrust__ic"><?php echo pa_icon( $ic ); // phpcs:ignore WordPress.Security.EscapeOutput ?></span><span><strong><?php echo esc_html( pa_t( "trust_{$i}_t" ) ); ?></strong><?php echo esc_html( pa_t( "trust_{$i}_d" ) ); ?></span></li>
			<?php endforeach; ?>
		</ul>
	</section>
	<?php
}
