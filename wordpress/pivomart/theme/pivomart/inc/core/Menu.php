<?php
/**
 * Menü ağacı: ilk iki seviye sunucuda (önbellekli) basılır; derin seviyeler statik JSON dosyasından
 * istemcide kurulur. Lider'in 782 öğelik kategori menüsü her sayfanın DOM'unu şişirmez.
 *
 * @package Pivomart
 */

namespace Pivomart;

defined( 'ABSPATH' ) || exit;

final class Menu {

	/** @param array $items [{id,parent,title,url,order,(classes)}] */
	public static function tree( array $items ): array {
		usort( $items, fn( $a, $b ) => ( $a['order'] ?? 0 ) <=> ( $b['order'] ?? 0 ) );
		$by   = array();
		$ids  = array();
		foreach ( $items as $it ) {
			$ids[ (int) $it['id'] ] = true;
		}
		foreach ( $items as $it ) {
			$p          = (int) ( $it['parent'] ?? 0 );
			$p          = isset( $ids[ $p ] ) ? $p : 0;
			$by[ $p ][] = $it;
		}
		$build = function ( int $parent ) use ( &$build, $by ) {
			$out = array();
			foreach ( $by[ $parent ] ?? array() as $it ) {
				// Adı boş öğe (eski temadan kalan ayraç/boş bağlantı) gösterilmez; varsa çocukları bu seviyeye çıkar.
				if ( '' === trim( (string) $it['title'] ) ) {
					$out = array_merge( $out, $build( (int) $it['id'] ) );
					continue;
				}
				$node = array(
					'id'       => (int) $it['id'],
					'title'    => (string) $it['title'],
					'url'      => (string) $it['url'],
					'children' => $build( (int) $it['id'] ),
				);
				if ( ! empty( $it['icon'] ) ) {
					$node['icon'] = (string) $it['icon'];
				}
				$out[] = $node;
			}
			return $out;
		};
		return $build( 0 );
	}

	public static function cut( array $tree, int $depth, int $level = 1 ): array {
		$out = array();
		foreach ( $tree as $n ) {
			$has          = ! empty( $n['children'] );
			$n['more']    = $has && $level >= $depth;
			$n['children'] = ( $has && $level < $depth ) ? self::cut( $n['children'], $depth, $level + 1 ) : array();
			$out[]        = $n;
		}
		return $out;
	}

	/** İstemci JSON'u için kısa biçim: t=başlık, u=adres, c=çocuklar. */
	public static function compact( array $tree ): array {
		$out = array();
		foreach ( $tree as $n ) {
			$o = array( 't' => $n['title'], 'u' => $n['url'] );
			if ( ! empty( $n['children'] ) ) {
				$o['c'] = self::compact( $n['children'] );
			}
			$out[] = $o;
		}
		return $out;
	}

	/** WordPress: konuma atanmış menünün ağacı (önbellekli). */
	public static function get( string $location ): array {
		$locs = get_nav_menu_locations();
		$id   = (int) ( $locs[ $location ] ?? 0 );
		if ( ! $id ) {
			return array();
		}
		return Cache::remember(
			'menu-tree-' . $id . '-' . Cache::version( 'menus' ),
			DAY_IN_SECONDS,
			static function () use ( $id ) {
				$items = array();
				// Konum silinmiş bir menüyü gösteriyorsa wp_get_nav_menu_items false döner ((array) false = [false] → uyarı).
				$list = wp_get_nav_menu_items( $id, array( 'update_post_term_cache' => false ) );
				foreach ( is_array( $list ) ? $list : array() as $mi ) {
					$items[] = array(
						'id'     => (int) $mi->ID,
						'parent' => (int) $mi->menu_item_parent,
						'title'  => wp_strip_all_tags( (string) $mi->title ),
						'url'    => (string) $mi->url,
						'order'  => (int) $mi->menu_order,
					);
				}
				return self::tree( $items );
			}
		);
	}

	public static function menu_id( string $location ): int {
		$locs = get_nav_menu_locations();
		return (int) ( $locs[ $location ] ?? 0 );
	}

	/** Derin menü JSON'u (statik dosya; PHP'siz servis edilir). URL ya da yazılamazsa ''. */
	public static function json_url( string $location ): string {
		$id = self::menu_id( $location );
		if ( ! $id ) {
			return '';
		}
		$up = wp_upload_dir( null, false );
		if ( ! empty( $up['error'] ) ) {
			return '';
		}
		$name = 'menu-' . $id . '-' . Cache::version( 'menus' ) . '.json';
		$dir  = $up['basedir'] . '/pivomart/cache';
		$path = $dir . '/' . $name;
		if ( ! is_file( $path ) ) {
			if ( ! wp_mkdir_p( $dir ) ) {
				return '';
			}
			$json = wp_json_encode( self::compact( self::get( $location ) ), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
			if ( false === file_put_contents( $path, (string) $json, LOCK_EX ) ) {
				return '';
			}
		}
		$url = $up['baseurl'] . '/pivomart/cache/' . $name;
		// Header parça önbelleğe girer: tam adres (http/https) içine donar ve https sayfada "karışık içerik" diye
		// engellenir → menü boş kalır. Aynı alan adındaysa göreli yol yazılır (her protokolde çalışır).
		$host = wp_parse_url( $url, PHP_URL_HOST );
		return ( ! $host || wp_parse_url( home_url(), PHP_URL_HOST ) === $host ) ? (string) wp_make_link_relative( $url ) : $url;
	}
}
