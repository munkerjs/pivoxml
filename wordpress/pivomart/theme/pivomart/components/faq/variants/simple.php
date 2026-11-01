<?php
/**
 * Sade SSS akordeonu: başlık + sorular (kategori/ürün sayfası altına, SEO metniyle birlikte). Arama/sekme yok.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
$pm_tag = 'h3' === $p['title_tag'] ? 'h3' : 'h2';
?>
<div class="pm-faq pm-faq--simple">
	<?php if ( '' !== $p['title'] ) : ?>
		<<?php echo $pm_tag; // phpcs:ignore ?> class="pm-faq__title"><?php echo esc_html( $p['title'] ); ?></<?php echo $pm_tag; // phpcs:ignore ?>>
	<?php endif; ?>
	<div class="pm-faq__list">
		<?php foreach ( $items as $it ) : ?>
			<details class="pm-faq__item">
				<summary><span><?php echo esc_html( $it['q'] ); ?></span><?php echo pm_icon( 'chevron-down' ); // phpcs:ignore ?></summary>
				<div class="pm-faq__a"><?php echo wp_kses_post( wpautop( $it['a'] ) ); // Kayıtta wp_kses_post'tan geçti (zengin metin). ?></div>
			</details>
		<?php endforeach; ?>
	</div>
</div>
