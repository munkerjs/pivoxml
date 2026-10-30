<?php
/**
 * /kampanyalar/ — kampanya kartları (masaüstünde 2 sütun: 6/12). Kart → kampanya detayı ya da ürün listesi.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
get_header();
$pm_cards = pm_campaign_cards();
?>
<div class="pm-page">
	<header class="pm-hero">
		<div class="pm-container">
			<nav class="pm-hero__bc" aria-label="Sayfa yolu"><a href="<?php echo esc_url( home_url( '/' ) ); ?>">Anasayfa</a><span aria-hidden="true">/</span><span aria-current="page"><?php echo esc_html( pm_txt( 'camp_archive_title' ) ); ?></span></nav>
			<h1 class="pm-hero__t"><?php echo esc_html( pm_txt( 'camp_archive_title' ) ); ?></h1>
			<?php if ( '' !== pm_txt( 'camp_archive_sub' ) ) : ?>
				<p class="pm-hero__s"><?php echo esc_html( pm_txt( 'camp_archive_sub' ) ); ?></p>
			<?php endif; ?>
		</div>
	</header>
	<div class="pm-container">
		<?php
		// Bülten kutusu (kayıtlar Pivomart → Bülten aboneleri).
		echo \Pivomart\Render::component( array( 'id' => 'campaigns-nl', 'c' => 'newsletter', 'p' => array( 'source' => 'kampanyalar' ) ) ); // phpcs:ignore WordPress.Security.EscapeOutput -- bileşen kendi kaçışını yapar.
		?>
		<?php if ( $pm_cards ) : ?>
			<ul class="pm-campgrid">
				<?php foreach ( $pm_cards as $i => $c ) : ?>
					<li>
						<a class="pm-campcard pm-campcard--<?php echo esc_attr( $c['tone'] ); ?><?php echo $c['img'] ? ' has-img' : ''; ?>" href="<?php echo esc_url( $c['url'] ); ?>">
							<?php if ( $c['img'] ) : // Banner kendi metnini taşıyabilir: tam gösterilir, başlık altta. ?>
								<span class="pm-campcard__media"><?php echo wp_get_attachment_image( $c['img'], 'large', false, array( 'class' => 'pm-campcard__img', 'loading' => $i < 2 ? 'eager' : 'lazy', 'fetchpriority' => 0 === $i ? 'high' : 'auto', 'sizes' => '(min-width: 1024px) 50vw, 100vw', 'alt' => $c['title'] ) ); ?></span>
							<?php endif; ?>
							<span class="pm-campcard__body">
								<?php if ( ! empty( $c['icon'] ) ) : ?><span class="pm-campcard__ic"><?php echo pm_icon( $c['icon'] ); // phpcs:ignore ?></span><?php endif; ?>
								<?php if ( $c['soon'] ) : ?>
									<span class="pm-campcard__tag"><?php echo esc_html( pm_txt( 'camp_soon', array( 'tarih' => $c['soon'] ) ) ); ?></span>
								<?php elseif ( $c['until'] ) : ?>
									<span class="pm-campcard__tag"><?php echo esc_html( pm_txt( 'camp_until', array( 'tarih' => $c['until'] ) ) ); ?></span>
								<?php endif; ?>
								<strong class="pm-campcard__t"><?php echo esc_html( $c['title'] ); ?></strong>
								<?php if ( $c['text'] ) : ?><span class="pm-campcard__d"><?php echo esc_html( wp_strip_all_tags( $c['text'] ) ); ?></span><?php endif; ?>
								<span class="pm-campcard__cta"><?php echo esc_html( pm_txt( 'camp_card_cta' ) ); ?><?php echo pm_icon( 'arrow-right' ); // phpcs:ignore ?></span>
							</span>
						</a>
					</li>
				<?php endforeach; ?>
			</ul>
		<?php else : ?>
			<p class="pm-campgrid__none"><?php echo esc_html( pm_txt( 'camp_none' ) ); ?></p>
		<?php endif; ?>
	</div>
</div>
<?php
get_footer();
