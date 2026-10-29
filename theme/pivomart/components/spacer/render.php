<?php
/**
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;
?>
<div class="pm-spacer" style="height:<?php echo (int) $props['size']; ?>px<?php echo $props['line'] ? ';border-top:1px solid var(--pm-border);margin-top:' . (int) ( $props['size'] / 2 ) . 'px;height:' . (int) ( $props['size'] / 2 ) . 'px' : ''; ?>" aria-hidden="true"></div>
