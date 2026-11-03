<?php
/**
 * SEO meta okuma/yazma — SAYFA (post) + KATEGORİ/MARKA (term) için. Aktif SEO eklentisi (Rank Math /
 * SeoPress) OTOMATİK algılanır; normalize alanlar (title/description/focus/noindex/ogTitle/ogDescription)
 * eklentinin kendi meta anahtarlarına eşlenir. Rank Math'in dizi-robots'u + SeoPress'in yes/no alanları
 * dahil tüm eşleme burada (tek yer). SaaS bu uca normalize alan gönderir; anahtarları bilmesi gerekmez.
 *
 * SEO eklentisi yoksa ve tema Pivomart ise (≥0.2.24 dahili SEO) alanlar temanın meta anahtarlarına yazılır
 * (`_pm_seo_title|_pm_seo_desc|_pm_seo_focus|_pm_seo_noindex|_pm_seo_og_title|_pm_seo_og_desc`); arka uç adı 'pivomart'.
 *
 * Uçlar (yetki: manage_options):
 *   GET  velocity/v1/seo-meta?type=post|term&id=<id>            → { ok, plugin, seo:{...} }
 *   POST velocity/v1/seo-meta  { type, id, seo:{...} }          → yalnız gönderilen alanları yazar
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Seo
 */
class VST_Seo {

