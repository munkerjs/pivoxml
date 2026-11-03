<?php
/**
 * Uyumlu / bağlantılı ürünler (iki yönlü): yazıcı ↔ etiket, tahta kalemi ↔ mürekkep, makine ↔ sarf…
 *
 * Kaynak: ürün meta "_pm_related" (JSON, biçim: inc/core/Relations.php). PivoXML bu metayı yazar (WP fonksiyonu,
 * eklenti içinden ya da WooCommerce REST meta_data ile); yönetici ürün düzenleme ekranından elle de ekleyebilir.
 * Meta her değiştiğinde pm_relations tablosu o ürün için yeniden yazılır → iki yönlü okuma tek sorgu.
 * Bağlantı SKU ile de verilebilir; ürün henüz yoksa satır SKU ile durur, ürün geldiğinde kendiliğinden eşleşir.
 *
 * Belge: docs/pivoxml-entegrasyon.md
 *
 * @package Pivomart
 */

use Pivomart\Cache;
use Pivomart\Relations;

defined( 'ABSPATH' ) || exit;

/** Bir ürünün satırlarını metadan yeniden yazar. */
function pm_relations_sync( int $product_id ): void {
	global $wpdb;
	$t = $wpdb->prefix . 'pm_relations';
	$wpdb->delete( $t, array( 'product_id' => $product_id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$pos = 0;
	foreach ( Relations::parse( (string) get_post_meta( $product_id, Relations::META, true ) ) as $g ) {
		$rows = array();
		foreach ( $g['ids'] as $id ) {
			$rows[] = array( $id, '' );
		}
		foreach ( $g['skus'] as $sku ) {
			$rows[] = array( 0, $sku );
		}
		foreach ( $rows as $r ) {
			if ( $r[0] === $product_id ) {
				continue;
			}
			$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				$t,
				array(
					'product_id'    => $product_id,
					'related_id'    => $r[0],
					'related_sku'   => $r[1],
					'grp'           => $g['key'],
					'label'         => $g['label'],
					'reverse_label' => $g['reverse_label'],
					'pos'           => $pos++,
				),
				array( '%d', '%d', '%s', '%s', '%s', '%s', '%d' )
			);
		}
	}
	Cache::bump( 'products' );
}

foreach ( array( 'added_post_meta', 'updated_post_meta', 'deleted_post_meta' ) as $pm_hook ) {
	add_action(
		$pm_hook,
		static function ( $meta_id, $object_id, $key ) {
			if ( Relations::META === $key && 'product' === get_post_type( (int) $object_id ) ) {
				pm_relations_sync( (int) $object_id );
			}
		},
		10,
		3
	);
}
add_action(
	'before_delete_post',
	static function ( $post_id ) {
		if ( 'product' === get_post_type( $post_id ) ) {
			global $wpdb;
			$wpdb->delete( $wpdb->prefix . 'pm_relations', array( 'product_id' => (int) $post_id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		}
	}
);

/**
 * Ürün sayfasında gösterilecek gruplar: bu ürünün bağladıkları (başlık = label) + bu ürünü bağlayanlar
 * (başlık = reverse_label, yoksa "Bununla uyumlu ürünler"). Aynı başlıklı gruplar birleşir; stoktakiler önde.
 *
 * @return array<int, array{label:string, ids:int[]}>
 */
function pm_related_groups( WC_Product $p ): array {
	$pid = $p->get_parent_id() ? $p->get_parent_id() : $p->get_id();
	$sku = (string) wc_get_product( $pid )->get_sku();
	$def = pm_txt( 'rel_reverse_default' ); // Panelden değişirse önbellek anahtarı da değişir.
	return Cache::remember(
		'rel-' . $pid . '-' . substr( md5( $def ), 0, 6 ) . '-' . Cache::vary_key( array( 'products' ) ),
		HOUR_IN_SECONDS,
		static function () use ( $pid, $sku, $def ) {
			global $wpdb;
			$t    = $wpdb->prefix . 'pm_relations';
			$fwd  = $wpdb->get_results( $wpdb->prepare( "SELECT related_id, related_sku, label FROM {$t} WHERE product_id = %d ORDER BY pos", $pid ), ARRAY_A ); // phpcs:ignore WordPress.DB
			$rev  = $wpdb->get_results( // phpcs:ignore WordPress.DB
				'' !== $sku
					? $wpdb->prepare( "SELECT product_id, reverse_label FROM {$t} WHERE related_id = %d OR related_sku = %s ORDER BY product_id", $pid, $sku ) // phpcs:ignore WordPress.DB
					: $wpdb->prepare( "SELECT product_id, reverse_label FROM {$t} WHERE related_id = %d ORDER BY product_id", $pid ), // phpcs:ignore WordPress.DB
				ARRAY_A
			);
			$groups = array();
			foreach ( $fwd as $r ) {
				$id = (int) $r['related_id'] ? (int) $r['related_id'] : (int) wc_get_product_id_by_sku( $r['related_sku'] );
				if ( $id ) {
					$groups[ $r['label'] ][] = $id;
				}
			}
			foreach ( $rev as $r ) {
				$label              = '' !== $r['reverse_label'] ? $r['reverse_label'] : $def;
				$groups[ $label ][] = (int) $r['product_id'];
			}
			$out = array();
			foreach ( $groups as $label => $ids ) {
				$in = array();
				$oo = array();
				foreach ( array_unique( $ids ) as $id ) {
					$rp = $id !== $pid ? wc_get_product( $id ) : null;
					if ( ! $rp || 'publish' !== $rp->get_status() || ! $rp->is_visible() ) {
						continue;
					}
					if ( $rp->is_in_stock() ) {
						$in[] = $id;
					} else {
						$oo[] = $id;
					}
				}
				$ids = array_slice( array_merge( $in, $oo ), 0, 24 );
				if ( $ids ) {
					$out[] = array( 'label' => (string) $label, 'ids' => $ids );
				}
			}
			return $out;
		}
	);
}

/** Ürün sayfası kutusu (sepete ekle düğmesinin hemen altında). */
function pm_part_relations(): void {
	global $product;
	if ( ! $product instanceof WC_Product ) {
		return;
	}
	$groups = pm_related_groups( $product );
	if ( ! $groups ) {
		return;
	}
	echo '<section class="pm-rel" data-pm-c="relations" aria-label="Uyumlu ürünler">';
	if ( count( $groups ) > 1 ) {
		echo '<div class="pm-rel__tabs" role="tablist">';
		foreach ( $groups as $i => $g ) {
			echo '<button type="button" role="tab" aria-selected="' . ( 0 === $i ? 'true' : 'false' ) . '" data-rel-tab="' . (int) $i . '">' . esc_html( $g['label'] ) . ' <small>' . count( $g['ids'] ) . '</small></button>';
		}
		echo '</div>';
	}
	foreach ( $groups as $i => $g ) {
		$n = count( $g['ids'] );
		echo '<div class="pm-rel__panel" data-rel-panel="' . (int) $i . '"' . ( 0 === $i ? '' : ' hidden' ) . '>';
		echo '<p class="pm-rel__t">' . pm_icon( 'git-compare' ) . '<span>' . esc_html( $g['label'] ) . '</span><small>' . esc_html( pm_txt( 'rel_count', array( 'adet' => (int) $n ) ) ) . '</small></p>'; // phpcs:ignore WordPress.Security.EscapeOutput
		echo '<ul class="pm-rel__list">';
		foreach ( $g['ids'] as $k => $id ) {
			$rp  = wc_get_product( $id );
			$qty = function_exists( 'pm_card_qty_args' ) ? pm_card_qty_args( $rp ) : null;
			echo '<li class="pm-rel__item' . ( $k >= 4 ? ' is-more' : '' ) . ( $rp->is_in_stock() ? '' : ' is-oos' ) . '">';
			echo '<a class="pm-rel__img" href="' . esc_url( $rp->get_permalink() ) . '" tabindex="-1" aria-hidden="true">' . wp_get_attachment_image( (int) $rp->get_image_id(), PM_IMG, false, array( 'loading' => 'lazy', 'alt' => '', 'sizes' => '64px' ) ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
			echo '<div class="pm-rel__mid"><a class="pm-rel__n" href="' . esc_url( $rp->get_permalink() ) . '">' . esc_html( wp_strip_all_tags( $rp->get_name() ) ) . '</a>';
			echo '<span class="pm-rel__p">' . ( $rp->is_in_stock() ? wp_kses_post( $rp->get_price_html() ) : esc_html( pm_txt( 'rel_oos' ) ) ) . '</span></div>';
			if ( $qty && $rp->is_in_stock() ) {
				echo '<button type="button" class="pm-rel__add add_to_cart_button ajax_add_to_cart" data-product_id="' . (int) $id . '" data-quantity="' . (int) $qty['min'] . '" aria-label="' . esc_attr( sprintf( '%s sepete ekle', wp_strip_all_tags( $rp->get_name() ) ) ) . '">' . pm_icon( 'plus' ) . ( $qty['min'] > 1 ? '<small>' . (int) $qty['min'] . '</small>' : '' ) . '</button>'; // phpcs:ignore WordPress.Security.EscapeOutput
			} else {
				echo '<a class="pm-rel__add" href="' . esc_url( $rp->get_permalink() ) . '" aria-label="Ürüne git">' . pm_icon( 'arrow-right' ) . '</a>'; // phpcs:ignore WordPress.Security.EscapeOutput
			}
			echo '</li>';
		}
		echo '</ul>';
		if ( $n > 4 ) {
			echo '<button type="button" class="pm-rel__all" data-rel-all>' . esc_html( pm_txt( 'rel_all', array( 'adet' => (int) $n ) ) ) . '</button>';
		}
		echo '</div>';
	}
	echo '</section>';
}
/** Özet kancası (adlı: Ürün özeti sırası bunu taşıyabilir). */
function pm_part_relations_hook(): void {
	if ( pm_part_on( 'relations' ) ) {
		pm_part_relations();
	}
}
add_action( 'woocommerce_single_product_summary', 'pm_part_relations_hook', 33 );

/* ───────────── Yönetim: ürün düzenleme → Bağlantılı ürünler sekmesi ───────────── */

add_action(
	'woocommerce_product_options_related',
	static function () {
		global $post;
		$groups = Relations::parse( (string) get_post_meta( $post->ID, Relations::META, true ) );
		$manual = array();
		$label  = '';
		$rev    = '';
		$feed   = array();
		foreach ( $groups as $g ) {
			if ( 'manual' === $g['source'] ) {
				$manual = $g['ids'];
				$label  = $g['label'];
				$rev    = $g['reverse_label'];
			} else {
				$feed[] = $g['label'] . ' (' . ( count( $g['ids'] ) + count( $g['skus'] ) ) . ')';
			}
		}
		?>
		<div class="options_group">
			<p class="form-field">
				<label for="pm_related_ids">Uyumlu ürünler</label>
				<select class="wc-product-search" multiple="multiple" style="width: 50%;" id="pm_related_ids" name="pm_related_ids[]" data-placeholder="Ürün ara…" data-action="woocommerce_json_search_products_and_variations" data-exclude="<?php echo (int) $post->ID; ?>">
					<?php
					foreach ( $manual as $id ) {
						$rp = wc_get_product( $id );
						if ( $rp ) {
							echo '<option value="' . (int) $id . '" selected="selected">' . esc_html( wp_strip_all_tags( $rp->get_formatted_name() ) ) . '</option>';
						}
					}
					?>
				</select>
				<?php echo wc_help_tip( 'İki yönlüdür: burada seçtiğin ürünlerin sayfasında da bu ürün görünür (ör. yazıcı ↔ uyumlu etiketler).' ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
			</p>
			<?php
			woocommerce_wp_text_input( array( 'id' => 'pm_related_label', 'value' => $label, 'label' => 'Bu üründeki başlık', 'placeholder' => 'Uyumlu ürünler (ör. Uyumlu etiketler)' ) );
			woocommerce_wp_text_input( array( 'id' => 'pm_related_reverse', 'value' => $rev, 'label' => 'Bağlanan üründeki başlık', 'placeholder' => 'Bununla uyumlu ürünler (ör. Uyumlu makineler)' ) );
			if ( $feed ) {
				echo '<p class="form-field"><label>PivoXML\'den gelen</label><span>' . esc_html( implode( ' · ', $feed ) ) . '</span></p>';
			}
			?>
		</div>
		<?php
	}
);
add_action(
	'woocommerce_admin_process_product_object',
	static function ( WC_Product $p ) {
		// phpcs:disable WordPress.Security.NonceVerification -- Woo ürün kaydı kendi nonce'unu doğrular.
		if ( ! isset( $_POST['pm_related_label'] ) ) {
			return;
		}
		$ids    = isset( $_POST['pm_related_ids'] ) ? array_map( 'absint', (array) wp_unslash( $_POST['pm_related_ids'] ) ) : array();
		$groups = Relations::with_manual(
			Relations::parse( (string) $p->get_meta( Relations::META ) ),
			$ids,
			sanitize_text_field( wp_unslash( $_POST['pm_related_label'] ) ),
			sanitize_text_field( wp_unslash( $_POST['pm_related_reverse'] ?? '' ) )
		);
		// phpcs:enable
		if ( $groups ) {
			$p->update_meta_data( Relations::META, wp_json_encode( $groups, JSON_UNESCAPED_UNICODE ) );
		} else {
			$p->delete_meta_data( Relations::META );
		}
	}
);
