<?php
/**
 * Renk seçenekleri — ürün sayfasında aynı ürünün diğer renkleri (Trendyol/Hepsiburada tarzı kutucuklar).
 *
 * Aileler ADDAN otomatik bulunur (saf kural: Pivomart\ColorVariants — tek renk kelimesi farkı + aynı marka + ortak kategori)
 * ya da PivoXML'de ELLE kurulur (ürün metaları _pm_color_group / _pm_color / _pm_color_hex; group "none" = eşleştirmeye katma;
 * elle grubu olan ürün otomatiğe girmez — ColorVariants::resolve) ve pm_color_variants tablosunda tutulur. Ürün eklenince/değişince/silinince 3 dk sonra (tek iş) ve günde bir kez yeniden
 * hesaplanır; değişen ürünlerin sayfa önbelleği (LiteSpeed) temizlenir. Elle bağlama gerekmez; her ürün kendi sayfasıdır
 * (WooCommerce değişkenli ürün DEĞİL), kutucuk diğer rengin sayfasına gider.
 *
 * Görünüm (Pivomart → Ürün sayfası, PivoXML Site > Tasarım > Pivomart): product.color_style
 *   photo (ürün fotoğrafı) · photo_round (yuvarlak fotoğraf) · photo_name (fotoğraf + ad) · dot (renk noktası) · name (yalnız ad)
 *
 * @package Pivomart
 */

use Pivomart\ColorVariants;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;

const PM_CV_HOOK = 'pm_cv_rebuild';

/* ───────────── Yeniden hesaplama ───────────── */

function pm_cv_schedule(): void {
	if ( ! wp_next_scheduled( PM_CV_HOOK ) ) {
		wp_schedule_single_event( time() + 3 * MINUTE_IN_SECONDS, PM_CV_HOOK );
	}
}

