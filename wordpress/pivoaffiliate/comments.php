<?php
/**
 * Blog yazısı yorumları (yalnız yazılarda; ürünlerde yorum kapalı — inc/setup.php). Çekirdek işaretlemesi.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

if ( post_password_required() ) {
	return;
}
?>
<section id="comments" class="comments-area">
	<?php if ( have_comments() ) : ?>
		<h2 class="comments-title"><?php echo esc_html( (string) get_comments_number() ); ?> <?php echo pa_icon( 'message-circle' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></h2>
		<ol class="comment-list">
			<?php wp_list_comments( array( 'style' => 'ol', 'short_ping' => true, 'avatar_size' => 40 ) ); ?>
		</ol>
		<?php the_comments_pagination(); ?>
	<?php endif; ?>
	<?php comment_form(); ?>
</section>
