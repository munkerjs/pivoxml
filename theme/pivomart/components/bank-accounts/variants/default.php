<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-bank" data-pm-c="bank-accounts">
	<?php if ( $p['text'] ) : ?>
		<p class="pm-bank__lead"><?php echo esc_html( $p['text'] ); ?></p>
	<?php endif; ?>
	<?php if ( $p['note'] ) : ?>
		<p class="pm-bank__note"><?php echo pm_icon( 'info-circle' ); // phpcs:ignore ?><span><?php echo esc_html( $p['note'] ); ?></span></p>
	<?php endif; ?>
	<ul class="pm-bank__list">
		<?php foreach ( $accounts as $a ) : ?>
			<li class="pm-bank__card"<?php echo $a['color'] ? ' style="--bank:' . esc_attr( $a['color'] ) . '"' : ''; ?>>
				<div class="pm-bank__head">
					<span class="pm-bank__logo" aria-hidden="true"><?php echo esc_html( mb_substr( $a['bank'], 0, 1 ) ); ?></span>
					<strong><?php echo esc_html( $a['bank'] ); ?></strong>
					<?php if ( '' !== pm_txt( 'cmp_bank_tag' ) ) : ?><span class="pm-bank__tag"><?php echo esc_html( pm_txt( 'cmp_bank_tag' ) ); ?></span><?php endif; ?>
				</div>
				<dl class="pm-bank__rows">
					<?php if ( $a['holder'] ) : ?><div><dt><?php echo esc_html( pm_txt( 'cmp_bank_holder' ) ); ?></dt><dd><?php echo esc_html( $a['holder'] ); ?></dd></div><?php endif; ?>
					<?php if ( $a['branch'] ) : ?><div><dt><?php echo esc_html( pm_txt( 'cmp_bank_branch' ) ); ?></dt><dd><?php echo esc_html( $a['branch'] ); ?></dd></div><?php endif; ?>
					<?php if ( $a['no'] ) : ?><div><dt><?php echo esc_html( pm_txt( 'cmp_bank_no' ) ); ?></dt><dd><?php echo esc_html( $a['no'] ); ?></dd></div><?php endif; ?>
					<div class="pm-bank__iban"><dt>IBAN</dt><dd><code><?php echo esc_html( $a['pretty'] ); ?></code></dd></div>
				</dl>
				<button type="button" class="pm-btn pm-btn--block pm-bank__copy" data-iban="<?php echo esc_attr( $a['iban'] ); ?>"><?php echo pm_icon( 'copy' ); // phpcs:ignore ?><span><?php echo esc_html( pm_txt( 'cmp_bank_copy' ) ); ?></span></button>
			</li>
		<?php endforeach; ?>
	</ul>
</div>
