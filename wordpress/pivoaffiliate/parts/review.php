<?php
/**
 * Uzun inceleme (ürün açıklaması = AI'ın A'dan Z'ye yazısı). En az 3 H2 varsa içindekiler.
 *
 * @var WC_Product $product
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

$content = (string) apply_filters( 'the_content', $product->get_description() );
if ( '' === trim( wp_strip_all_tags( $content ) ) ) {
	return;
}
$r = pa_review_with_toc( $content );
?>
<section class="pa-sec pa-review" aria-labelledby="pa-h-review">
	<h2 class="pa-sec__t" id="pa-h-review"><?php echo esc_html( pa_t( 'pa_review' ) ); ?></h2>
	<div class="pa-review__grid<?php echo $r['toc'] ? ' has-toc' : ''; ?>">
		<?php if ( $r['toc'] ) : ?>
			<nav class="pa-toc" aria-label="<?php echo esc_attr( pa_t( 'pa_toc' ) ); ?>">
				<span class="pa-toc__t"><?php echo esc_html( pa_t( 'pa_toc' ) ); ?></span>
				<ol>
					<?php foreach ( $r['toc'] as $t ) : ?>
						<li><a href="#<?php echo esc_attr( $t['id'] ); ?>"><?php echo esc_html( $t['text'] ); ?></a></li>
					<?php endforeach; ?>
				</ol>
			</nav>
		<?php endif; ?>
		<div class="pa-review__body pm-prose"><?php echo wp_kses_post( $r['html'] ); ?></div>
	</div>
</section>
