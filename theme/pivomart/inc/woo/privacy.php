<?php
/**
 * Gizlilik ve izinler: müşteri verdiği tüm izinleri tek yerde görür ve kaldırır (KVKK: geri alma vermek kadar kolay).
 *
 *  - Hesabım → Gizlilik ve izinler (uç nokta "gizlilik"): kampanya e-postaları (bülten), stok bildirimleri (hesaba bağlı,
 *    e-postaya göre) + bu cihazdaki izinler.
 *  - Bu cihazdaki izinler (tarayıcıda tutulur): analiz/reklam çerezleri (pm_consent), PivoXML alışveriş analizi
 *    (vst_live_consent; varsa), tarayıcı bildirimleri (Web Push; açıksa). Bileşen: components/privacy.
 *  - Misafir: footer'daki "Gizlilik tercihleri" bağlantısı aynı cihaz izinlerini pencerede açar. PivoXML'in sabit
 *    "Alışveriş analizi iznini kaldır" düğmesi misafirde gizlenir (base.css).
 *
 * @package Pivomart
 */

defined( 'ABSPATH' ) || exit;

const PM_PRIVACY_EP = 'gizlilik';

add_action( 'init', static fn() => add_rewrite_endpoint( PM_PRIVACY_EP, EP_ROOT | EP_PAGES ) );
add_filter(
	'woocommerce_get_query_vars',
	static function ( $vars ) {
		$vars[ PM_PRIVACY_EP ] = PM_PRIVACY_EP;
		return $vars;
	}
);
add_filter(
	'woocommerce_account_menu_items',
	static function ( $items ) {
		$out = array();
		foreach ( $items as $k => $label ) {
			if ( 'customer-logout' === $k ) {
				$out[ PM_PRIVACY_EP ] = pm_txt( 'priv_menu' );
			}
			$out[ $k ] = $label;
		}
		return $out;
	},
	20
);
add_filter( 'woocommerce_endpoint_' . PM_PRIVACY_EP . '_title', static fn() => pm_txt( 'priv_title' ) );
add_filter( 'pm_request_components', static fn( array $ids ) => array_merge( $ids, array( 'privacy' ) ) );

/** PivoXML canlı alışveriş analizi bu sitede açık mı? */
function pm_privacy_live_on(): bool {
	return class_exists( 'VST_Live_Shopping' ) && method_exists( 'VST_Live_Shopping', 'settings' ) && ! empty( VST_Live_Shopping::settings()['enabled'] );
}

/** Bu cihazdaki izinler (istemcide doldurulur; sunucu yalnız satırları basar). */
function pm_privacy_device_html(): string {
	$rows = array( 'cookies' => array( 'priv_cookies_t', 'priv_cookies_d' ) );
	if ( pm_privacy_live_on() ) {
		$rows['live'] = array( 'priv_live_t', 'priv_live_d' );
	}
	if ( function_exists( 'pm_push_on' ) && pm_push_on() ) {
		$rows['push'] = array( 'priv_push_t', 'priv_push_d' );
	}
	ob_start();
	?>
	<ul class="pm-priv__list" data-pm-c="privacy" data-pm-eager>
		<?php foreach ( $rows as $k => $t ) : ?>
			<li class="pm-priv__row" data-pm-perm="<?php echo esc_attr( $k ); ?>">
				<div class="pm-priv__txt"><strong><?php echo esc_html( pm_txt( $t[0] ) ); ?></strong><span><?php echo esc_html( pm_txt( $t[1] ) ); ?></span></div>
				<span class="pm-priv__state" aria-live="polite"></span>
				<button type="button" class="pm-btn pm-btn--sm" hidden></button>
			</li>
		<?php endforeach; ?>
	</ul>
	<?php
	return (string) ob_get_clean();
}

/* ───── Hesabım → Gizlilik ve izinler ───── */

