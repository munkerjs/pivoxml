<?php
/**
 * Mağaza filtreleri + AJAX katalog gezinmesi (WoodMart "AJAX shop" karşılığı).
 *
 * - AJAX gezinme (varsayılan AÇIK, vst_settings.shop_ajax): arşivde kategori/filtre/sıralama/sayfalama tıklamaları
 *   sayfayı yenilemeden `[data-vt-shop-region]` bölgelerini değiştirir (theme.js `vtShopAjax`). URL + geri tuşu korunur;
 *   JS yoksa ya da hata olursa normal bağlantı gibi çalışır. Theme Builder arşiv şablonu da aynı bölge adlarını basar.
 * - Ek filtreler OPT-IN (vst_settings): filter_stock (Stokta olanlar / İndirimdekiler), filter_price (fiyat aralığı,
 *   WooCommerce'in kendi min_price/max_price'ı), filter_attributes (renk/beden… WooCommerce katmanlı gezinme widget'ı).
 *   Varsayılan kapalı: mağaza kenar çubuğu önceden olduğu gibi yalnız kategorileri gösterir.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Ek filtre grubu açık mı (stock|price|attributes). */
function vt_filter_on( $key ) {
	return vt_display( 'filter_' . $key, false );
}

/** Arşivde AJAX gezinme açık mı. */
function vt_shop_ajax_enabled() {
	return vt_display( 'shop_ajax', true );
}

/** URL'de korunan sorgu parametreleri (filtre/sıralama/arama) — sayfa numarası hariç. */
function vt_shop_query_params() {
	$keep = array();
	// phpcs:disable WordPress.Security.NonceVerification.Recommended -- salt-okuma: herkese açık katalog filtreleri
	foreach ( $_GET as $k => $v ) {
		$k = sanitize_key( $k );
		if ( is_array( $v ) ) {
			continue;
		}
		if ( in_array( $k, array( 'min_price', 'max_price', 'orderby', 'rating_filter', 's', 'post_type', 'vt_stock', 'vt_sale' ), true )
			|| 0 === strpos( $k, 'filter_' ) || 0 === strpos( $k, 'query_type_' ) ) {
			$val = wc_clean( wp_unslash( $v ) );
			if ( '' !== $val ) {
				$keep[ $k ] = $val;
			}
		}
	}
	// phpcs:enable
	return $keep;
}

/** Arşivin sayfa numarasız bağlantısı (filtre parametresi YOK). */
function vt_shop_base_link() {
	if ( function_exists( 'is_shop' ) && is_shop() ) {
		$link = get_permalink( wc_get_page_id( 'shop' ) );
		if ( is_search() || ! $link ) {
			$link = home_url( '/' );
		}
	} else {
		$obj  = get_queried_object();
		$link = ( $obj instanceof WP_Term ) ? get_term_link( $obj ) : home_url( '/' );
	}
	return ( is_wp_error( $link ) || ! $link ) ? home_url( '/' ) : $link;
}

/** Arşiv URL'i + mevcut filtreler (sayfa no'suz) — `$set` ekler, `$unset` çıkarır. */
function vt_shop_url( $set = array(), $unset = array() ) {
	$params = array_merge( vt_shop_query_params(), $set );
	foreach ( (array) $unset as $k ) {
		unset( $params[ $k ] );
	}
	return add_query_arg( array_map( 'rawurlencode', $params ), vt_shop_base_link() );
}

/* WooCommerce katmanlı gezinme/fiyat widget'ları kendi bağlantılarını kurarken bizim stok/indirim
 * parametrelerimizi bilmez → bir niteliğe tıklayınca "Stokta olanlar" düşerdi. Bağlantıya geri ekle. */
add_filter(
	'woocommerce_widget_get_current_page_url',
	static function ( $link ) {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended
		foreach ( array( 'vt_stock', 'vt_sale' ) as $k ) {
			if ( ! empty( $_GET[ $k ] ) ) {
				$link = add_query_arg( $k, '1', $link );
			}
		}
		// phpcs:enable
		return $link;
	}
);

