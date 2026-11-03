<?php
/**
 * Yerel geliştirme: örnek affiliate (harici) ürünler + `_pa_*` metaları + bir blog yazısı. Görseller GD ile üretilir
 * (ağ yok). Tekrar çalıştırılabilir (SKU ile bulur, günceller).
 * Kullanım (dev/): docker compose run --rm cli eval-file /var/www/html/wp-content/themes/pivoaffiliate/dev/sample-products.php
 *
 * @package PivoAffiliate
 */

/** Düz renkli örnek görsel → ek dosya kimliği. */
function pa_dev_image( string $name, array $rgb ): int {
	$found = get_posts( array( 'post_type' => 'attachment', 'name' => sanitize_title( $name ), 'fields' => 'ids', 'numberposts' => 1 ) );
	if ( $found ) {
		return (int) $found[0];
	}
	$up   = wp_upload_dir();
	$file = trailingslashit( $up['path'] ) . sanitize_title( $name ) . '.png';
	$im   = imagecreatetruecolor( 800, 800 );
	imagefill( $im, 0, 0, imagecolorallocate( $im, 255, 255, 255 ) );
	imagefilledellipse( $im, 400, 400, 520, 520, imagecolorallocate( $im, $rgb[0], $rgb[1], $rgb[2] ) );
	imagepng( $im, $file );
	imagedestroy( $im );
	$id = wp_insert_attachment( array( 'post_title' => $name, 'post_name' => sanitize_title( $name ), 'post_mime_type' => 'image/png', 'post_status' => 'inherit' ), $file );
	require_once ABSPATH . 'wp-admin/includes/image.php';
	wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $file ) );
	return (int) $id;
}

function pa_dev_cat( string $name, int $parent = 0 ): int {
	$t = term_exists( $name, 'product_cat', $parent );
	if ( ! $t ) {
		$t = wp_insert_term( $name, 'product_cat', array( 'parent' => $parent ) );
	}
	return (int) ( is_array( $t ) ? $t['term_id'] : $t );
}

$j       = static fn( $v ) => wp_json_encode( $v, JSON_UNESCAPED_UNICODE );
$kitchen = pa_dev_cat( 'Mutfak' );
$coffee  = pa_dev_cat( 'Kahve Makineleri', $kitchen );
$craft   = pa_dev_cat( 'El Yapımı' );

