<?php
/** Canlı alışveriş yönetim ekranları. */
if ( ! defined( 'ABSPATH' ) ) { exit; }
class VST_Live_Shopping_Admin {
	private static $screens = array();
	public static function hooks() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ), 20 );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
	}
	public static function menu() {
		$cap = current_user_can( 'manage_options' ) ? 'manage_options' : 'manage_woocommerce';
		foreach ( array( 'analysis' => 'Analiz', 'carts' => 'Sepetler', 'performance' => 'Ürün Performansı' ) as $view => $label ) {
			$hook = add_submenu_page( 'velocity', $label, $label, $cap, 'velocity-live-' . $view, array( __CLASS__, 'render' ) );
			self::$screens[ $hook ] = $view;
		}
	}
	public static function assets( $hook ) {
		if ( ! isset( self::$screens[ $hook ] ) ) { return; }
		wp_enqueue_style( 'vst-admin', VST_URL . 'assets/admin.css', array(), VST_VERSION );
		if ( 'performance' === self::$screens[ $hook ] ) {
			wp_enqueue_style( 'vst-performance', VST_URL . 'assets/performance.css', array( 'vst-admin' ), VST_VERSION );
			wp_enqueue_script( 'vst-performance', VST_URL . 'assets/performance.js', array(), VST_VERSION, true );
			wp_localize_script( 'vst-performance', 'VSTPerformance', array( 'url' => admin_url( 'admin-ajax.php' ), 'nonce' => wp_create_nonce( 'vst_live_admin' ), 'today' => current_time( 'Y-m-d' ) ) );
			return;
		}
		wp_enqueue_media();
		wp_enqueue_style( 'vst-live-design', VST_URL . 'assets/live-shopping-design.css', array(), VST_VERSION );
		wp_enqueue_script( 'vst-live-design', VST_URL . 'assets/live-shopping-design.js', array(), VST_VERSION, true );
		wp_enqueue_style( 'vst-live-admin', VST_URL . 'assets/live-shopping-admin.css', array( 'vst-admin', 'vst-live-design' ), VST_VERSION );
		wp_enqueue_script( 'vst-live-admin', VST_URL . 'assets/live-shopping-admin.js', array( 'vst-live-design' ), VST_VERSION, true );
		wp_localize_script( 'vst-live-admin', 'VSTLiveAdmin', array( 'url' => admin_url( 'admin-ajax.php' ), 'nonce' => wp_create_nonce( 'vst_live_admin' ), 'view' => self::$screens[ $hook ], 'settings' => VST_Live_Shopping::settings(), 'designPresets' => VST_Live_Shopping_Design::presets() ) );
	}
	public static function render() {
		if ( ! current_user_can( 'manage_options' ) && ! current_user_can( 'manage_woocommerce' ) ) { wp_die( esc_html__( 'Bu ekranı görüntüleme yetkiniz yok.', 'velocity-storefront' ) ); }
		if ( isset( $_GET['page'] ) && 'velocity-live-performance' === $_GET['page'] ) {
			echo '<div class="wrap vst-wrap" id="vst-performance-root"><p role="status">Ürün performansı yükleniyor…</p><noscript>Bu ekran için JavaScript etkin olmalıdır.</noscript></div>';
			return;
		}
		echo '<div class="wrap vst-wrap" id="vst-live-root"><p role="status">Canlı alışveriş verileri yükleniyor…</p><noscript>Bu ekran için JavaScript etkin olmalıdır.</noscript></div>';
	}
}