/* Ana katalog sorgusuna stok/indirim filtresi. Parametre yalnız URL'den gelir; ayar kapalı olsa da zararsız. */
add_action(
	'woocommerce_product_query',
	static function ( $q ) {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended
		if ( ! empty( $_GET['vt_stock'] ) ) {
			$tax   = (array) $q->get( 'tax_query' );
			$tax[] = array(
				'taxonomy' => 'product_visibility',
				'field'    => 'name',
				'terms'    => array( 'outofstock' ),
				'operator' => 'NOT IN',
			);
			$q->set( 'tax_query', $tax );
		}
		if ( ! empty( $_GET['vt_sale'] ) && function_exists( 'wc_get_product_ids_on_sale' ) ) {
			$sale = array_map( 'intval', wc_get_product_ids_on_sale() );
			$in   = (array) $q->get( 'post__in' );
			$ids  = $in ? array_values( array_intersect( array_map( 'intval', $in ), $sale ) ) : $sale;
			$q->set( 'post__in', $ids ? $ids : array( 0 ) );
		}
		// phpcs:enable
	}
);

/** Kenar çubuğu widget sarmalayıcısı (sidebar-shop.php ile aynı). */
function vt_filter_widget_args() {
	return array( 'before_widget' => '<div class="vt-widget">', 'after_widget' => '</div>', 'before_title' => '<h4 class="vt-widget-title">', 'after_title' => '</h4>' );
}

/** Seçili filtreler: çipler + "Tümünü temizle" (yalnız en az bir filtre varken). */
function vt_shop_active_filters() {
	$p      = vt_shop_query_params();
	$labels = array(
		'vt_stock' => __( 'In stock only', 'velocity-theme' ),
		'vt_sale'  => __( 'On sale', 'velocity-theme' ),
	);
	$chips  = '';
	foreach ( $labels as $k => $label ) {
		if ( ! empty( $p[ $k ] ) ) {
			$chips .= '<a class="vt-fchip" rel="nofollow" href="' . esc_url( vt_shop_url( array(), array( $k ) ) ) . '">' . esc_html( $label ) . '<span aria-hidden="true">&times;</span></a>';
		}
	}
	if ( isset( $p['min_price'] ) || isset( $p['max_price'] ) ) {
		$range  = ( isset( $p['min_price'] ) ? wp_strip_all_tags( wc_price( (float) $p['min_price'] ) ) : '' ) . ' – ' . ( isset( $p['max_price'] ) ? wp_strip_all_tags( wc_price( (float) $p['max_price'] ) ) : '' );
		$chips .= '<a class="vt-fchip" rel="nofollow" href="' . esc_url( vt_shop_url( array(), array( 'min_price', 'max_price' ) ) ) . '">' . esc_html( trim( $range ) ) . '<span aria-hidden="true">&times;</span></a>';
	}
	foreach ( $p as $k => $v ) {
		if ( 0 !== strpos( $k, 'filter_' ) || ! taxonomy_exists( 'pa_' . substr( $k, 7 ) ) ) {
			continue;
		}
		$tax = 'pa_' . substr( $k, 7 );
		foreach ( array_filter( explode( ',', $v ) ) as $slug ) {
			$term = get_term_by( 'slug', $slug, $tax );
			if ( ! $term ) {
				continue;
			}
			$rest   = array_values( array_diff( array_filter( explode( ',', $v ) ), array( $slug ) ) );
			$url    = $rest ? vt_shop_url( array( $k => implode( ',', $rest ) ) ) : vt_shop_url( array(), array( $k, 'query_type_' . substr( $k, 7 ) ) );
			$chips .= '<a class="vt-fchip" rel="nofollow" href="' . esc_url( $url ) . '">' . esc_html( $term->name ) . '<span aria-hidden="true">&times;</span></a>';
		}
	}
	if ( '' === $chips ) {
		return;
	}
	$keep  = array_intersect_key( $p, array_flip( array( 's', 'post_type', 'orderby' ) ) );
	$clear = add_query_arg( array_map( 'rawurlencode', $keep ), vt_shop_base_link() );
	echo '<div class="vt-widget vt-active-filters"><h4 class="vt-widget-title">' . esc_html__( 'Active filters', 'velocity-theme' ) . '</h4>';
	echo '<div class="vt-fchips">' . $chips . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput -- yukarıda kaçışlı kuruldu
	echo '<a class="vt-fclear" rel="nofollow" href="' . esc_url( $clear ) . '">' . esc_html__( 'Clear all', 'velocity-theme' ) . '</a></div>';
}

