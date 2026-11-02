<?php
/**
 * Yerel geliştirme: örnek affiliate (harici) ürün + tüm _pa_* metaları. Görseller mevcut katalogdan ödünç alınır.
 * Kullanım (wordpress/pivomart/dev): bin/wp.sh eval-file /var/www/html/wp-content/themes/pivoaffiliate/dev/sample-product.php
 *
 * @package PivoAffiliate
 */

$existing = get_posts( array( 'post_type' => 'product', 'meta_key' => '_pa_asin', 'meta_value' => 'B000SAMPLE', 'fields' => 'ids', 'post_status' => 'any' ) );
$p        = $existing ? wc_get_product( $existing[0] ) : new WC_Product_External();

$imgs = get_posts( array( 'post_type' => 'attachment', 'post_mime_type' => 'image', 'numberposts' => 4, 'fields' => 'ids', 'orderby' => 'ID', 'order' => 'DESC' ) );
$cat  = get_terms( array( 'taxonomy' => 'product_cat', 'number' => 1, 'hide_empty' => true ) );

$p->set_name( 'Philips Filtre Kahve Makinesi Café Gaia, 1,3 L, Siyah' );
$p->set_status( 'publish' );
$p->set_product_url( 'https://www.amazon.com.tr/dp/B000ALVUM6?tag=ornek-21' );
$p->set_button_text( '' );
$p->set_regular_price( '' );
$p->set_short_description( '' );
$p->set_description(
	'<p>Café Gaia, günlük filtre kahve içen küçük aileler ve ofisler için tasarlanmış sade bir makine. Bu incelemede demleme kalitesinden temizliğe kadar ürünü baştan sona ele alıyoruz.</p>'
	. '<h2>Tasarım ve kurulum</h2><p>Kutudan çıktığı anda kullanıma hazır. Su haznesindeki ölçek çizgileri okunaklı; filtre tutucu çıkarılabilir.</p>'
	. '<h2>Demleme ve lezzet</h2><p>1,3 litrelik cam sürahiyi yaklaşık 10 dakikada dolduruyor. Kullanıcıların büyük kısmı kahvenin aromalı ve sıcak geldiğini belirtiyor.</p>'
	. '<h2>Temizlik ve bakım</h2><p>Damlama önleyici ve çıkarılabilir filtre sayesinde temizlik kolay. Düzenli kireç çözme önerilir.</p>'
	. '<h2>Sonuç</h2><p>Fiyat/performans arayan ve sade kullanım isteyenler için güçlü bir seçenek.</p>'
);
if ( $imgs ) {
	$p->set_image_id( $imgs[0] );
	$p->set_gallery_image_ids( array_slice( $imgs, 1 ) );
}
if ( $cat && ! is_wp_error( $cat ) ) {
	$p->set_category_ids( array( $cat[0]->term_id ) );
}
$id = $p->save();

$meta = array(
	'_pa_asin'        => 'B000SAMPLE',
	'_pa_marketplace' => 'amazon.com.tr',
	'_vst_brand'      => 'Philips',
	'_pa_verdict'     => 'Sade kullanımı, sıcak tutan sürahisi ve kolay temizliğiyle günlük filtre kahve için güvenilir, uygun fiyatlı bir makine. Termos sürahi isteyenler başka modellere bakmalı.',
	'_pa_best_for'    => wp_json_encode( array( 'Küçük aileler', 'Ofisler', 'Filtre kahveye yeni başlayanlar' ), JSON_UNESCAPED_UNICODE ),
	'_pa_highlights'  => wp_json_encode(
		array(
			array( 'title' => 'Kahve lezzeti', 'tone' => 'positive', 'text' => 'Kullanıcılar kahvenin aromalı ve dolgun olduğunu söylüyor.' ),
			array( 'title' => 'Sıcak tutma', 'tone' => 'positive', 'text' => 'Isıtıcı tabla kahveyi uzun süre ılık tutuyor.' ),
			array( 'title' => 'Kullanım kolaylığı', 'tone' => 'positive', 'text' => 'Tek düğmeyle çalışıyor; kurulum gerektirmiyor.' ),
			array( 'title' => 'Dayanıklılık', 'tone' => 'mixed', 'text' => 'Çoğu kullanıcı yıllarca sorunsuz kullanıyor; birkaç kişi hazne çatlağından söz ediyor.' ),
			array( 'title' => 'Ses', 'tone' => 'negative', 'text' => 'Demleme sırasında hafif bir fokurdama sesi duyuluyor.' ),
		),
		JSON_UNESCAPED_UNICODE
	),
	'_pa_pros'        => wp_json_encode( array( 'Aromalı ve sıcak kahve', 'Çıkarılabilir filtre, kolay temizlik', 'Damlama önleyici', 'Uygun fiyat' ), JSON_UNESCAPED_UNICODE ),
	'_pa_cons'        => wp_json_encode( array( 'Zamanlayıcı yok', 'Cam sürahi, termos değil' ), JSON_UNESCAPED_UNICODE ),
	'_pa_specs'       => wp_json_encode(
		array(
			array( 'name' => 'Kapasite', 'value' => '1,3 litre (10–15 fincan)' ),
			array( 'name' => 'Güç', 'value' => '1000 W' ),
			array( 'name' => 'Renk', 'value' => 'Siyah' ),
			array( 'name' => 'Ağırlık', 'value' => '1,4 kg' ),
		),
		JSON_UNESCAPED_UNICODE
	),
	'_pa_videos'      => wp_json_encode(
		array(
			array( 'url' => 'https://m.media-amazon.com/images/S/vse-vms-transcoding-artifact-eu-west-1-prod/sample/default.jobtemplate.hls.m3u8', 'thumb' => '', 'title' => 'Ürün tanıtım videosu' ),
		),
		JSON_UNESCAPED_UNICODE
	),
	'_pa_faq'         => wp_json_encode(
		array(
			array( 'q' => 'Kahveyi ne kadar sıcak tutar?', 'a' => 'Isıtıcı tabla açık kaldığı sürece sıcak tutar; enerji tasarrufu için 30–40 dakika sonra kapatılması önerilir.' ),
			array( 'q' => 'Kâğıt filtre gerekir mi?', 'a' => 'Evet, 1x4 boyutunda kâğıt filtre kullanılır.' ),
			array( 'q' => 'Kireç çözme ne sıklıkla yapılmalı?', 'a' => 'Suyun sertliğine göre 1–3 ayda bir.' ),
		),
		JSON_UNESCAPED_UNICODE
	),
	'_pa_updated'     => gmdate( 'c' ),
);
foreach ( $meta as $k => $v ) {
	update_post_meta( $id, $k, $v );
}
echo 'ürün: ' . $id . ' ' . get_permalink( $id ) . "\n";
