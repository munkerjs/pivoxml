<?php
/**
 * Hesap çekmecesi iskeleti — form, ilk açılışta sunucudan taze nonce'larla gelir (wc-ajax=pm_auth_form).
 *
 * @package Pivomart
 */

use Pivomart\Render;

defined( 'ABSPATH' ) || exit;

$account = wc_get_page_permalink( 'myaccount' );
Render::variant(
	$component,
	$variant,
	array(
		'account_url'  => $account,
		'register_url' => add_query_arg( 'kayit', '1', $account ),
		'can_register' => pm_registration_enabled(),
	)
);