add_action(
	'woocommerce_account_' . PM_PRIVACY_EP . '_endpoint',
	static function () {
		$user  = wp_get_current_user();
		$email = strtolower( (string) $user->user_email );
		global $wpdb;
		$sub    = $email ? $wpdb->get_row( $wpdb->prepare( "SELECT status, consent_at FROM {$wpdb->prefix}pm_subscribers WHERE email = %s", $email ) ) : null; // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$alerts = $email ? $wpdb->get_results( $wpdb->prepare( "SELECT id, product_id, created FROM {$wpdb->prefix}pm_stock_alerts WHERE email = %s ORDER BY created DESC", $email ) ) : array(); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$on     = $sub && 1 === (int) $sub->status;
		$form   = static function ( string $act, string $label, string $extra = '', string $cls = 'pm-btn pm-btn--sm' ): string {
			return '<form method="post" class="pm-priv__form">' . wp_nonce_field( 'pm_priv', '_pm_priv', true, false ) . '<input type="hidden" name="pm_priv" value="' . esc_attr( $act ) . '">' . $extra . '<button class="' . esc_attr( $cls ) . '">' . esc_html( $label ) . '</button></form>';
		};
		?>
		<div class="pm-priv">
			<?php if ( '' !== pm_txt( 'priv_intro' ) ) : ?><p class="pm-priv__intro"><?php echo esc_html( pm_txt( 'priv_intro' ) ); ?></p><?php endif; ?>
			<section class="pm-priv__sec">
				<h3 class="pm-priv__h"><?php echo esc_html( pm_txt( 'priv_account_h' ) ); ?></h3>
				<ul class="pm-priv__list">
					<li class="pm-priv__row<?php echo $on ? '' : ' pm-priv__row--form'; ?>">
						<div class="pm-priv__txt"><strong><?php echo esc_html( pm_txt( 'priv_nl_t' ) ); ?></strong><span><?php echo esc_html( $on ? pm_txt( 'priv_nl_on', array( 'tarih' => wp_date( 'd.m.Y', (int) $sub->consent_at ) ) ) : pm_txt( 'priv_nl_off' ) ); ?></span></div>
						<span class="pm-priv__state<?php echo $on ? ' is-on' : ''; ?>"><?php echo esc_html( $on ? pm_txt( 'priv_state_on' ) : pm_txt( 'priv_state_off' ) ); ?></span>
						<?php
						// Açmak yeniden açık rıza ister (onay metni gösterilir ve kaydedilir).
						echo $on ? $form( 'nl_off', pm_txt( 'priv_revoke' ) ) : $form( 'nl_on', pm_txt( 'priv_grant' ), '<label class="pm-priv__consent"><input type="checkbox" name="consent" value="1" required> <span>' . esc_html( function_exists( 'pm_nl_consent' ) ? pm_nl_consent() : PM_NL_CONSENT ) . '</span></label>', 'pm-btn pm-btn--sm pm-btn--primary' ); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı parçalar.
						?>
					</li>
					<li class="pm-priv__row pm-priv__row--col">
						<div class="pm-priv__txt"><strong><?php echo esc_html( pm_txt( 'priv_alerts_t' ) ); ?></strong><span><?php echo esc_html( $alerts ? pm_txt( 'priv_alerts_n', array( 'adet' => count( $alerts ) ) ) : pm_txt( 'priv_alerts_none' ) ); ?></span></div>
						<?php if ( $alerts ) : ?>
							<ul class="pm-priv__alerts">
								<?php foreach ( $alerts as $a ) : ?>
									<?php $p = wc_get_product( (int) $a->product_id ); ?>
									<li><a href="<?php echo esc_url( $p ? $p->get_permalink() : '#' ); ?>"><?php echo esc_html( $p ? $p->get_name() : '#' . (int) $a->product_id ); ?></a><?php echo $form( 'alert_off', pm_txt( 'priv_alert_remove' ), '<input type="hidden" name="id" value="' . (int) $a->id . '">', 'pm-btn pm-btn--sm pm-btn--ghost' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></li>
								<?php endforeach; ?>
							</ul>
						<?php endif; ?>
					</li>
				</ul>
			</section>
			<section class="pm-priv__sec">
				<h3 class="pm-priv__h"><?php echo esc_html( pm_txt( 'priv_device_h' ) ); ?></h3>
				<?php if ( '' !== pm_txt( 'priv_device_d' ) ) : ?><p class="pm-priv__note"><?php echo esc_html( pm_txt( 'priv_device_d' ) ); ?></p><?php endif; ?>
				<?php echo pm_privacy_device_html(); // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı. ?>
			</section>
		</div>
		<?php
	}
);

// Hesap izinleri formları (yalnız oturum sahibinin e-postası; nonce).
add_action(
	'template_redirect',
	static function () {
		if ( empty( $_POST['pm_priv'] ) || ! is_user_logged_in() ) { // phpcs:ignore WordPress.Security.NonceVerification
			return;
		}
		if ( ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['_pm_priv'] ?? '' ) ), 'pm_priv' ) ) {
			wc_add_notice( pm_txt( 'priv_expired' ), 'error' );
			return;
		}
		global $wpdb;
		$email = strtolower( (string) wp_get_current_user()->user_email );
		$act   = sanitize_key( wp_unslash( $_POST['pm_priv'] ) );
		if ( 'nl_off' === $act ) {
			$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}pm_subscribers SET status = 0, unsub_at = %d WHERE email = %s AND status = 1", time(), $email ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			wc_add_notice( pm_txt( 'priv_nl_done_off' ) );
		} elseif ( 'nl_on' === $act && ! empty( $_POST['consent'] ) && function_exists( 'pm_nl_subscribe' ) ) {
			pm_nl_subscribe( $email, 'hesabim' );
			wc_add_notice( pm_txt( 'priv_nl_done_on' ) );
		} elseif ( 'alert_off' === $act ) {
			$wpdb->delete( $wpdb->prefix . 'pm_stock_alerts', array( 'id' => absint( $_POST['id'] ?? 0 ), 'email' => $email ), array( '%d', '%s' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			wc_add_notice( pm_txt( 'priv_alert_done' ) );
		}
		wp_safe_redirect( wc_get_account_endpoint_url( PM_PRIVACY_EP ) );
		exit;
	}
);

/* ───── Misafir: footer "Gizlilik tercihleri" penceresi (aynı cihaz izinleri) ───── */

add_action(
	'wp_footer',
	static function () {
		if ( is_admin() || '' === pm_txt( 'priv_footer_link' ) ) {
			return;
		}
		echo '<template id="pm-priv-tpl"><div class="pm-priv-modal" role="dialog" aria-modal="true" aria-labelledby="pm-priv-mt"><div class="pm-priv-modal__card"><button type="button" class="pm-priv-modal__x" data-pm-priv-close aria-label="' . esc_attr( pm_txt( 'priv_close' ) ) . '">×</button><strong class="pm-priv-modal__t" id="pm-priv-mt">' . esc_html( pm_txt( 'priv_device_h' ) ) . '</strong><p class="pm-priv__note">' . esc_html( pm_txt( 'priv_device_d' ) ) . '</p>' . pm_privacy_device_html() . ( is_user_logged_in() ? '<p class="pm-priv-modal__more"><a href="' . esc_url( wc_get_account_endpoint_url( PM_PRIVACY_EP ) ) . '">' . esc_html( pm_txt( 'priv_all_link' ) ) . '</a></p>' : '' ) . '</div></div></template>'; // phpcs:ignore WordPress.Security.EscapeOutput -- kaçışlı parçalar.
	},
	30
);