$items = array(
	array(
		'sku'   => 'PA-B000ALVUM6-TR',
		'name'  => 'Philips Café Gaia Filtre Kahve Makinesi, 1,3 L, Siyah',
		'url'   => 'https://www.amazon.com.tr/dp/B000ALVUM6?tag=ornek-21',
		'cat'   => $coffee,
		'color' => array( 30, 30, 30 ),
		'feat'  => true,
		'meta'  => array(
			'_pa_asin'        => 'B000ALVUM6',
			'_pa_marketplace' => 'amazon.com.tr',
			'_pa_platform'    => 'amazon',
			'_vst_brand'      => 'Philips',
			'_pa_verdict'     => 'Sade kullanımı, sıcak tutan sürahisi ve kolay temizliğiyle günlük filtre kahve için güvenilir bir makine. Termos sürahi isteyenler başka modellere bakmalı.',
			'_pa_best_for'    => $j( array( 'Küçük aileler', 'Ofisler', 'Yeni başlayanlar' ) ),
			'_pa_highlights'  => $j(
				array(
					array( 'title' => 'Kahve lezzeti', 'tone' => 'positive', 'text' => 'Kullanıcılar kahvenin aromalı ve dolgun olduğunu söylüyor.' ),
					array( 'title' => 'Kullanım kolaylığı', 'tone' => 'positive', 'text' => 'Tek düğmeyle çalışıyor; kurulum gerektirmiyor.' ),
					array( 'title' => 'Dayanıklılık', 'tone' => 'mixed', 'text' => 'Çoğu kullanıcı uzun süre sorunsuz kullanıyor; az sayıda hazne şikâyeti var.' ),
					array( 'title' => 'Ses', 'tone' => 'negative', 'text' => 'Demleme sırasında hafif fokurdama duyuluyor.' ),
				)
			),
			'_pa_pros'        => $j( array( 'Aromalı ve sıcak kahve', 'Çıkarılabilir filtre, kolay temizlik', 'Damlama önleyici' ) ),
			'_pa_cons'        => $j( array( 'Zamanlayıcı yok', 'Cam sürahi, termos değil' ) ),
			'_pa_specs'       => $j(
				array(
					array( 'name' => 'Kapasite', 'value' => '1,3 litre' ),
					array( 'name' => 'Güç', 'value' => '1000 W' ),
					array( 'name' => 'Renk', 'value' => 'Siyah' ),
					array( 'name' => 'Ağırlık', 'value' => '1,4 kg' ),
				)
			),
			'_pa_videos'      => $j(
				array(
					array( 'url' => 'https://m.media-amazon.com/images/S/vse-vms-transcoding-artifact-eu-west-1-prod/sample/default.jobtemplate.hls.m3u8', 'title' => 'Ürün tanıtım videosu' ),
					array( 'url' => 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'title' => 'Kurulum' ),
				)
			),
			'_pa_faq'         => $j(
				array(
					array( 'q' => 'Kahveyi ne kadar sıcak tutar?', 'a' => 'Isıtıcı tabla açık kaldığı sürece sıcak tutar.' ),
					array( 'q' => 'Kâğıt filtre gerekir mi?', 'a' => 'Evet, 1x4 boyutunda kâğıt filtre kullanılır.' ),
				)
			),
			'_pa_updated'     => gmdate( 'c' ),
			'_pa_click'       => 'https://example.com/api/affiliate/click?t=ornek',
			// ≥1.1.0: aynı ürün birden çok platformda — "Nereden alınır" + üst blokta "Diğer platformlar".
			'_pa_offers'      => $j(
				array(
					array( 'platform' => 'amazon', 'label' => 'Amazon', 'marketplace' => 'amazon.com.tr', 'url' => 'https://www.amazon.com.tr/dp/B000ALVUM6?tag=ornek-21', 'click' => 'https://example.com/api/affiliate/click?t=ornek' ),
					array( 'platform' => 'etsy', 'label' => 'Etsy', 'marketplace' => 'etsy.com', 'url' => 'https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued=https%3A%2F%2Fwww.etsy.com%2Flisting%2F123456789' ),
					array( 'platform' => 'ebay', 'label' => 'eBay', 'marketplace' => 'ebay.de', 'url' => 'https://www.ebay.de/itm/204123456789?mkcid=1&mkrid=707-53477-19255-0&campid=5338000000&toolid=10001&mkevt=1' ),
				)
			),
		),
		'desc'  => '<p>Café Gaia, günlük filtre kahve içenler için sade bir makine.</p><h2>Tasarım ve kurulum</h2><p>Kutudan çıktığı anda kullanıma hazır.</p><h2>Demleme ve lezzet</h2><p>1,3 litrelik sürahiyi yaklaşık 10 dakikada dolduruyor.</p><h2>Temizlik ve bakım</h2><p>Çıkarılabilir filtre sayesinde temizlik kolay.</p><h2>Sonuç</h2><p>Fiyat/performans arayanlar için güçlü bir seçenek.</p>',
	),
	array(
		'sku'   => 'PA-B07XYZ1234-TR',
		'name'  => 'Tefal Filtre Kahve Makinesi 1,25 L, Beyaz',
		'url'   => 'https://www.amazon.com.tr/dp/B07XYZ1234?tag=ornek-21',
		'cat'   => $coffee,
		'color' => array( 220, 220, 220 ),
		'feat'  => false,
		'meta'  => array(
			'_pa_asin'        => 'B07XYZ1234',
			'_pa_marketplace' => 'amazon.com.tr',
			'_vst_brand'      => 'Tefal',
			'_pa_verdict'     => 'Zamanlayıcısı ve termos sürahisiyle sabah kahvesini hazır isteyenler için pratik bir seçim.',
			'_pa_best_for'    => $j( array( 'Erken kalkanlar' ) ),
			'_pa_specs'       => $j( array( array( 'name' => 'Güç', 'value' => '1100 W' ), array( 'name' => 'Kapasite', 'value' => '1,25 litre' ), array( 'name' => 'Zamanlayıcı', 'value' => 'Var' ) ) ),
			'_pa_unavailable' => '1',
		),
		'desc'  => '<p>Zamanlayıcılı, termos sürahili filtre kahve makinesi.</p>',
	),
	array(
		'sku'   => 'PA-ETSY-CUP-1',
		'name'  => 'El Yapımı Seramik Kahve Fincanı, 2\'li Set',
		'url'   => 'https://www.etsy.com/listing/123456789/ornek',
		'cat'   => $craft,
		'color' => array( 196, 120, 80 ),
		'feat'  => true,
		'meta'  => array(
			'_pa_platform' => 'etsy',
			'_vst_brand'   => 'AtölyeX',
			'_pa_verdict'  => 'Her biri elde şekillendirilmiş, sıcak tonlu ve hediye için şık bir fincan seti.',
			'_pa_pros'     => $j( array( 'Özgün tasarım', 'Bulaşık makinesinde yıkanabilir' ) ),
		),
		'desc'  => '<p>Seramik fincan seti incelemesi.</p>',
	),
	array(
		'sku'   => 'PA-EBAY-GRINDER-1',
		'name'  => 'Manuel Kahve Değirmeni, Paslanmaz Çelik',
		'url'   => 'https://www.ebay.com/itm/1234567890',
		'cat'   => $coffee,
		'color' => array( 120, 130, 140 ),
		'feat'  => false,
		'meta'  => array(
			'_vst_brand'  => 'GrindCo',
			'_pa_verdict' => 'Taşınabilir, ayarlanabilir öğütme kalınlığıyla filtre ve espresso için uygun.',
			'_pa_specs'   => $j( array( array( 'name' => 'Ağırlık', 'value' => '0,5 kg' ), array( 'name' => 'Renk', 'value' => 'Gümüş' ) ) ),
		),
		'desc'  => '',
	),
);