	public function hooks() {
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	public function perm() {
		return current_user_can( 'manage_options' );
	}

	public function routes() {
		$args = array( 'permission_callback' => array( $this, 'perm' ) );
		register_rest_route(
			VST_REST_NS,
			'/seo-meta',
			array(
				array_merge( $args, array( 'methods' => WP_REST_Server::READABLE, 'callback' => array( $this, 'get_seo' ) ) ),
				array_merge( $args, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'set_seo' ) ) ),
			)
		);
	}

	/** Pivomart dahili SEO anahtarları (normalize alan → meta). */
	const PM_KEYS = array( 'title' => '_pm_seo_title', 'description' => '_pm_seo_desc', 'focus' => '_pm_seo_focus', 'ogTitle' => '_pm_seo_og_title', 'ogDescription' => '_pm_seo_og_desc' );

	/** Aktif SEO arka ucu: 'rankmath' | 'seopress' | 'pivomart' (eklenti yok, tema Pivomart ya da PivoAffiliate) | '' (yoksa). */
	public function detect_plugin() {
		if ( defined( 'RANK_MATH_VERSION' ) || class_exists( 'RankMath', false ) ) {
			return 'rankmath';
		}
		if ( defined( 'SEOPRESS_VERSION' ) || function_exists( 'seopress_init' ) || defined( 'SEOPRESS_PLUGIN_FILE' ) ) {
			return 'seopress';
		}
		// PivoAffiliate (≥1.0.0, kendi başına tema) aynı `_pm_seo_*` anahtarlarını okur → aynı arka uç.
		if ( in_array( get_option( 'template' ), array( 'pivomart', 'pivoaffiliate' ), true ) && ! defined( 'WPSEO_VERSION' ) && ! defined( 'AIOSEO_VERSION' ) ) {
			return 'pivomart';
		}
		return '';
	}

	/** type+id'ye göre meta okuyucu döndürür. */
	private function reader( $type, $id ) {
		return ( 'term' === $type )
			? function ( $key ) use ( $id ) { return get_term_meta( $id, $key, true ); }
			: function ( $key ) use ( $id ) { return get_post_meta( $id, $key, true ); };
	}

	/** type+id'ye göre meta yazıcı döndürür. */
	private function writer( $type, $id ) {
		return ( 'term' === $type )
			? function ( $key, $val ) use ( $id ) { update_term_meta( $id, $key, $val ); }
			: function ( $key, $val ) use ( $id ) { update_post_meta( $id, $key, $val ); };
	}

	/** GET: mevcut normalize SEO alanları. */
	public function get_seo( WP_REST_Request $r ) {
		$type   = ( 'term' === $r->get_param( 'type' ) ) ? 'term' : 'post';
		$id     = absint( $r->get_param( 'id' ) );
		$plugin = $this->detect_plugin();
		if ( ! $id ) {
			return new WP_Error( 'vst_seo_id', __( 'id gerekli.', 'velocity-storefront' ), array( 'status' => 400 ) );
		}
		$seo = array( 'title' => '', 'description' => '', 'focus' => '', 'noindex' => false, 'ogTitle' => '', 'ogDescription' => '' );
		if ( '' !== $plugin ) {
			$g = $this->reader( $type, $id );
			if ( 'pivomart' === $plugin ) {
				foreach ( self::PM_KEYS as $k => $meta ) {
					$seo[ $k ] = (string) $g( $meta );
				}
				$seo['noindex'] = '1' === (string) $g( '_pm_seo_noindex' );
			} elseif ( 'rankmath' === $plugin ) {
				$seo['title']         = (string) $g( 'rank_math_title' );
				$seo['description']   = (string) $g( 'rank_math_description' );
				$seo['focus']         = (string) $g( 'rank_math_focus_keyword' );
				$robots               = $g( 'rank_math_robots' );
				$seo['noindex']       = is_array( $robots ) && in_array( 'noindex', $robots, true );
				$seo['ogTitle']       = (string) $g( 'rank_math_facebook_title' );
				$seo['ogDescription'] = (string) $g( 'rank_math_facebook_description' );
			} else {
				$seo['title']         = (string) $g( '_seopress_titles_title' );
				$seo['description']   = (string) $g( '_seopress_titles_desc' );
				$seo['focus']         = (string) $g( '_seopress_analysis_target_kw' );
				$seo['noindex']       = 'yes' === (string) $g( '_seopress_robots_index' );
				$seo['ogTitle']       = (string) $g( '_seopress_social_fb_title' );
				$seo['ogDescription'] = (string) $g( '_seopress_social_fb_desc' );
			}
		}
		return rest_ensure_response( array( 'ok' => true, 'plugin' => $plugin, 'seo' => $seo ) );
	}

	/** POST: yalnız gönderilen alanları eklentinin anahtarlarına yazar. */
	public function set_seo( WP_REST_Request $r ) {
		$type   = ( 'term' === $r->get_param( 'type' ) ) ? 'term' : 'post';
		$id     = absint( $r->get_param( 'id' ) );
		$seo    = $r->get_param( 'seo' );
		$plugin = $this->detect_plugin();
		if ( ! $id || ! is_array( $seo ) ) {
			return new WP_Error( 'vst_seo_args', __( 'id ve seo gerekli.', 'velocity-storefront' ), array( 'status' => 400 ) );
		}
		if ( '' === $plugin ) {
			return new WP_Error( 'vst_seo_none', __( 'Sitede desteklenen SEO eklentisi (Rank Math / SeoPress) ya da Pivomart teması bulunamadı.', 'velocity-storefront' ), array( 'status' => 409 ) );
		}

		$title   = array_key_exists( 'title', $seo ) ? sanitize_text_field( (string) $seo['title'] ) : null;
		$desc    = array_key_exists( 'description', $seo ) ? sanitize_text_field( (string) $seo['description'] ) : null;
		$focus   = array_key_exists( 'focus', $seo ) ? sanitize_text_field( (string) $seo['focus'] ) : null;
		$ogt     = array_key_exists( 'ogTitle', $seo ) ? sanitize_text_field( (string) $seo['ogTitle'] ) : null;
		$ogd     = array_key_exists( 'ogDescription', $seo ) ? sanitize_text_field( (string) $seo['ogDescription'] ) : null;
		$noindex = array_key_exists( 'noindex', $seo ) ? (bool) $seo['noindex'] : null;

		$set = $this->writer( $type, $id );
		if ( 'pivomart' === $plugin ) {
			foreach ( array( 'title' => $title, 'description' => $desc, 'focus' => $focus, 'ogTitle' => $ogt, 'ogDescription' => $ogd ) as $k => $v ) {
				if ( null !== $v ) {
					$set( self::PM_KEYS[ $k ], $v );
				}
			}
			if ( null !== $noindex ) {
				$set( '_pm_seo_noindex', $noindex ? '1' : '' );
			}
		} elseif ( 'rankmath' === $plugin ) {
			if ( null !== $title ) { $set( 'rank_math_title', $title ); }
			if ( null !== $desc ) { $set( 'rank_math_description', $desc ); }
			if ( null !== $focus ) { $set( 'rank_math_focus_keyword', $focus ); }
			if ( null !== $ogt ) { $set( 'rank_math_facebook_title', $ogt ); }
			if ( null !== $ogd ) { $set( 'rank_math_facebook_description', $ogd ); }
			if ( null !== $noindex ) {
				// Rank Math robots bir DİZİ override'dır; tüm diziyi ezmeyelim — yalnız 'noindex' üyeliğini
				// aç/kapa, diğer direktifleri (nofollow/noarchive…) koru; boş kalırsa override'ı tamamen kaldır
				// (global ayara dön). Aksi halde ['index'] yazmak global-noindex'i ezer + diğer bayrakları siler.
				$g   = $this->reader( $type, $id );
				$cur = $g( 'rank_math_robots' );
				$cur = is_array( $cur ) ? array_values( array_diff( $cur, array( 'noindex', 'index' ) ) ) : array();
				if ( $noindex ) {
					$cur[] = 'noindex';
				}
				if ( empty( $cur ) ) {
					if ( 'term' === $type ) { delete_term_meta( $id, 'rank_math_robots' ); } else { delete_post_meta( $id, 'rank_math_robots' ); }
				} else {
					$set( 'rank_math_robots', $cur );
				}
			}
		} else {
			if ( null !== $title ) { $set( '_seopress_titles_title', $title ); }
			if ( null !== $desc ) { $set( '_seopress_titles_desc', $desc ); }
			if ( null !== $focus ) { $set( '_seopress_analysis_target_kw', $focus ); }
			if ( null !== $ogt ) { $set( '_seopress_social_fb_title', $ogt ); }
			if ( null !== $ogd ) { $set( '_seopress_social_fb_desc', $ogd ); }
			if ( null !== $noindex ) { $set( '_seopress_robots_index', $noindex ? 'yes' : '' ); }
		}
		if ( class_exists( 'VST_Cache' ) ) {
			VST_Cache::purge_all();
		}
		return rest_ensure_response( array( 'ok' => true, 'plugin' => $plugin ) );
	}
}
