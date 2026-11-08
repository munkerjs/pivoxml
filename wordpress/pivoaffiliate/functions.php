<?php
/**
 * PivoAffiliate — affiliate inceleme (blog) teması. Kendi başına çalışan ana temadır (alt tema DEĞİL; Pivomart gerekmez).
 * Ürünler PivoXML'in WooCommerce "harici ürün" olarak yayınladığı kayıtlardır; veri `_pa_*` metalarından okunur
 * (sözleşme: wordpress/pivoaffiliate/CLAUDE.md, apps/web/src/lib/affiliate/publishPayload.ts).
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

define( 'PA_VERSION', '1.6.0' );
define( 'PA_DIR', __DIR__ );
define( 'PA_URI', get_template_directory_uri() );

require_once PA_DIR . '/inc/bootstrap.php';
