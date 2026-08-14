<?php
/**
 * WordPress Nav-Menü Yöneticisi — SaaS "Menü Kurucu" için granüler REST uçları.
 *
 * Store-builder'ın idempotent /menu ucu menüyü baştan kurar; bu sınıf İNTERAKTİF kurucu içindir:
 * menüleri listele, öğeleri oku ve TÜM yapıyı tek "save" ile uzlaştır (oluştur/güncelle/sil + sıra + parent).
 *
 * Uçlar (velocity/v1):
 *   GET  /menus                  → menüler + tema konumları + sayfalar
 *   POST /menus                  → menü oluştur {name}
 *   POST /menus/delete           → menü sil {id}
 *   GET  /menus/{id}/items       → menünün öğeleri
 *   POST /menus/{id}/save        → öğeleri uzlaştır {items:[...], location?}
 *
 * Yetki: manage_options (app-password ile @admin sahiptir).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Menus
 */
class VST_Menus {

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	public function perm() {
		return current_user_can( 'manage_options' );
	}

	public function routes() {
		$args = array( 'permission_callback' => array( $this, 'perm' ) );
		register_rest_route( VST_REST_NS, '/menus', array(
			array_merge( $args, array( 'methods' => WP_REST_Server::READABLE, 'callback' => array( $this, 'list_menus' ) ) ),
			array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'create_menu' ) ) ),
		) );
		register_rest_route( VST_REST_NS, '/menus/delete', array(
			array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'delete_menu' ) ) ),
		) );
		register_rest_route( VST_REST_NS, '/menus/(?P<id>\d+)/items', array(
			array_merge( $args, array( 'methods' => WP_REST_Server::READABLE, 'callback' => array( $this, 'get_items' ) ) ),
		) );
		register_rest_route( VST_REST_NS, '/menus/(?P<id>\d+)/save', array(
			array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'save_menu' ) ) ),
		) );
	}

	/* ============================================================ GET /menus */

	public function list_menus() {
		$menus = wp_get_nav_menus();
		$loc   = get_nav_menu_locations();          // [ location_slug => menu_id ]
		$by_menu = array();
		foreach ( (array) $loc as $slug => $mid ) {
			$by_menu[ (int) $mid ][] = (string) $slug;
		}
		$out = array();
		foreach ( (array) $menus as $m ) {
			$out[] = array(
				'id'        => (int) $m->term_id,
				'name'      => (string) $m->name,
				'count'     => (int) $m->count,
				'locations' => isset( $by_menu[ (int) $m->term_id ] ) ? $by_menu[ (int) $m->term_id ] : array(),
			);
		}
		$registered = get_registered_nav_menus(); // [ slug => label ]
		$locations  = array();
		foreach ( (array) $registered as $slug => $label ) {
			$locations[] = array( 'slug' => (string) $slug, 'label' => (string) $label );
		}
		$pages   = array();
		foreach ( (array) get_pages( array( 'sort_column' => 'menu_order,post_title', 'post_status' => 'publish', 'number' => 300 ) ) as $p ) {
			$pages[] = array( 'id' => (int) $p->ID, 'title' => (string) get_the_title( $p ) );
		}
		return rest_ensure_response( array( 'ok' => true, 'menus' => $out, 'locations' => $locations, 'pages' => $pages ) );
	}

	/* ============================================================ POST /menus */

	public function create_menu( WP_REST_Request $r ) {
		$name = sanitize_text_field( (string) $r->get_param( 'name' ) );
		if ( '' === $name ) {
			return new WP_Error( 'vst_bad_input', 'Menü adı gerekli', array( 'status' => 400 ) );
		}
		$existing = get_term_by( 'name', $name, 'nav_menu' );
		if ( $existing && ! is_wp_error( $existing ) ) {
			return rest_ensure_response( array( 'ok' => true, 'id' => (int) $existing->term_id, 'name' => $name, 'existed' => true ) );
		}
		$id = wp_create_nav_menu( $name );
		if ( is_wp_error( $id ) ) {
			return new WP_Error( 'vst_menu_failed', $id->get_error_message(), array( 'status' => 500 ) );
		}
		return rest_ensure_response( array( 'ok' => true, 'id' => (int) $id, 'name' => $name ) );
	}

	/* ============================================================ POST /menus/delete */

	public function delete_menu( WP_REST_Request $r ) {
		$id = (int) $r->get_param( 'id' );
		if ( ! $id ) {
			return new WP_Error( 'vst_bad_input', 'id gerekli', array( 'status' => 400 ) );
		}
		$res = wp_delete_nav_menu( $id );
		if ( is_wp_error( $res ) || false === $res ) {
			return new WP_Error( 'vst_delete_failed', 'Menü silinemedi', array( 'status' => 500 ) );
		}
		VST_Cache::purge_all();
		return rest_ensure_response( array( 'ok' => true ) );
	}

	/* ============================================================ GET /menus/{id}/items */

	public function get_items( WP_REST_Request $r ) {
		$menu_id = (int) $r['id'];
		$items   = wp_get_nav_menu_items( $menu_id );
		if ( false === $items ) {
			return new WP_Error( 'vst_not_found', 'Menü bulunamadı', array( 'status' => 404 ) );
		}
		$out = array();
		foreach ( (array) $items as $it ) {
			$out[] = array(
				'id'       => (int) $it->ID,
				'title'    => (string) $it->title,
				'type'     => (string) $it->type,       // taxonomy | post_type | custom
				'object'   => (string) $it->object,     // product_cat | product_brand | page | custom
				'objectId' => (int) $it->object_id,
				'url'      => (string) $it->url,
				'parent'   => (int) $it->menu_item_parent,
				'order'    => (int) $it->menu_order,
			);
		}
		return rest_ensure_response( array( 'ok' => true, 'items' => $out ) );
	}

	/* ============================================================ POST /menus/{id}/save */

	/**
	 * Öğeleri UZLAŞTIR: gelen `items` (istenen SIRADA, üstler alt öğelerden ÖNCE) → mevcutları güncelle,
	 * yenileri oluştur, listede olmayanları sil. Parent, dizideki İNDEKSLE (`parent_index`) referanslanır
	 * (yeni öğelerin gerçek id'si save sırasında oluşur). location verilirse tema konumuna atanır.
	 */
	public function save_menu( WP_REST_Request $r ) {
		$menu_id = (int) $r['id'];
		$menu    = wp_get_nav_menu_object( $menu_id );
		if ( ! $menu ) {
			return new WP_Error( 'vst_not_found', 'Menü bulunamadı', array( 'status' => 404 ) );
		}
		$items = $r->get_param( 'items' );
		if ( ! is_array( $items ) ) {
			return new WP_Error( 'vst_bad_input', 'items dizisi bekleniyor', array( 'status' => 400 ) );
		}

		$existing_ids = array();
		foreach ( wp_get_nav_menu_items( $menu_id ) ?: array() as $it ) {
			$existing_ids[ (int) $it->ID ] = true;
		}

		$index_to_id = array(); // dizideki indeks → oluşan/güncellenen menü öğesi id
		$kept        = array(); // korunan id'ler (kalanlar silinecek)
		foreach ( $items as $i => $item ) {
			if ( ! is_array( $item ) ) {
				continue;
			}
			$type  = isset( $item['type'] ) ? sanitize_key( (string) $item['type'] ) : '';
			$title = isset( $item['title'] ) ? sanitize_text_field( (string) $item['title'] ) : '';
			$args  = array(
				'menu-item-title'    => $title,
				'menu-item-status'   => 'publish',
				'menu-item-position' => (int) $i + 1,
			);
			if ( 'taxonomy' === $type ) {
				$object = isset( $item['object'] ) ? sanitize_key( (string) $item['object'] ) : 'product_cat';
				if ( ! taxonomy_exists( $object ) ) {
					continue;
				}
				$args['menu-item-type']      = 'taxonomy';
				$args['menu-item-object']    = $object;
				$args['menu-item-object-id'] = (int) ( isset( $item['objectId'] ) ? $item['objectId'] : 0 );
			} elseif ( 'post_type' === $type ) {
				$args['menu-item-type']      = 'post_type';
				$args['menu-item-object']    = isset( $item['object'] ) ? sanitize_key( (string) $item['object'] ) : 'page';
				$args['menu-item-object-id'] = (int) ( isset( $item['objectId'] ) ? $item['objectId'] : 0 );
			} elseif ( 'custom' === $type ) {
				$args['menu-item-type'] = 'custom';
				$args['menu-item-url']  = esc_url_raw( (string) ( isset( $item['url'] ) ? $item['url'] : '' ) );
			} else {
				continue;
			}
			// Parent: dizideki indeks referansı (üstler önce işlendiği için map dolu olur).
			if ( isset( $item['parent_index'] ) && is_numeric( $item['parent_index'] ) && isset( $index_to_id[ (int) $item['parent_index'] ] ) ) {
				$args['menu-item-parent-id'] = (int) $index_to_id[ (int) $item['parent_index'] ];
			} else {
				$args['menu-item-parent-id'] = 0;
			}
			// Mevcut öğe id'si (bu menüye ait) verildiyse GÜNCELLE, yoksa OLUŞTUR.
			$db_id = ( isset( $item['id'] ) && isset( $existing_ids[ (int) $item['id'] ] ) ) ? (int) $item['id'] : 0;
			$res   = wp_update_nav_menu_item( $menu_id, $db_id, $args );
			if ( ! is_wp_error( $res ) && (int) $res > 0 ) {
				$index_to_id[ (int) $i ] = (int) $res;
				$kept[ (int) $res ]      = true;
			}
		}

		// Listede kalmayan mevcut öğeleri sil (kaldırılanlar).
		foreach ( array_keys( $existing_ids ) as $eid ) {
			if ( ! isset( $kept[ (int) $eid ] ) ) {
				wp_delete_post( (int) $eid, true );
			}
		}

		// Tema konumu ataması (opsiyonel). Yalnız temanın KAYITLI konumuna atanır.
		$assigned = false;
		$location = sanitize_key( (string) $r->get_param( 'location' ) );
		if ( '' !== $location ) {
			$registered = array_keys( (array) get_registered_nav_menus() );
			if ( in_array( $location, $registered, true ) ) {
				$locations              = get_theme_mod( 'nav_menu_locations' );
				$locations              = is_array( $locations ) ? $locations : array();
				$locations[ $location ] = $menu_id;
				set_theme_mod( 'nav_menu_locations', $locations );
				$assigned = true;
			}
		}

		VST_Cache::purge_all();
		return rest_ensure_response( array( 'ok' => true, 'saved' => count( $kept ), 'assigned' => $assigned ) );
	}
}
