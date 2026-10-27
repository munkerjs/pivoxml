<?php
/**
 * Theme Builder — özel header/footer ŞABLONLARI (vst_block) ata.
 *
 * OPT-IN + GÜVENLİ GERİ-DÜŞÜŞ: şablon atanmazsa velocity_custom_header/footer filtreleri '' döner →
 * Velocity teması VARSAYILAN header/footer'ı basar (hiçbir şey değişmez, site bozulmaz). Bir vst_block
 * (HTML Bloğu — Elementor ile tasarlanır) header/footer olarak atandığında tema onun çıktısını basar.
 * Şablon silinir/taslağa döner/CPT uyuşmazsa yine varsayılana düşer (assigned() doğrular).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Theme_Builder
 */
class VST_Theme_Builder {

	const OPT = 'vst_settings';

	public function __construct() {
		add_filter( 'velocity_custom_header', array( $this, 'render_header' ) );
		add_filter( 'velocity_custom_footer', array( $this, 'render_footer' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_template_css' ), 20 );
		if ( is_admin() ) {
			add_action( 'admin_menu', array( $this, 'menu' ), 20 );
			add_action( 'admin_post_vst_theme_builder', array( $this, 'save' ) );
		}
	}

	/** Atanan (ve GEÇERLİ: yayında + doğru CPT) blok id'si; yoksa 0 → varsayılana düşülür. */
	private function assigned( $key ) {
		$s  = get_option( self::OPT, array() );
		$id = ( is_array( $s ) && ! empty( $s[ $key ] ) ) ? (int) $s[ $key ] : 0;
		if ( ! $id || ! class_exists( 'VST_Blocks' ) ) {
			return 0;
		}
		$p = get_post( $id );
		return ( $p && VST_Blocks::CPT === $p->post_type && 'publish' === $p->post_status ) ? $id : 0;
	}

	/**
	 * Atanan header/footer Elementor şablonlarının CSS'ini <head>'de yükle. Şablon wp_head SONRASI (vt_header içinde)
	 * render edildiği için Elementor kendi stilini footer'a basıyordu → header bir an stilsiz görünüyordu (FOUC),
	 * özellikle Elementor'suz sayfalarda (ürün, mağaza) Elementor'un genel stilleri hiç yüklenmiyordu.
	 */
	public function enqueue_template_css() {
		if ( ! class_exists( '\Elementor\Plugin' ) || ! class_exists( '\Elementor\Core\Files\CSS\Post' ) ) {
			return;
		}
		$ids = array_filter( array( $this->assigned( 'header_block' ), $this->assigned( 'footer_block' ) ) );
		if ( ! $ids ) {
			return;
		}
		$el = \Elementor\Plugin::$instance;
		if ( isset( $el->frontend ) ) {
			$el->frontend->enqueue_styles();
		}
		foreach ( $ids as $id ) {
			$doc = isset( $el->documents ) ? $el->documents->get( $id ) : null;
			if ( $doc && $doc->is_built_with_elementor() ) {
				\Elementor\Core\Files\CSS\Post::create( $id )->enqueue();
			}
		}
	}

	public function render_header( $html ) {
		$id = $this->assigned( 'header_block' );
		return $id ? VST_Blocks::render_block( $id ) : $html;
	}

	public function render_footer( $html ) {
		$id = $this->assigned( 'footer_block' );
		return $id ? VST_Blocks::render_block( $id ) : $html;
	}

	public function menu() {
		add_submenu_page(
			'velocity',
			__( 'Theme Builder', 'velocity-storefront' ),
			__( 'Theme Builder', 'velocity-storefront' ),
			'manage_options',
			'velocity-theme-builder',
			array( $this, 'page' )
		);
	}

	public function page() {
		$s    = get_option( self::OPT, array() );
		$hb   = ( is_array( $s ) && ! empty( $s['header_block'] ) ) ? (int) $s['header_block'] : 0;
		$fb   = ( is_array( $s ) && ! empty( $s['footer_block'] ) ) ? (int) $s['footer_block'] : 0;
		$opts = class_exists( 'VST_Blocks' ) ? VST_Blocks::options() : array();
		$new  = admin_url( 'post-new.php?post_type=' . ( class_exists( 'VST_Blocks' ) ? VST_Blocks::CPT : 'vst_block' ) );
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Theme Builder', 'velocity-storefront' ); ?></h1>
			<p class="description" style="max-width:640px">
				<?php esc_html_e( 'Header ve footer için özel şablon (HTML Bloğu) atayabilirsin. Boş bırakırsan temanın VARSAYILAN header/footer’ı kullanılır (güvenli). Şablonu Elementor ile tasarla, sonra buradan ata. Yalnız Velocity teması aktifken geçerlidir.', 'velocity-storefront' ); ?>
			</p>
			<?php if ( isset( $_GET['saved'] ) ) : // phpcs:ignore WordPress.Security.NonceVerification.Recommended ?>
				<div class="notice notice-success is-dismissible"><p><?php esc_html_e( 'Kaydedildi.', 'velocity-storefront' ); ?></p></div>
			<?php endif; ?>
			<?php if ( empty( $opts ) ) : ?>
				<div class="notice notice-info inline"><p><?php esc_html_e( 'Henüz hiç HTML Bloğu yok. Önce bir şablon (blok) oluştur, sonra header/footer olarak ata.', 'velocity-storefront' ); ?></p></div>
			<?php endif; ?>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="vst_theme_builder">
				<?php wp_nonce_field( 'vst_theme_builder' ); ?>
				<table class="form-table">
					<tr>
						<th scope="row"><?php esc_html_e( 'Header şablonu', 'velocity-storefront' ); ?></th>
						<td>
							<select name="header_block">
								<option value="0"><?php esc_html_e( '— Varsayılan (tema header’ı) —', 'velocity-storefront' ); ?></option>
								<?php foreach ( $opts as $id => $title ) : ?>
									<option value="<?php echo (int) $id; ?>" <?php selected( $hb, (int) $id ); ?>><?php echo esc_html( $title ); ?></option>
								<?php endforeach; ?>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Footer şablonu', 'velocity-storefront' ); ?></th>
						<td>
							<select name="footer_block">
								<option value="0"><?php esc_html_e( '— Varsayılan (tema footer’ı) —', 'velocity-storefront' ); ?></option>
								<?php foreach ( $opts as $id => $title ) : ?>
									<option value="<?php echo (int) $id; ?>" <?php selected( $fb, (int) $id ); ?>><?php echo esc_html( $title ); ?></option>
								<?php endforeach; ?>
							</select>
						</td>
					</tr>
				</table>
				<?php submit_button( __( 'Kaydet', 'velocity-storefront' ) ); ?>
			</form>
			<p>
				<a href="<?php echo esc_url( $new ); ?>" class="button"><?php esc_html_e( 'Yeni Şablon (HTML Bloğu) Oluştur', 'velocity-storefront' ); ?></a>
				&nbsp;<span class="description"><?php esc_html_e( 'Bloğu Elementor ile tasarla, sonra buradan header/footer olarak ata.', 'velocity-storefront' ); ?></span>
			</p>
		</div>
		<?php
	}

	public function save() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'Yetki yok.', 'velocity-storefront' ) );
		}
		check_admin_referer( 'vst_theme_builder' );
		$s = get_option( self::OPT, array() );
		if ( ! is_array( $s ) ) {
			$s = array();
		}
		$s['header_block'] = isset( $_POST['header_block'] ) ? (int) $_POST['header_block'] : 0;
		$s['footer_block'] = isset( $_POST['footer_block'] ) ? (int) $_POST['footer_block'] : 0;
		update_option( self::OPT, $s );
		wp_safe_redirect( admin_url( 'admin.php?page=velocity-theme-builder&saved=1' ) );
		exit;
	}
}
