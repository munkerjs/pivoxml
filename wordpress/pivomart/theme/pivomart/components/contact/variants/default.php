<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-contact" data-pm-c="contact">
	<div class="pm-contact__info">
		<?php if ( $p['text'] ) : ?>
			<p class="pm-contact__lead"><?php echo esc_html( $p['text'] ); ?></p>
		<?php endif; ?>
		<ul class="pm-contact__cards">
			<?php foreach ( $cards as $c ) : ?>
				<li>
					<a class="pm-contact__card" href="<?php echo esc_url( $c['url'], array( 'http', 'https', 'tel', 'mailto' ) ); ?>"<?php echo 0 === strpos( $c['url'], 'http' ) ? ' target="_blank" rel="noopener"' : ''; ?>>
						<span class="pm-contact__ic"><?php echo pm_icon( $c['icon'] ); // phpcs:ignore ?></span>
						<span class="pm-contact__txt">
							<small><?php echo esc_html( $c['label'] ); ?></small>
							<strong><?php echo esc_html( $c['value'] ); ?></strong>
							<?php if ( $c['sub'] ) : ?><em><?php echo esc_html( $c['sub'] ); ?></em><?php endif; ?>
						</span>
					</a>
				</li>
			<?php endforeach; ?>
		</ul>
		<?php if ( $unvan ) : ?>
			<dl class="pm-contact__co">
				<div><dt><?php echo esc_html( pm_txt( 'cmp_ct_unvan' ) ); ?></dt><dd><?php echo esc_html( $unvan ); ?></dd></div>
				<?php if ( $mersis ) : ?><div><dt><?php echo esc_html( pm_txt( 'cmp_ct_mersis' ) ); ?></dt><dd><?php echo esc_html( $mersis ); ?></dd></div><?php endif; ?>
				<?php if ( $vergi ) : ?><div><dt><?php echo esc_html( pm_txt( 'cmp_ct_vergi' ) ); ?></dt><dd><?php echo esc_html( $vergi ); ?></dd></div><?php endif; ?>
			</dl>
		<?php endif; ?>
		<?php
		// Footer'daki sosyal bağlantılar (aynı ayar).
		( static function ( $p ) {
			include PM_DIR . '/components/footer/parts/social.php';
		} )( array( 'social' => $social ) );
		?>
	</div>
	<?php if ( $form ) : ?>
		<div class="pm-contact__form">
			<h2 class="pm-contact__ft"><?php echo esc_html( $p['form_title'] ); ?></h2>
			<?php echo $form; // phpcs:ignore WordPress.Security.EscapeOutput -- kayıtlı kısa kodun kendi çıktısı. ?>
		</div>
	<?php endif; ?>
	<?php if ( $map ) : ?>
		<?php $pm_h = max( 200, min( 800, (int) $p['map_height'] ) ); ?>
		<?php if ( 'auto' === $p['map_load'] ) : ?>
			<div class="pm-contact__map is-on" style="--pm-map-h:<?php echo (int) $pm_h; ?>px">
				<iframe src="<?php echo esc_url( $map['src'] ); ?>" title="<?php echo esc_attr( pm_txt( 'cmp_ct_map_title' ) ); ?>" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>
			</div>
		<?php else : ?>
			<div class="pm-contact__map" style="--pm-map-h:<?php echo (int) $pm_h; ?>px" data-src="<?php echo esc_url( $map['src'] ); ?>">
				<?php echo pm_icon( 'map-2', 'pm-ic pm-contact__map-ic' ); // phpcs:ignore ?>
				<?php if ( '' !== pm_txt( 'cmp_ct_map_note' ) ) : ?><p><?php echo esc_html( pm_txt( 'cmp_ct_map_note' ) ); ?></p><?php endif; ?>
				<button type="button" class="pm-btn pm-btn--dark"><?php echo esc_html( pm_txt( 'cmp_ct_map_btn' ) ); ?></button>
			</div>
		<?php endif; ?>
	<?php endif; ?>
</div>