/** Ek filtre grupları (ayarla açılanlar). sidebar-shop.php kategori widget'ının ALTINDA çağırır. */
function vt_shop_extra_filters() {
	if ( ! function_exists( 'wc_get_attribute_taxonomies' ) ) {
		return;
	}
	vt_shop_active_filters();
	$p = vt_shop_query_params();

	if ( vt_filter_on( 'stock' ) ) {
		echo '<div class="vt-widget vt-filter-avail"><h4 class="vt-widget-title">' . esc_html__( 'Availability', 'velocity-theme' ) . '</h4><ul>';
		foreach ( array( 'vt_stock' => __( 'In stock only', 'velocity-theme' ), 'vt_sale' => __( 'On sale', 'velocity-theme' ) ) as $k => $label ) {
			$on  = ! empty( $p[ $k ] );
			$url = $on ? vt_shop_url( array(), array( $k ) ) : vt_shop_url( array( $k => '1' ) );
			echo '<li><a class="vt-fcheck' . ( $on ? ' is-on' : '' ) . '" rel="nofollow" role="checkbox" aria-checked="' . ( $on ? 'true' : 'false' ) . '" href="' . esc_url( $url ) . '"><span class="vt-fbox" aria-hidden="true"></span>' . esc_html( $label ) . '</a></li>';
		}
		echo '</ul></div>';
	}

	if ( vt_filter_on( 'price' ) ) {
		// GET formunda action'ın sorgu dizesi tarayıcıca atılır → korunan parametreler gizli alan olarak taşınır.
		echo '<div class="vt-widget vt-filter-price"><h4 class="vt-widget-title">' . esc_html__( 'Price', 'velocity-theme' ) . '</h4>';
		echo '<form method="get" class="vt-price-form" action="' . esc_url( vt_shop_base_link() ) . '">';
		foreach ( $p as $k => $v ) {
			if ( 'min_price' !== $k && 'max_price' !== $k ) {
				echo '<input type="hidden" name="' . esc_attr( $k ) . '" value="' . esc_attr( $v ) . '">';
			}
		}
		$cur = get_woocommerce_currency_symbol();
		echo '<div class="vt-price-row">';
		echo '<label><span class="screen-reader-text">' . esc_html__( 'Min price', 'velocity-theme' ) . '</span><input type="number" min="0" step="any" inputmode="decimal" name="min_price" value="' . esc_attr( $p['min_price'] ?? '' ) . '" placeholder="' . esc_attr( sprintf( /* translators: %s: currency symbol */ __( 'Min %s', 'velocity-theme' ), $cur ) ) . '"></label>';
		echo '<span aria-hidden="true">–</span>';
		echo '<label><span class="screen-reader-text">' . esc_html__( 'Max price', 'velocity-theme' ) . '</span><input type="number" min="0" step="any" inputmode="decimal" name="max_price" value="' . esc_attr( $p['max_price'] ?? '' ) . '" placeholder="' . esc_attr( sprintf( /* translators: %s: currency symbol */ __( 'Max %s', 'velocity-theme' ), $cur ) ) . '"></label>';
		echo '</div><button type="submit" class="button vt-price-apply">' . esc_html__( 'Apply', 'velocity-theme' ) . '</button></form></div>';
	}

	if ( vt_filter_on( 'attributes' ) && class_exists( 'WC_Widget_Layered_Nav' ) ) {
		// WooCommerce'in kendi katmanlı gezinmesi: mevcut sonuçlarda değeri olmayan nitelik kendini gizler.
		// Her nitelik ayrı sayım sorgusu demek → en fazla 5 nitelik.
		foreach ( array_slice( wc_get_attribute_taxonomies(), 0, 5 ) as $attr ) {
			the_widget(
				'WC_Widget_Layered_Nav',
				array( 'title' => $attr->attribute_label, 'attribute' => $attr->attribute_name, 'display_type' => 'list', 'query_type' => 'or' ),
				vt_filter_widget_args()
			);
		}
	}
}
