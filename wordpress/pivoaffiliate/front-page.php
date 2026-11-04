<?php
/**
 * Ana sayfa (1.2.0): bölüm tabanlı. Sıra ve görünürlük `home.sections` ayarından (Görünüm → PivoAffiliate → Ana sayfa;
 * eklentinin PUT /pivoaffiliate/settings ucu da aynı alanı yazar). Bölümler inc/home.php (`pa_home_<anahtar>`).
 * Sayfanın TEK H1'i hero başlığıdır; hero gizliyse aynı başlık görünmez H1 olarak basılır.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

get_header();

$pa_sections = pa_home_section_list( pa_opt( 'home.sections', '' ) );
if ( ! in_array( 'hero', $pa_sections, true ) ) {
	$pa_title = (string) pa_opt( 'home.hero_title', '' );
	echo '<h1 class="pa-sr">' . esc_html( '' !== $pa_title ? $pa_title : (string) get_bloginfo( 'name' ) ) . '</h1>';
}
ob_start();
$pa_n     = 0;
$pa_after = (int) pa_opt( 'ads.home_after', 3 );
foreach ( $pa_sections as $pa_s ) {
	$pa_fn = 'pa_home_' . $pa_s;
	if ( ! function_exists( $pa_fn ) ) {
		continue;
	}
	ob_start();
	$pa_fn();
	$pa_out = (string) ob_get_clean();
	if ( '' === trim( $pa_out ) ) {
		continue;
	}
	echo $pa_out; // phpcs:ignore WordPress.Security.EscapeOutput -- bölümler kendi çıktılarını kaçışlı basar.
	++$pa_n;
	if ( 'hero' === $pa_s ) {
		pa_ad( 'home_top', 'pa-wrap' );
	} elseif ( $pa_n === $pa_after + 1 ) { // hero + N bölüm
		pa_ad( 'home_middle', 'pa-wrap' );
	}
}
pa_ad( 'home_bottom', 'pa-wrap' );
$pa_html = (string) ob_get_clean();
echo $pa_html; // phpcs:ignore WordPress.Security.EscapeOutput -- bölümler kendi çıktılarını kaçışlı basar.
if ( ! str_contains( $pa_html, 'pa-card' ) ) {
	echo '<section class="pa-wrap pa-sec"><p class="pa-empty">' . esc_html( pa_t( 'archive_empty' ) ) . '</p></section>';
}
get_footer();
