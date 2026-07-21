<?php
/**
 * Yorumlar.
 *
 * Bu dosya OLMAZSA comments_template() çekirdeğin theme-compat şablonuna düşer: _deprecated_file()
 * uyarısı üretir ve add_theme_support('html5', ['comment-list','comment-form']) beyanımızı yok sayan
 * eski markup basar.
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// Şifre korumalı yazının yorumları, şifre girilmeden gösterilmez.
if ( post_password_required() ) {
	return;
}
?>
<section id="comments" class="vt-comments">
	<?php if ( have_comments() ) : ?>
		<h2 class="vt-comments-title">
			<?php
			$vt_count = (int) get_comments_number();
			printf(
				esc_html( _n( '%s Comment', '%s Comments', $vt_count, 'velocity-theme' ) ),
				esc_html( number_format_i18n( $vt_count ) )
			);
			?>
		</h2>

		<ol class="vt-comment-list">
			<?php
			wp_list_comments(
				array(
					'style'       => 'ol',
					'short_ping'  => true,
					'avatar_size' => 48,
				)
			);
			?>
		</ol>

		<?php
		the_comments_pagination(
			array(
				'prev_text' => esc_html__( 'Previous', 'velocity-theme' ),
				'next_text' => esc_html__( 'Next', 'velocity-theme' ),
			)
		);
		?>

		<?php if ( ! comments_open() ) : ?>
			<p class="vt-comments-closed"><?php esc_html_e( 'Comments are closed.', 'velocity-theme' ); ?></p>
		<?php endif; ?>
	<?php endif; ?>

	<?php
	comment_form(
		array(
			'title_reply'        => esc_html__( 'Leave a Comment', 'velocity-theme' ),
			'title_reply_to'     => esc_html__( 'Reply to %s', 'velocity-theme' ),
			'cancel_reply_link'  => esc_html__( 'Cancel', 'velocity-theme' ),
			'label_submit'       => esc_html__( 'Submit', 'velocity-theme' ),
			'class_submit'       => 'vt-btn',
			'comment_field'      => '<p class="comment-form-comment"><label for="comment">' . esc_html__( 'Your comment', 'velocity-theme' ) . '</label><textarea id="comment" name="comment" cols="45" rows="6" required></textarea></p>',
		)
	);
	?>
</section>
