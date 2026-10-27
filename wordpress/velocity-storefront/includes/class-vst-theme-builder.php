<?php
/**
 * Theme Builder — özel header / footer / ÜRÜN SAYFASI / MAĞAZA (arşiv) ŞABLONLARI (vst_block) ata.
 *
 * Ürün ve mağaza şablonları `template_include` ile sayfanın tamamını şablon bloğuyla basar (get_header/get_footer
 * korunur); içerik Elementor'da "Ürün Sayfası Öğesi" / "Mağaza Sayfası Öğesi" widget'larıyla kurulur (başlık, galeri,
 * fiyat, sepete ekle, sekmeler…; ürünler + filtreler). Atanmamış/yayında olmayan şablon → temanın normal sayfası.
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

	/** Atanabilir şablon yuvaları: ayar anahtarı → yönetim etiketi. */
	const SLOTS = array(
		'header_block'         => 'Header şablonu',
		'footer_block'         => 'Footer şablonu',
		'single_product_block' => 'Ürün sayfası şablonu',
		'archive_block'        => 'Mağaza / kategori sayfası şablonu',
	);

	public function __construct() {
		add_filter( 'velocity_custom_header', array( $this, 'render_header' ) );
		add_filter( 'velocity_custom_footer', array( $this, 'render_footer' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_template_css' ), 20 );
		add_filter( 'template_include', array( $this, 'template_include' ), 99 );
		// Şablon dosyaları atanan blok id'sini bu filtrelerden okur (sınıf örneğine global erişim gerekmez).
		add_filter( 'vst_theme_builder_single_block', function () { return $this->assigned( 'single_product_block' ); } );
		add_filter( 'vst_theme_builder_archive_block', function () { return $this->assigned( 'archive_block' ); } );
		if ( is_admin() ) {
			add_action( 'admin_menu', array( $this, 'menu' ), 20 );
			add_action( 'admin_post_vst_theme_builder', array( $this, 'save' ) );
		}
	}

	/** Atanan (ve GEÇERLİ: yayında + doğru CPT) blok id'si; yoksa 0 → varsayılana düşülür. */
	public function assigned( $key ) {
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
		$ids = array_filter( array( $this->assigned( 'header_block' ), $this->assigned( 'footer_block' ), $this->page_block() ) );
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

	/** Bu istekte sayfanın tamamını basacak ürün/mağaza şablonu (yoksa 0). */
	public function page_block() {
		if ( ! function_exists( 'is_product' ) || is_admin() || is_embed() ) {
			return 0;
		}
		$id = 0;
		if ( is_product() ) {
			$id = $this->assigned( 'single_product_block' );
		} elseif ( is_shop() || is_product_taxonomy() ) {
			$id = $this->assigned( 'archive_block' );
		}
		// YALNIZ Elementor açık ve şablon Elementor ile kurulmuşsa: aksi halde render_block post_content'e düşer —
		// Elementor'un editörde kaydettiği düz HTML kopyası ÖRNEK ürünü içerir → her ürün sayfası aynı ürünü/fiyatı
		// gösterirdi (Merchant fiyat uyuşmazlığı). Elementor kapalı/güvenli modda temanın normal sayfasına düş.
		if ( ! $id || ! class_exists( '\Elementor\Plugin' ) || ! isset( \Elementor\Plugin::$instance->documents ) ) {
			return 0;
		}
		$doc = \Elementor\Plugin::$instance->documents->get( $id );
		return ( $doc && $doc->is_built_with_elementor() ) ? $id : 0;
	}

	/** Ürün / mağaza sayfası şablonu atanmışsa WooCommerce şablonu yerine eklentinin sarmalayıcı şablonu. */
	public function template_include( $template ) {
		$id = $this->page_block();
		if ( ! $id ) {
			return $template;
		}
		$file = VST_DIR . 'includes/templates/' . ( is_product() ? 'theme-builder-single.php' : 'theme-builder-archive.php' );
		return file_exists( $file ) ? $file : $template;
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
		$opts = class_exists( 'VST_Blocks' ) ? VST_Blocks::options() : array();
		$new  = admin_url( 'post-new.php?post_type=' . ( class_exists( 'VST_Blocks' ) ? VST_Blocks::CPT : 'vst_block' ) );
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Theme Builder', 'velocity-storefront' ); ?></h1>
			<p class="description" style="max-width:640px">
				<?php esc_html_e( 'Header, footer, ürün sayfası ve mağaza sayfası için özel şablon (HTML Bloğu) atayabilirsin. Boş bırakırsan temanın VARSAYILAN sayfası kullanılır (güvenli). Şablonu Elementor ile tasarla, sonra buradan ata. Header/footer yalnız Velocity teması aktifken geçerlidir; header’da sepet/arama/hesap için “Header Öğesi” widget’ını kullan.', 'velocity-storefront' ); ?>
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
					<?php foreach ( self::SLOTS as $key => $label ) : $cur = ( is_array( $s ) && ! empty( $s[ $key ] ) ) ? (int) $s[ $key ] : 0; ?>
					<tr>
						<th scope="row"><?php echo esc_html( $label ); ?></th>
						<td>
							<select name="<?php echo esc_attr( $key ); ?>">
								<option value="0"><?php esc_html_e( '— Varsayılan (temanın kendi sayfası) —', 'velocity-storefront' ); ?></option>
								<?php foreach ( $opts as $id => $title ) : ?>
									<option value="<?php echo (int) $id; ?>" <?php selected( $cur, (int) $id ); ?>><?php echo esc_html( $title ); ?></option>
								<?php endforeach; ?>
							</select>
							<?php if ( 'single_product_block' === $key ) : ?>
								<p class="description"><?php esc_html_e( 'Şablonu Elementor’da “Ürün Sayfası Öğesi” widget’larıyla kurun (galeri, başlık, fiyat, sepete ekle, sekmeler, benzer ürünler…).', 'velocity-storefront' ); ?></p>
							<?php elseif ( 'archive_block' === $key ) : ?>
								<p class="description"><?php esc_html_e( 'Şablonu “Mağaza Sayfası Öğesi” widget’larıyla kurun (başlık, ürün listesi, filtreler). Filtre/sıralama sayfa yenilenmeden çalışır.', 'velocity-storefront' ); ?></p>
							<?php endif; ?>
						</td>
					</tr>
					<?php endforeach; ?>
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
		foreach ( array_keys( self::SLOTS ) as $key ) {
			$s[ $key ] = isset( $_POST[ $key ] ) ? absint( $_POST[ $key ] ) : 0;
		}
		update_option( self::OPT, $s );
		wp_safe_redirect( admin_url( 'admin.php?page=velocity-theme-builder&saved=1' ) );
		exit;
	}
}
