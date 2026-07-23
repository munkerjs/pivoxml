<?php
/**
 * Elementor widget'ı: "Off-Canvas Panel" (velocity-offcanvas).
 *
 * Buton → yandan (sol/sağ) açılan panel; içerik WYSIWYG veya kayıtlı HTML Bloğu. Modal motorunu
 * (assets/widgets.js initModals: portal/Esc/overlay/scroll-lock) yeniden kullanır; yalnız CSS ile kayar.
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Offcanvas
 */
class VST_Widget_Offcanvas extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-offcanvas';
	}

	public function get_title() {
		return __( 'Off-Canvas Panel', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-sidebar';
	}

	public function get_keywords() {
		return array( 'velocity', 'off-canvas', 'offcanvas', 'panel', 'drawer', 'yandan' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	public function get_script_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Off-Canvas Panel', 'velocity-storefront' ) ) );

		$this->add_control( 'button_text', array(
			'label'   => __( 'Buton metni', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Menü', 'velocity-storefront' ),
		) );
		$this->add_control( 'button_icon', array(
			'label'   => __( 'Buton ikonu', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::ICONS,
			'default' => array( 'value' => 'fas fa-bars', 'library' => 'fa-solid' ),
		) );
		$this->add_control( 'side', array(
			'label'   => __( 'Açılış yönü', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array( 'left' => __( 'Sol', 'velocity-storefront' ), 'right' => __( 'Sağ', 'velocity-storefront' ) ),
			'default' => 'left',
		) );
		$this->add_control( 'title', array(
			'label'   => __( 'Panel başlığı', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => '',
		) );
		$this->add_control( 'content_type', array(
			'label'   => __( 'İçerik türü', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::SELECT,
			'options' => array( 'wysiwyg' => __( 'Metin (WYSIWYG)', 'velocity-storefront' ), 'block' => __( 'HTML Bloğu', 'velocity-storefront' ) ),
			'default' => 'wysiwyg',
		) );
		$this->add_control( 'content', array(
			'label'     => __( 'İçerik', 'velocity-storefront' ),
			'type'      => \Elementor\Controls_Manager::WYSIWYG,
			'default'   => '<p>' . __( 'Panel içeriği buraya.', 'velocity-storefront' ) . '</p>',
			'condition' => array( 'content_type' => 'wysiwyg' ),
		) );
		$blocks = class_exists( 'VST_Blocks' ) ? VST_Blocks::options() : array();
		$this->add_control( 'block_id', array(
			'label'       => __( 'HTML Bloğu', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::SELECT,
			'options'     => array( '' => __( '— Seç —', 'velocity-storefront' ) ) + $blocks,
			'default'     => '',
			'label_block' => true,
			'condition'   => array( 'content_type' => 'block' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s        = $this->get_settings_for_display();
		$btn_text = isset( $s['button_text'] ) ? (string) $s['button_text'] : '';
		$side     = ( isset( $s['side'] ) && 'right' === $s['side'] ) ? 'right' : 'left';
		$title    = isset( $s['title'] ) ? (string) $s['title'] : '';
		$id       = 'vst-oc-' . $this->get_id();

		// İçerik: WYSIWYG veya HTML Bloğu.
		$body = '';
		if ( isset( $s['content_type'] ) && 'block' === $s['content_type'] ) {
			$bid  = isset( $s['block_id'] ) ? (int) $s['block_id'] : 0;
			$body = ( $bid && class_exists( 'VST_Blocks' ) ) ? VST_Blocks::render_block( $bid ) : '';
		} else {
			$body = wp_kses_post( isset( $s['content'] ) ? (string) $s['content'] : '' );
		}
		?>
		<div class="vst-oc">
			<button type="button" class="vst-oc-btn" data-vst-modal="<?php echo esc_attr( $id ); ?>">
				<?php if ( ! empty( $s['button_icon']['value'] ) ) : ?><span class="vst-oc-ico"><?php \Elementor\Icons_Manager::render_icon( $s['button_icon'], array( 'aria-hidden' => 'true' ) ); ?></span><?php endif; ?>
				<?php if ( '' !== trim( $btn_text ) ) : ?><span><?php echo esc_html( $btn_text ); ?></span><?php endif; ?>
			</button>
			<div class="vst-modal vst-modal--drawer vst-modal--<?php echo esc_attr( $side ); ?>" id="<?php echo esc_attr( $id ); ?>" role="dialog" aria-modal="true" aria-label="<?php echo esc_attr( $title ? $title : $btn_text ); ?>">
				<div class="vst-modal-box" role="document">
					<div class="vst-modal-head">
						<?php if ( '' !== trim( $title ) ) : ?><h3 class="vst-modal-title"><?php echo esc_html( $title ); ?></h3><?php endif; ?>
						<button type="button" class="vst-modal-close" data-vst-modal-close aria-label="<?php esc_attr_e( 'Kapat', 'velocity-storefront' ); ?>">
							<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>
						</button>
					</div>
					<div class="vst-modal-body"><?php echo $body; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- wp_kses_post / render_block ile hazırlandı. ?></div>
				</div>
			</div>
		</div>
		<?php
	}
}
