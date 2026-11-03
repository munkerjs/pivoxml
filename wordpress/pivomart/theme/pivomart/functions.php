<?php
/**
 * Pivomart teması.
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

define( 'PM_VERSION', '0.2.30' );
define( 'PM_DIR', __DIR__ );
define( 'PM_URI', get_template_directory_uri() );
// Ürün görselleri için kırpılmamış WordPress boyutu ("medium", ~300px; srcset büyüklerini de içerir). Tedarikçi
// görsellerinde WooCommerce'in kareye KESİLMİŞ küçük boyutları ürünün kenarlarını kaybettiği için kullanılmaz.
define( 'PM_IMG', 'medium' );

require_once PM_DIR . '/inc/bootstrap.php';
