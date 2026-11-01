<?php
/**
 * Görselsiz yönetilen banner: ürün fotoğrafları kaynaktan (stokta + görselli) gelir, metin/renk panelden.
 * Fiyat/indirim iddiası yazılmaz (Merchant: yanıltıcı beyan riski yok); yalnız gerçek ürün görselleri.
 *
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$title = Facts::text( (string) $props['title'] );
// Görsel banner: yüklenen görsel olduğu gibi (doğal oranında → kayma yok), metin yalnız alt metin olarak.
if ( (int) $props['image'] ) {
	$url = $props['link']['url'] ?? '';
	Render::variant( $component, 'image', array( 'p' => $props, 'title' => (string) $title, 'url' => $url, 'lcp' => 'hero' === $variant ) );
	return;
}
if ( ! $title ) {
	return;
}
$imgs = array();
$want = (int) $props['count'];
if ( $want > 0 && function_exists( 'pm_source_ids' ) ) {
	$src          = $props['source'];
	$src['limit'] = max( 12, $want * 4 );
	foreach ( pm_source_ids( $src ) as $id ) {
		$p = wc_get_product( $id );
		if ( $p && $p->get_image_id() && 'instock' === $p->get_stock_status() && $p->is_visible() ) { // Ön siparişe açık/tükenen ürün bannerda gösterilmez.
			$imgs[] = array( 'id' => (int) $p->get_image_id(), 'alt' => wp_strip_all_tags( $p->get_name() ) );
			if ( count( $imgs ) >= $want ) {
				break;
			}
		}
	}
}
$url = $props['link']['url'] ?? '';
if ( ! $url && function_exists( 'pm_source_url' ) ) {
	$url = pm_source_url( $props['source'] );
}
Render::variant(
	$component,
	$variant,
	array(
		'p'       => $props,
		'title'   => $title,
		'text'    => (string) Facts::text( (string) $props['text'] ),
		'eyebrow' => (string) Facts::text( (string) $props['eyebrow'] ),
		'url'     => $url,
		'imgs'    => $imgs,
		'variant' => $variant,
		'lcp'     => 'hero' === $variant,
	)
);
