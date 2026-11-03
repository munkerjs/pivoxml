<?php
/**
 * Mağaza Kurucu paketi uygulama (PivoXML → eklenti `POST /pivoaffiliate/apply` → pa_apply_package). Biçim ve doğrulama
 * inc/core/package.php'de. Önce TAMAMI doğrulanır; hata varsa hiçbir şey yazılmaz. Bulunamayan menü öğesi (kategori/sayfa
 * henüz yoksa) hata değildir: atlanır ve `missing` içinde raporlanır.
 *
 * Yazılanlar: ayarlar (pa_settings_update), menüler ("PivoAffiliate — Ana menü" / "— Alt menü", konumlara atanır;
 * her uygulamada öğeler baştan kurulur), isteğe bağlı statik ana sayfa + blog sayfası (Ayarlar → Okuma).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

/**
 * @return array{ok:bool,dry:bool,errors:string[],missing:string[],written:array}
 */
function pa_apply_package( $pkg, bool $dry = false ): array {
	$n   = pa_package_normalize( $pkg, pa_text_keys() );
	$res = array( 'ok' => $n['ok'], 'dry' => $dry, 'errors' => $n['errors'], 'missing' => array(), 'written' => array() );
	if ( ! $n['ok'] ) {
		return $res;
	}

	// Menü öğelerini çöz (yazmadan önce; eksikler raporlanır).
	$resolved = array();
	foreach ( $n['menus'] as $loc => $items ) {
		$resolved[ $loc ] = array();
		foreach ( $items as $it ) {
			$r = pa_package_menu_item( $it, $n['front'] );
			if ( null === $r ) {
				$res['missing'][] = $loc . ':' . $it['type'] . ':' . ( $it['slug'] ?? $it['title'] );
				continue;
			}
			if ( false !== $r ) {
				$resolved[ $loc ][] = $r;
			}
		}
	}
	if ( $dry ) {
		return $res;
	}

	if ( $n['settings'] ) {
		$s = pa_settings_update( $n['settings'] );
		if ( is_wp_error( $s ) ) {
			$res['ok']       = false;
			$res['errors'][] = $s->get_error_message();
			return $res;
		}
		$res['written']['settings'] = count( $s['saved'] );
	}

	if ( $n['front'] ) {
		$res['written']['front'] = pa_package_front( $n['front'] );
	}

	$locations = (array) get_theme_mod( 'nav_menu_locations', array() );
	$names     = array( 'primary' => 'PivoAffiliate — Ana menü', 'footer' => 'PivoAffiliate — Alt menü' );
	foreach ( $resolved as $loc => $items ) {
		// Blog öğesi ön sayfa kurulduktan sonra çözülür (blog sayfası yeni oluşmuş olabilir).
		$items = array_values( array_filter( array_map( static fn( $i ) => 'blog' === ( $i['_type'] ?? '' ) ? pa_package_menu_item( array( 'type' => 'blog', 'title' => $i['title'] ), array() ) : $i, $items ) ) );
		$menu  = wp_get_nav_menu_object( $names[ $loc ] );
		$mid   = $menu ? (int) $menu->term_id : (int) wp_create_nav_menu( $names[ $loc ] );
		if ( $mid <= 0 ) {
			continue;
		}
		foreach ( (array) wp_get_nav_menu_items( $mid, array( 'post_status' => 'any' ) ) as $old ) {
			wp_delete_post( (int) $old->ID, true );
		}
		foreach ( $items as $pos => $it ) {
			unset( $it['_type'] );
			wp_update_nav_menu_item( $mid, 0, $it + array( 'menu-item-status' => 'publish', 'menu-item-position' => $pos + 1 ) );
		}
		$locations[ $loc ]          = $mid;
		$res['written']['menus'][] = $loc;
	}
	set_theme_mod( 'nav_menu_locations', $locations );
	do_action( 'litespeed_purge_all' );
	return $res;
}