$ids = array();
foreach ( $items as $it ) {
	$found = wc_get_product_id_by_sku( $it['sku'] );
	$p     = $found ? wc_get_product( $found ) : new WC_Product_External();
	$p->set_name( $it['name'] );
	$p->set_sku( $it['sku'] );
	$p->set_status( 'publish' );
	$p->set_product_url( $it['url'] );
	$p->set_button_text( '' );
	$p->set_regular_price( '' );
	$p->set_description( $it['desc'] );
	$p->set_short_description( $it['meta']['_pa_verdict'] ?? '' );
	$p->set_category_ids( array( $it['cat'] ) );
	$p->set_featured( $it['feat'] );
	$img = pa_dev_image( 'pa-ornek-' . $it['sku'], $it['color'] );
	$p->set_image_id( $img );
	$p->set_gallery_image_ids( array( pa_dev_image( 'pa-ornek-' . $it['sku'] . '-2', array_map( static fn( $c ) => min( 255, $c + 60 ), $it['color'] ) ) ) );
	$id = $p->save();
	foreach ( $it['meta'] as $k => $v ) {
		update_post_meta( $id, $k, $v );
	}
	$ids[] = $id;
	echo 'ürün ' . $id . ': ' . get_permalink( $id ) . "\n";
}

$post = get_page_by_path( 'en-iyi-filtre-kahve-makineleri', OBJECT, 'post' );
$pid  = wp_insert_post(
	array(
		'ID'           => $post ? $post->ID : 0,
		'post_type'    => 'post',
		'post_status'  => 'publish',
		'post_title'   => 'En iyi filtre kahve makineleri',
		'post_name'    => 'en-iyi-filtre-kahve-makineleri',
		'post_content' => '<p>Filtre kahve makinesi seçerken nelere bakmalı?</p><h2>Kapasite</h2><p>Kaç kişi içiyor?</p>[pa_product id="' . $ids[0] . '"]<h2>Zamanlayıcı</h2><p>Sabah hazır kahve.</p>[pa_compare ids="' . $ids[0] . ',' . $ids[1] . '"]<h2>Sonuç</h2><p>İhtiyacınıza göre seçin.</p>',
	)
);
echo 'yazı ' . $pid . ': ' . get_permalink( $pid ) . "\n";