add_action(
	'init',
	static function () {
		if ( get_option( 'pm_cv_dirty' ) ) {
			pm_cv_schedule();
		}
		if ( ! wp_next_scheduled( 'pm_cv_daily' ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', 'pm_cv_daily' );
		}
	},
	30
);
add_action( 'pm_cv_daily', 'pm_cv_schedule' );
add_action( PM_CV_HOOK, 'pm_color_variants_rebuild' );

// Ürün adı / marka / kategori / yayın durumu değişince (PivoXML toplu yayını da) tek bir yeniden hesap planlanır.
foreach ( array( 'woocommerce_new_product', 'woocommerce_update_product', 'trashed_post', 'untrashed_post', 'before_delete_post' ) as $pm_hook ) {
	add_action(
		$pm_hook,
		static function ( $id = 0 ) {
			if ( in_array( current_action(), array( 'woocommerce_new_product', 'woocommerce_update_product' ), true ) || 'product' === get_post_type( (int) $id ) ) {
				pm_cv_schedule();
			}
		}
	);
}

/** Bütün yayındaki ürünlerden aileleri yeniden hesaplar (tek seferde; ~10 bin ürün birkaç saniye). */
function pm_color_variants_rebuild(): void {
	global $wpdb;
	delete_option( 'pm_cv_dirty' );
	$t = $wpdb->prefix . 'pm_color_variants';
	if ( ! Settings::get( 'product.show_colors', true ) ) {
		return;
	}
	// phpcs:disable WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	$rows = $wpdb->get_results( "SELECT ID, post_title FROM {$wpdb->posts} WHERE post_type = 'product' AND post_status = 'publish'", ARRAY_A );
	$meta = $wpdb->get_results( "SELECT post_id, meta_value FROM {$wpdb->postmeta} WHERE meta_key = '_vst_brand' AND meta_value <> ''", OBJECT_K );
	$man  = array();
	foreach ( (array) $wpdb->get_results( "SELECT post_id, meta_key, meta_value FROM {$wpdb->postmeta} WHERE meta_key IN ('_pm_color_group', '_pm_color', '_pm_color_hex') AND meta_value <> ''", ARRAY_A ) as $r ) {
		$man[ (int) $r['post_id'] ][ substr( $r['meta_key'], 4 ) ] = (string) $r['meta_value']; // color_group | color | color_hex
	}
	$tax  = $wpdb->get_results(
		"SELECT tr.object_id, tt.taxonomy, tt.term_id, t.name FROM {$wpdb->term_relationships} tr
		JOIN {$wpdb->term_taxonomy} tt ON tt.term_taxonomy_id = tr.term_taxonomy_id
		JOIN {$wpdb->terms} t ON t.term_id = tt.term_id
		WHERE tt.taxonomy IN ('product_cat', 'product_brand')",
		ARRAY_A
	);
	$cats   = array();
	$brands = array();
	foreach ( (array) $tax as $r ) {
		if ( 'product_cat' === $r['taxonomy'] ) {
			$cats[ (int) $r['object_id'] ][] = (int) $r['term_id'];
		} elseif ( ! isset( $brands[ (int) $r['object_id'] ] ) ) {
			$brands[ (int) $r['object_id'] ] = (string) $r['name'];
		}
	}
	$products = array();
	foreach ( (array) $rows as $r ) {
		$id         = (int) $r['ID'];
		$products[] = array(
			'id'    => $id,
			'name'  => (string) $r['post_title'],
			// Görünen markayla aynı kaynak (pm_display_brand): PivoXML üretici markası, yoksa Woo marka terimi.
			'brand' => isset( $meta[ $id ] ) ? trim( (string) $meta[ $id ]->meta_value ) : ( $brands[ $id ] ?? '' ),
			'cats'  => $cats[ $id ] ?? array(),
			'manual' => isset( $man[ $id ]['color_group'] ) ? array( 'group' => $man[ $id ]['color_group'], 'color' => $man[ $id ]['color'] ?? '', 'hex' => $man[ $id ]['color_hex'] ?? '' ) : null,
		);
	}
	$groups = ColorVariants::resolve( $products );

	$old = array();
	foreach ( (array) $wpdb->get_results( "SELECT product_id, grp, color, hex FROM {$t}", ARRAY_A ) as $r ) {
		$old[ (int) $r['product_id'] ] = $r['grp'] . '|' . $r['color'] . '|' . $r['hex'];
	}
	$wpdb->query( "DELETE FROM {$t}" );
	foreach ( array_chunk( $groups, 500, true ) as $chunk ) {
		$vals = array();
		foreach ( $chunk as $id => $g ) {
			$vals[] = $wpdb->prepare( '(%d, %s, %s, %s)', $id, $g['group'], mb_substr( $g['color'], 0, 60 ), $g['hex'] );
		}
		$wpdb->query( "INSERT INTO {$t} (product_id, grp, color, hex) VALUES " . implode( ',', $vals ) );
	}
	// phpcs:enable
	update_option( 'pm_cv_built', array( 'at' => time(), 'products' => count( $products ), 'grouped' => count( $groups ), 'groups' => count( array_unique( array_column( $groups, 'group' ) ) ) ), false );

	// Ailesi değişen ürünlerin sayfa önbelleği (ailenin tüm üyeleri değiştiği için hepsi listede).
	$changed = array();
	foreach ( $groups as $id => $g ) {
		if ( ( $old[ $id ] ?? '' ) !== $g['group'] . '|' . $g['color'] . '|' . $g['hex'] ) {
			$changed[] = $id;
		}
	}
	$changed = array_merge( $changed, array_keys( array_diff_key( $old, $groups ) ) );
	foreach ( array_slice( $changed, 0, 2000 ) as $id ) {
		wp_cache_delete( 'pm_cv_' . $id, 'pivomart' );
		do_action( 'litespeed_purge_post', $id );
	}
}

/* ───────────── Okuma ───────────── */

/** Ürünün renk ailesi: id => [color, hex] (kendisi dahil; elle grupta PivoXML sırası yok → renk adına göre); ailesi yoksa boş. */
function pm_color_siblings( int $pid ): array {
	$hit = wp_cache_get( 'pm_cv_' . $pid, 'pivomart' );
	if ( is_array( $hit ) ) {
		return $hit;
	}
	global $wpdb;
	$t   = $wpdb->prefix . 'pm_color_variants';
	$grp = $wpdb->get_var( $wpdb->prepare( "SELECT grp FROM {$t} WHERE product_id = %d", $pid ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
	$out = array();
	if ( $grp ) {
		$rows = $wpdb->get_results( $wpdb->prepare( "SELECT product_id, color, hex FROM {$t} WHERE grp = %s ORDER BY color", $grp ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		foreach ( (array) $rows as $r ) {
			$out[ (int) $r['product_id'] ] = array( 'color' => (string) $r['color'], 'hex' => (string) $r['hex'] );
		}
	}
	wp_cache_set( 'pm_cv_' . $pid, $out, 'pivomart', HOUR_IN_SECONDS );
	return $out;
}

/* ───────────── Ürün sayfası ───────────── */

function pm_part_colors(): void {
	global $product;
	if ( ! $product instanceof WC_Product ) {
		return;
	}
	$sib = pm_color_siblings( $product->get_id() );
	if ( count( $sib ) < 2 || ! isset( $sib[ $product->get_id() ] ) ) {
		return;
	}
	$style = (string) Settings::get( 'product.color_style', 'photo' );
	$opts  = array();
	foreach ( $sib as $id => $c ) {
		$p = $id === $product->get_id() ? $product : wc_get_product( $id );
		if ( ! $p || 'publish' !== $p->get_status() || ! $p->is_visible() ) {
			continue;
		}
		$opts[] = array( 'p' => $p, 'color' => $c['color'], 'hex' => $c['hex'], 'current' => $id === $product->get_id() );
	}
	if ( count( $opts ) < 2 ) {
		return;
	}
	$current = $sib[ $product->get_id() ]['color'];
	?>
	<div class="pm-colors pm-colors--<?php echo esc_attr( $style ); ?>">
		<p class="pm-colors__head"><?php echo esc_html( pm_txt( 'pd_color' ) ); ?>: <strong><?php echo esc_html( $current ); ?></strong></p>
		<ul class="pm-colors__list">
			<?php
			foreach ( $opts as $o ) :
				$p     = $o['p'];
				$oos   = ! $p->is_in_stock();
				$title = $o['color'] . ( $oos ? ' — ' . pm_txt( 'pd_color_oos' ) : '' );
				$cls   = 'pm-colors__opt' . ( $o['current'] ? ' is-current' : '' ) . ( $oos ? ' is-oos' : '' );
				$inner = '';
				// Kutucuk rengi: PivoXML'de seçilen (elle grup) yoksa renk adından.
				$sw    = 'dot' === $style ? ( '' !== $o['hex'] ? array( $o['hex'] ) : ColorVariants::swatch( $o['color'] ) ) : array();
				if ( 'dot' === $style && $sw ) {
					$bg     = 2 === count( $sw ) ? 'linear-gradient(135deg,' . $sw[0] . ' 50%,' . $sw[1] . ' 50%)' : $sw[0];
					$inner  = '<span class="pm-colors__dot' . ( 'transparent' === $sw[0] ? ' is-clear' : '' ) . '" style="background:' . esc_attr( $bg ) . '"></span>';
				} elseif ( in_array( $style, array( 'photo', 'photo_round', 'photo_name' ), true ) && $p->get_image_id() ) {
					// 'medium' KIRPILMAZ (oranı korur); galeri küçük resmi kare kırpıldığı için dikey ürünlerin (hesap makinesi
					// vb.) üstü/altı kesiliyordu. Kutuya object-fit: contain ile tamamı sığar.
					$inner = wp_get_attachment_image( $p->get_image_id(), 'medium', false, array( 'class' => 'pm-colors__img', 'alt' => '', 'loading' => 'eager', 'sizes' => '56px' ) );
				}
				// Ad: "Yalnız ad", "Fotoğraf + ad" ya da görsel/renk bulunamayınca (kutucuk boş kalmasın).
				$named = 'name' === $style || 'photo_name' === $style || '' === $inner;
				$cls  .= '' === $inner ? ' is-text' : '';
				?>
				<li>
					<?php if ( $o['current'] ) : ?>
						<span class="<?php echo esc_attr( $cls . ( $named ? ' has-name' : '' ) ); ?>" aria-current="true" title="<?php echo esc_attr( $title ); ?>">
					<?php else : ?>
						<a class="<?php echo esc_attr( $cls . ( $named ? ' has-name' : '' ) ); ?>" href="<?php echo esc_url( $p->get_permalink() ); ?>" title="<?php echo esc_attr( $title ); ?>">
					<?php endif; ?>
						<?php echo $inner; // phpcs:ignore WordPress.Security.EscapeOutput -- wp_get_attachment_image / kaçışlı stil. ?>
						<?php if ( $named ) : ?><span class="pm-colors__name"><?php echo esc_html( $o['color'] ); ?></span><?php else : ?><span class="pm-sr"><?php echo esc_html( $title ); ?></span><?php endif; ?>
					<?php echo $o['current'] ? '</span>' : '</a>'; ?>
				</li>
			<?php endforeach; ?>
		</ul>
	</div>
	<?php
}