/**
 * Menü öğesi → wp_update_nav_menu_item argümanları; bulunamazsa null; bilerek atlanırsa (blog yazısı yok) false.
 */
function pa_package_menu_item( array $it, array $front ) {
	switch ( $it['type'] ) {
		case 'cat':
			$t = get_term_by( 'slug', sanitize_title( $it['slug'] ), 'product_cat' );
			if ( ! $t ) {
				return null;
			}
			return array( 'menu-item-type' => 'taxonomy', 'menu-item-object' => 'product_cat', 'menu-item-object-id' => (int) $t->term_id, 'menu-item-title' => '' !== $it['title'] ? $it['title'] : $t->name );
		case 'page':
			$p = get_page_by_path( $it['slug'] );
			if ( ! $p || 'publish' !== $p->post_status ) {
				return null;
			}
			return array( 'menu-item-type' => 'post_type', 'menu-item-object' => 'page', 'menu-item-object-id' => (int) $p->ID, 'menu-item-title' => '' !== $it['title'] ? $it['title'] : $p->post_title );
		case 'shop':
			$id = function_exists( 'wc_get_page_id' ) ? (int) wc_get_page_id( 'shop' ) : 0;
			if ( $id <= 0 ) {
				return null;
			}
			return array( 'menu-item-type' => 'post_type', 'menu-item-object' => 'page', 'menu-item-object-id' => $id, 'menu-item-title' => '' !== $it['title'] ? $it['title'] : get_the_title( $id ) );
		case 'home':
			return array( 'menu-item-type' => 'custom', 'menu-item-url' => home_url( '/' ), 'menu-item-title' => '' !== $it['title'] ? $it['title'] : pa_t( 'home' ) );
		case 'blog':
			// Henüz yayında yazı yoksa menüye boş blog konmaz.
			if ( (int) ( wp_count_posts( 'post' )->publish ?? 0 ) < 1 ) {
				return false;
			}
			$id = (int) get_option( 'page_for_posts' );
			if ( $id <= 0 && ! empty( $front['blog'] ) ) {
				return array( '_type' => 'blog', 'title' => $it['title'] ); // ön sayfa kurulunca çözülecek
			}
			if ( $id <= 0 ) {
				return null;
			}
			return array( 'menu-item-type' => 'post_type', 'menu-item-object' => 'page', 'menu-item-object-id' => $id, 'menu-item-title' => '' !== $it['title'] ? $it['title'] : get_the_title( $id ) );
		case 'custom':
			return array( 'menu-item-type' => 'custom', 'menu-item-url' => $it['url'], 'menu-item-title' => $it['title'] );
	}
	return null;
}

/** Statik ana sayfa + blog sayfası (yoksa oluşturur) ve Okuma ayarları. */
function pa_package_front( array $front ): array {
	$ids = array();
	foreach ( array( 'home', 'blog' ) as $k ) {
		if ( empty( $front[ $k ] ) ) {
			continue;
		}
		$p = get_page_by_path( $front[ $k ]['slug'] );
		if ( $p && 'trash' !== $p->post_status ) {
			if ( 'publish' !== $p->post_status ) {
				wp_update_post( array( 'ID' => $p->ID, 'post_status' => 'publish' ) );
			}
			$ids[ $k ] = (int) $p->ID;
			continue;
		}
		$id = wp_insert_post(
			array(
				'post_type'    => 'page',
				'post_status'  => 'publish',
				'post_title'   => $front[ $k ]['title'],
				'post_name'    => $front[ $k ]['slug'],
				'post_content' => '',
			),
			true
		);
		if ( ! is_wp_error( $id ) ) {
			$ids[ $k ] = (int) $id;
		}
	}
	if ( ! empty( $ids['home'] ) ) {
		update_option( 'show_on_front', 'page' );
		update_option( 'page_on_front', $ids['home'] );
	}
	if ( ! empty( $ids['blog'] ) ) {
		update_option( 'page_for_posts', $ids['blog'] );
	}
	return $ids;
}
