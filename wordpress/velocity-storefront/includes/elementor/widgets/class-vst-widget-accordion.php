<?php
/**
 * Elementor widget'ı: "Akordeon" (velocity-accordion).
 *
 * SSS/açılır-kapanır içerik listesi — native <details>/<summary> (sıfır JS, erişilebilir).
 * Opsiyonel "tek seferde bir açık" (details name) + opsiyonel FAQ JSON-LD şeması (SEO).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Widget_Accordion
 */
class VST_Widget_Accordion extends VST_Widget_Base {

	public function get_name() {
		return 'velocity-accordion';
	}

	public function get_title() {
		return __( 'Akordeon (SSS)', 'velocity-storefront' );
	}

	public function get_icon() {
		return 'eicon-accordion';
	}

	public function get_keywords() {
		return array( 'velocity', 'akordeon', 'accordion', 'sss', 'faq', 'aç kapa' );
	}

	public function get_style_depends() {
		return array( VST_Elementor::HANDLE );
	}

	protected function register_controls() {
		$this->start_controls_section( 'section_content', array( 'label' => __( 'Akordeon', 'velocity-storefront' ) ) );

		$repeater = new \Elementor\Repeater();
		$repeater->add_control( 'title', array(
			'label'   => __( 'Başlık', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::TEXT,
			'default' => __( 'Soru başlığı', 'velocity-storefront' ),
		) );
		$repeater->add_control( 'content', array(
			'label'   => __( 'İçerik', 'velocity-storefront' ),
			'type'    => \Elementor\Controls_Manager::WYSIWYG,
			'default' => '<p>' . __( 'Cevap metni buraya.', 'velocity-storefront' ) . '</p>',
		) );

		$this->add_control( 'items', array(
			'label'       => __( 'Maddeler', 'velocity-storefront' ),
			'type'        => \Elementor\Controls_Manager::REPEATER,
			'fields'      => $repeater->get_controls(),
			'title_field' => '{{{ title }}}',
			'default'     => array(
				array( 'title' => __( 'Kargo ne kadar sürede gelir?', 'velocity-storefront' ), 'content' => '<p>' . __( 'Siparişleriniz 1-3 iş günü içinde teslim edilir.', 'velocity-storefront' ) . '</p>' ),
				array( 'title' => __( 'İade koşulları nelerdir?', 'velocity-storefront' ), 'content' => '<p>' . __( 'İade süresi ve koşulları İptal ve İade Koşulları sayfamızda yazılıdır.', 'velocity-storefront' ) . '</p>' ),
			),
		) );

		$this->add_control( 'first_open', array(
			'label'        => __( 'İlk madde açık', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => 'yes',
		) );
		$this->add_control( 'exclusive', array(
			'label'        => __( 'Tek seferde bir açık', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => '',
			'description'  => __( 'Biri açılınca diğerleri kapanır (modern tarayıcılar).', 'velocity-storefront' ),
		) );
		$this->add_control( 'schema', array(
			'label'        => __( 'FAQ SEO şeması (JSON-LD)', 'velocity-storefront' ),
			'type'         => \Elementor\Controls_Manager::SWITCHER,
			'return_value' => 'yes',
			'default'      => '',
			'description'  => __( 'Sayfada tek SSS bloğunda açın (Google zengin sonuç).', 'velocity-storefront' ),
		) );

		$this->end_controls_section();
	}

	protected function render() {
		$s     = $this->get_settings_for_display();
		$items = isset( $s['items'] ) && is_array( $s['items'] ) ? $s['items'] : array();
		if ( empty( $items ) ) {
			return;
		}
		$first_open = ( isset( $s['first_open'] ) && 'yes' === $s['first_open'] );
		$exclusive  = ( isset( $s['exclusive'] ) && 'yes' === $s['exclusive'] );
		$group      = 'vst-acc-' . $this->get_id();
		?>
		<div class="vst-accordion">
			<?php foreach ( $items as $i => $item ) :
				$title   = isset( $item['title'] ) ? (string) $item['title'] : '';
				$content = isset( $item['content'] ) ? (string) $item['content'] : '';
				if ( '' === trim( $title ) ) { continue; }
				$open = ( $first_open && 0 === $i ) ? ' open' : '';
				?>
				<details class="vst-acc-item"<?php echo $exclusive ? ' name="' . esc_attr( $group ) . '"' : ''; ?><?php echo $open; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>>
					<summary class="vst-acc-head">
						<span><?php echo esc_html( $title ); ?></span>
						<svg class="vst-acc-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
					</summary>
					<div class="vst-acc-body"><?php echo wp_kses_post( $content ); ?></div>
				</details>
			<?php endforeach; ?>
		</div>
		<?php
		if ( isset( $s['schema'] ) && 'yes' === $s['schema'] ) {
			$faq = array();
			foreach ( $items as $item ) {
				$q = isset( $item['title'] ) ? trim( wp_strip_all_tags( (string) $item['title'] ) ) : '';
				$a = isset( $item['content'] ) ? trim( wp_strip_all_tags( (string) $item['content'] ) ) : '';
				if ( '' === $q || '' === $a ) { continue; }
				$faq[] = array(
					'@type'          => 'Question',
					'name'           => $q,
					'acceptedAnswer' => array( '@type' => 'Answer', 'text' => $a ),
				);
			}
			if ( ! empty( $faq ) ) {
				$schema = array( '@context' => 'https://schema.org', '@type' => 'FAQPage', 'mainEntity' => $faq );
				echo '<script type="application/ld+json">' . wp_json_encode( $schema ) . '</script>'; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
			}
		}
	}
}
