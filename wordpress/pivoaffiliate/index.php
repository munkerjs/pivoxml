<?php
/**
 * Yedek giriş şablonu. Alt temada index.php ZORUNLU DEĞİLDİR (ana tema Pivomart'ınki kullanılır); yalnız eski Velocity
 * eklentisi sürümleri (< 0.69.2) ZIP'ten kurarken index.php aradığı için durur. Şablon hiyerarşisinde index.php her iki
 * temada da en son seçenektir → burası yalnız Pivomart'ın index.php'si de kullanılacakken çalışır ve onu çağırır.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

require get_template_directory() . '/index.php';
