<?php
/**
 * Ürün kişiselleştirme (≥0.77.0). PivoXML ürün kartı > Kişiselleştirme → Woo meta `_vst_personalization` (JSON):
 *   {"v":1,"fields":[{id,type,label,help?,required,placeholder?,maxLength?,options?[{label,price?,hex?}],price?,accept?[],maxMb?}]}
 * Türler: text | textarea | select | color | checkbox | image | file.
 *
 * Ürün sayfasında "Sepete ekle"nin üstüne alanları çizer; görsel/dosya AJAX ile güvenli yüklenir (izinli uzantı + içerik
 * denetimi + rastgele ad + PHP çalıştırma kapalı klasör). Sepet satırına yazılır (farklı kişiselleştirme = ayrı satır),
 * ek ücret birim fiyata eklenir, sepet/ödeme sayfasında ve siparişte görünür. Sipariş kalemine görünür meta (başlık → değer)
 * + gizli `_vst_pz` (yapısal JSON; PivoXML panel sipariş detayı okur). Siparişe girmeyen yüklemeler 3 gün sonra silinir.
 *
 * @package VelocityStorefront
 */

defined( 'ABSPATH' ) || exit;

class VST_Personalization {

	const META     = '_vst_personalization';
	const DIR      = 'vst-personalization';
	const NONCE    = 'vst_pz';
	const CRON     = 'vst_pz_cleanup';
	const TYPES    = array( 'text', 'textarea', 'select', 'color', 'checkbox', 'image', 'file' );
	const IMG_EXTS = array( 'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic' );
	const ALL_EXTS = array( 'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'pdf', 'dxf', 'stl', '3mf', 'obj', 'txt' );

	/** @var array<int,array> istek içi ayar önbelleği */
	private static $cache = array();

	public static function hooks() {
		add_action( 'woocommerce_before_add_to_cart_button', array( __CLASS__, 'render' ), 5 );
		add_filter( 'woocommerce_add_to_cart_validation', array( __CLASS__, 'validate' ), 20, 3 );
		add_filter( 'woocommerce_add_cart_item_data', array( __CLASS__, 'cart_item_data' ), 20, 2 );
		add_filter( 'woocommerce_add_cart_item', array( __CLASS__, 'apply_price' ), 20, 1 );
		add_filter( 'woocommerce_get_cart_item_from_session', array( __CLASS__, 'from_session' ), 20, 2 );
		// Adet paketi (VST_Bundle, 20) fiyatı her hesaplamada mutlak yazar → paket satırında ek ücreti onun ARDINDAN ekle.
		add_action( 'woocommerce_before_calculate_totals', array( __CLASS__, 'after_bundle' ), 21 );
		add_filter( 'woocommerce_get_item_data', array( __CLASS__, 'item_data' ), 20, 2 );
		add_action( 'woocommerce_checkout_create_order_line_item', array( __CLASS__, 'order_item' ), 20, 4 );
		add_filter( 'woocommerce_order_item_display_meta_value', array( __CLASS__, 'display_meta_value' ), 20, 3 );
		add_filter( 'woocommerce_order_item_get_formatted_meta_data', array( __CLASS__, 'hide_raw_meta' ), 20, 1 );
		// Listelerde: kişiselleştirmeli ürün sepete doğrudan eklenmez, ürün sayfasına gider.
		add_filter( 'woocommerce_product_add_to_cart_url', array( __CLASS__, 'loop_url' ), 20, 2 );
		add_filter( 'woocommerce_product_add_to_cart_text', array( __CLASS__, 'loop_text' ), 20, 2 );
		add_filter( 'woocommerce_product_supports', array( __CLASS__, 'loop_supports' ), 20, 3 );
		add_action( 'woocommerce_store_api_validate_add_to_cart', array( __CLASS__, 'store_api_validate' ), 10, 2 );
		add_action( 'wp_ajax_vst_pz_upload', array( __CLASS__, 'upload' ) );
		add_action( 'wp_ajax_nopriv_vst_pz_upload', array( __CLASS__, 'upload' ) );
		add_action( self::CRON, array( __CLASS__, 'cleanup' ) );
		add_action( 'init', array( __CLASS__, 'schedule' ) );
	}

	/* ───────────────────────── Ayar ───────────────────────── */

	/** Ürünün (varyasyonsa ana ürünün) temizlenmiş alan listesi; yoksa boş dizi. */
	public static function fields( $product_id ) {
		$product_id = (int) $product_id;
		if ( $product_id <= 0 ) {
			return array();
		}
		if ( isset( self::$cache[ $product_id ] ) ) {
			return self::$cache[ $product_id ];
		}
		$pid = $product_id;
		$p   = function_exists( 'wc_get_product' ) ? wc_get_product( $product_id ) : null;
		if ( $p && $p->is_type( 'variation' ) ) {
			$pid = (int) $p->get_parent_id();
		}
		$raw = get_post_meta( $pid, self::META, true );
		self::$cache[ $product_id ] = self::normalize( is_string( $raw ) ? json_decode( $raw, true ) : $raw );
		return self::$cache[ $product_id ];
	}

	/** Meta → güvenli alan listesi (panel zaten temizler; site tarafında da tekrar). */
	public static function normalize( $data ) {
		if ( ! is_array( $data ) || empty( $data['fields'] ) || ! is_array( $data['fields'] ) ) {
			return array();
		}
		$out  = array();
		$seen = array();
		foreach ( array_slice( $data['fields'], 0, 10 ) as $f ) {
			if ( ! is_array( $f ) ) {
				continue;
			}
			$type  = isset( $f['type'] ) ? (string) $f['type'] : '';
			$id    = isset( $f['id'] ) ? preg_replace( '/[^a-z0-9_]/', '', strtolower( (string) $f['id'] ) ) : '';
			$label = isset( $f['label'] ) ? trim( wp_strip_all_tags( (string) $f['label'] ) ) : '';
			if ( ! in_array( $type, self::TYPES, true ) || '' === $id || '' === $label || isset( $seen[ $id ] ) ) {
				continue;
			}
			$seen[ $id ] = true;
			$field       = array(
				'id'          => substr( $id, 0, 24 ),
				'type'        => $type,
				'label'       => mb_substr( $label, 0, 80 ),
				'help'        => isset( $f['help'] ) ? mb_substr( wp_strip_all_tags( (string) $f['help'] ), 0, 200 ) : '',
				'required'    => ! empty( $f['required'] ) && 'checkbox' !== $type,
				'placeholder' => isset( $f['placeholder'] ) ? mb_substr( wp_strip_all_tags( (string) $f['placeholder'] ), 0, 80 ) : '',
				'maxLength'   => 0,
				'price'       => self::money( $f['price'] ?? 0 ),
				'options'     => array(),
				'accept'      => array(),
				'maxMb'       => 10,
			);
			if ( 'text' === $type || 'textarea' === $type ) {
				$cap                = 'text' === $type ? 200 : 2000;
				$max                = isset( $f['maxLength'] ) ? (int) $f['maxLength'] : 0;
				$field['maxLength'] = $max > 0 ? min( $max, $cap ) : ( 'text' === $type ? 40 : 500 );
			}
			if ( 'select' === $type || 'color' === $type ) {
				foreach ( array_slice( (array) ( $f['options'] ?? array() ), 0, 30 ) as $o ) {
					$ol = is_array( $o ) && isset( $o['label'] ) ? mb_substr( trim( wp_strip_all_tags( (string) $o['label'] ) ), 0, 60 ) : '';
					if ( '' === $ol ) {
						continue;
					}
					$hex                = is_array( $o ) && isset( $o['hex'] ) && preg_match( '/^#[0-9a-f]{6}$/i', (string) $o['hex'] ) ? strtolower( (string) $o['hex'] ) : '#cccccc';
					$field['options'][] = array( 'label' => $ol, 'price' => self::money( $o['price'] ?? 0 ), 'hex' => $hex );
				}
				if ( ! $field['options'] ) {
					continue;
				}
			}
			if ( 'image' === $type || 'file' === $type ) {
				$allowed         = 'image' === $type ? self::IMG_EXTS : self::ALL_EXTS;
				$acc             = array_values( array_intersect( array_map( 'strtolower', (array) ( $f['accept'] ?? array() ) ), $allowed ) );
				$field['accept'] = $acc ? $acc : ( 'image' === $type ? array( 'jpg', 'jpeg', 'png', 'webp' ) : array( 'pdf', 'jpg', 'jpeg', 'png' ) );
				$mb              = isset( $f['maxMb'] ) ? (int) $f['maxMb'] : 10;
				$field['maxMb']  = max( 1, min( 50, $mb ) );
			}
			$out[] = $field;
		}
		return $out;
	}

	private static function money( $v ) {
		$n = is_numeric( $v ) ? (float) $v : (float) str_replace( ',', '.', (string) $v );
		return $n > 0 ? round( min( $n, 1000000 ), 2 ) : 0.0;
	}

	/* ───────────────────────── Ürün sayfası ───────────────────────── */

	public static function render() {
		global $product;
		if ( ! $product instanceof WC_Product ) {
			return;
		}
		$fields = self::fields( $product->get_id() );
		if ( ! $fields ) {
			return;
		}
		$posted = isset( $_POST['vst_pz'] ) && is_array( $_POST['vst_pz'] ) ? wp_unslash( $_POST['vst_pz'] ) : array(); // phpcs:ignore WordPress.Security.NonceVerification,WordPress.Security.ValidatedSanitizedInput
		$fmt    = static function ( $n ) {
			return function_exists( 'wc_price' ) ? wp_strip_all_tags( wc_price( $n ) ) : (string) $n;
		};
		echo '<div class="vst-pz" data-vst-pz data-ajax="' . esc_url( admin_url( 'admin-ajax.php' ) ) . '" data-nonce="' . esc_attr( wp_create_nonce( self::NONCE ) ) . '" data-product="' . (int) $product->get_id() . '">';
		foreach ( $fields as $f ) {
			$name = 'vst_pz[' . $f['id'] . ']';
			$val  = isset( $posted[ $f['id'] ] ) && is_string( $posted[ $f['id'] ] ) ? $posted[ $f['id'] ] : '';
			$req  = $f['required'] ? ' <span class="vst-pz__req" aria-hidden="true">*</span>' : '';
			$add  = $f['price'] > 0 ? ' <span class="vst-pz__price">(+' . esc_html( $fmt( $f['price'] ) ) . ')</span>' : '';
			$fid  = 'vst-pz-' . $f['id'];
			echo '<div class="vst-pz__field vst-pz__field--' . esc_attr( $f['type'] ) . '">';
			if ( 'checkbox' === $f['type'] ) {
				echo '<label class="vst-pz__check"><input type="checkbox" name="' . esc_attr( $name ) . '" value="1"' . checked( '1', $val, false ) . '> <span>' . esc_html( $f['label'] ) . '</span>' . $add . '</label>'; // phpcs:ignore WordPress.Security.EscapeOutput
			} else {
				echo '<label class="vst-pz__label" for="' . esc_attr( $fid ) . '">' . esc_html( $f['label'] ) . $req . $add . '</label>'; // phpcs:ignore WordPress.Security.EscapeOutput
			}
			$required = $f['required'] ? ' required aria-required="true"' : '';
			switch ( $f['type'] ) {
				case 'text':
					echo '<input type="text" class="input-text vst-pz__input" id="' . esc_attr( $fid ) . '" name="' . esc_attr( $name ) . '" value="' . esc_attr( $val ) . '" maxlength="' . (int) $f['maxLength'] . '" placeholder="' . esc_attr( $f['placeholder'] ) . '"' . $required . '>'; // phpcs:ignore WordPress.Security.EscapeOutput
					break;
				case 'textarea':
					echo '<textarea class="input-text vst-pz__input" id="' . esc_attr( $fid ) . '" name="' . esc_attr( $name ) . '" rows="3" maxlength="' . (int) $f['maxLength'] . '" placeholder="' . esc_attr( $f['placeholder'] ) . '"' . $required . '>' . esc_textarea( $val ) . '</textarea>'; // phpcs:ignore WordPress.Security.EscapeOutput
					break;
				case 'select':
					echo '<select class="vst-pz__input" id="' . esc_attr( $fid ) . '" name="' . esc_attr( $name ) . '"' . $required . '><option value="">' . esc_html__( 'Seçiniz', 'velocity-storefront' ) . '</option>'; // phpcs:ignore WordPress.Security.EscapeOutput
					foreach ( $f['options'] as $o ) {
						echo '<option value="' . esc_attr( $o['label'] ) . '"' . selected( $o['label'], $val, false ) . '>' . esc_html( $o['label'] . ( $o['price'] > 0 ? ' (+' . $fmt( $o['price'] ) . ')' : '' ) ) . '</option>';
					}
					echo '</select>';
					break;
				case 'color':
					echo '<div class="vst-pz__swatches" id="' . esc_attr( $fid ) . '" role="radiogroup">';
					foreach ( $f['options'] as $i => $o ) {
						$title = $o['label'] . ( $o['price'] > 0 ? ' (+' . $fmt( $o['price'] ) . ')' : '' );
						echo '<label class="vst-pz__swatch" title="' . esc_attr( $title ) . '"><input type="radio" name="' . esc_attr( $name ) . '" value="' . esc_attr( $o['label'] ) . '"' . checked( $o['label'], $val, false ) . ( $f['required'] && 0 === $i ? ' required' : '' ) . '><span style="background:' . esc_attr( $o['hex'] ) . '"></span><em>' . esc_html( $o['label'] ) . '</em></label>';
					}
					echo '</div>';
					break;
				case 'image':
				case 'file':
					$accept = implode( ',', array_map( static function ( $e ) { return '.' . $e; }, $f['accept'] ) );
					echo '<div class="vst-pz__upload" data-field="' . esc_attr( $f['id'] ) . '" data-max="' . (int) $f['maxMb'] . '">';
					echo '<input type="file" class="vst-pz__file" id="' . esc_attr( $fid ) . '" accept="' . esc_attr( $accept ) . '">';
					echo '<input type="hidden" name="' . esc_attr( $name ) . '" value="' . esc_attr( preg_match( '#^\d{4}/\d{2}/[a-f0-9]{32}\.[a-z0-9]{2,4}$#', $val ) ? $val : '' ) . '"' . ( $f['required'] ? ' data-required="1"' : '' ) . '>';
					echo '<input type="hidden" name="vst_pz_name[' . esc_attr( $f['id'] ) . ']" value="">';
					echo '<span class="vst-pz__status" aria-live="polite">' . esc_html( strtoupper( implode( ', ', $f['accept'] ) ) . ' · en fazla ' . $f['maxMb'] . ' MB' ) . '</span>';
					echo '</div>';
					break;
			}
			if ( '' !== $f['help'] ) {
				echo '<small class="vst-pz__help">' . esc_html( $f['help'] ) . '</small>';
			}
			echo '</div>';
		}
		echo '</div>';
		self::assets();
	}

	private static function assets() {
		static $done = false;
		if ( $done ) {
			return;
		}
		$done = true;
		?>
<style>
.vst-pz{display:grid;gap:14px;margin:0 0 16px;width:100%}
.vst-pz__field{display:grid;gap:6px}
.vst-pz__label{font-weight:600;font-size:14px}
.vst-pz__req{color:#d63638}
.vst-pz__price{font-weight:400;opacity:.75}
.vst-pz__input{width:100%;box-sizing:border-box}
.vst-pz__help{opacity:.7;font-size:12px}
.vst-pz__check{display:flex;align-items:center;gap:8px;cursor:pointer}
.vst-pz__swatches{display:flex;flex-wrap:wrap;gap:8px}
.vst-pz__swatch{position:relative;cursor:pointer}
.vst-pz__swatch input{position:absolute;opacity:0;width:1px;height:1px}
.vst-pz__swatch span{display:block;width:32px;height:32px;border-radius:50%;border:2px solid rgba(0,0,0,.15)}
.vst-pz__swatch input:checked+span{box-shadow:0 0 0 2px #fff,0 0 0 4px currentColor}
.vst-pz__swatch input:focus-visible+span{outline:2px solid currentColor;outline-offset:3px}
.vst-pz__swatch em{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.vst-pz__upload{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px;border:1px dashed rgba(0,0,0,.25);border-radius:6px}
.vst-pz__status{font-size:12px;opacity:.8}
.vst-pz__status.is-ok{color:#0a7d33;opacity:1}
.vst-pz__status.is-err{color:#d63638;opacity:1}
.vst-pz__thumb{width:48px;height:48px;object-fit:cover;border-radius:4px}
</style>
<script>
(function(){
	function init(root){
		if(root.dataset.vstPzReady)return;root.dataset.vstPzReady='1';
		var form=root.closest('form');var busy=0;
		root.querySelectorAll('.vst-pz__upload').forEach(function(box){
			var file=box.querySelector('.vst-pz__file'),hid=box.querySelector('input[type=hidden][name^="vst_pz["]'),nm=box.querySelector('input[name^="vst_pz_name"]'),st=box.querySelector('.vst-pz__status');
			file.addEventListener('change',function(){
				var f=file.files&&file.files[0];if(!f)return;
				var max=parseInt(box.dataset.max||'10',10);
				if(f.size>max*1048576){st.className='vst-pz__status is-err';st.textContent='Dosya en fazla '+max+' MB olabilir.';file.value='';return;}
				var fd=new FormData();fd.append('action','vst_pz_upload');fd.append('nonce',root.dataset.nonce);fd.append('product_id',root.dataset.product);fd.append('field',box.dataset.field);fd.append('file',f);
				busy++;hid.value='';st.className='vst-pz__status';st.textContent='Yükleniyor…';
				var old=box.querySelector('.vst-pz__thumb');if(old)old.remove();
				fetch(root.dataset.ajax,{method:'POST',body:fd,credentials:'same-origin'}).then(function(r){return r.json();}).then(function(j){
					if(!j||!j.success){throw new Error(j&&j.data&&j.data.message?j.data.message:'Yüklenemedi.');}
					hid.value=j.data.token;nm.value=j.data.name;st.className='vst-pz__status is-ok';st.textContent='✓ '+j.data.name;
					if(j.data.image){var im=document.createElement('img');im.className='vst-pz__thumb';im.alt='';im.src=j.data.url;box.insertBefore(im,st);}
				}).catch(function(e){st.className='vst-pz__status is-err';st.textContent=e.message||'Yüklenemedi.';file.value='';}).finally(function(){busy--;});
			});
		});
		if(form){form.addEventListener('submit',function(e){
			if(busy>0){e.preventDefault();e.stopImmediatePropagation();alert('Dosya yükleniyor, lütfen bekleyin.');return;}
			var miss=null;root.querySelectorAll('input[data-required="1"]').forEach(function(h){if(!h.value&&!miss)miss=h;});
			if(miss){e.preventDefault();e.stopImmediatePropagation();var s=miss.parentNode.querySelector('.vst-pz__status');if(s){s.className='vst-pz__status is-err';s.textContent='Lütfen dosya yükleyin.';}miss.parentNode.scrollIntoView({block:'center'});}
		},true);}
	}
	function scan(){document.querySelectorAll('[data-vst-pz]').forEach(init);}
	if(document.readyState!=='loading')scan();else document.addEventListener('DOMContentLoaded',scan);
})();
</script>
		<?php
	}

	/* ───────────────────────── Yükleme ───────────────────────── */

	private static function base_dir() {
		$u = wp_upload_dir( null, false );
		return array( trailingslashit( $u['basedir'] ) . self::DIR, trailingslashit( $u['baseurl'] ) . self::DIR );
	}

	/** Klasörde dizin listeleme ve PHP çalıştırma kapalı (Apache/LiteSpeed). */
	private static function protect( $dir ) {
		if ( ! is_dir( $dir ) ) {
			wp_mkdir_p( $dir );
		}
		if ( ! file_exists( $dir . '/.htaccess' ) ) {
			@file_put_contents( $dir . '/.htaccess', "Options -Indexes\n<FilesMatch \"\\.(php|phtml|phar|php\\d|pht|shtml|cgi|pl|py|sh)$\">\n  Require all denied\n</FilesMatch>\nphp_flag engine off\n" ); // phpcs:ignore
		}
		if ( ! file_exists( $dir . '/index.php' ) ) {
			@file_put_contents( $dir . '/index.php', "<?php\n// Silence is golden.\n" ); // phpcs:ignore
		}
	}

	public static function upload() {
		if ( ! check_ajax_referer( self::NONCE, 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'Sayfa eskimiş; sayfayı yenileyip tekrar deneyin.' ), 403 );
		}
		// Kötüye kullanım sınırı: IP başına saatte 40 yükleme.
		$ip  = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
		$rk  = 'vst_pz_rl_' . md5( $ip );
		$cnt = (int) get_transient( $rk );
		if ( $cnt >= 40 ) {
			wp_send_json_error( array( 'message' => 'Çok fazla yükleme yapıldı; biraz sonra tekrar deneyin.' ), 429 );
		}
		set_transient( $rk, $cnt + 1, HOUR_IN_SECONDS );

		$pid   = isset( $_POST['product_id'] ) ? (int) $_POST['product_id'] : 0;
		$fid   = isset( $_POST['field'] ) ? sanitize_key( wp_unslash( $_POST['field'] ) ) : '';
		$field = null;
		foreach ( self::fields( $pid ) as $f ) {
			if ( $f['id'] === $fid && ( 'image' === $f['type'] || 'file' === $f['type'] ) ) {
				$field = $f;
			}
		}
		if ( ! $field ) {
			wp_send_json_error( array( 'message' => 'Bu ürün için dosya alanı bulunamadı.' ), 400 );
		}
		if ( empty( $_FILES['file'] ) || ! is_array( $_FILES['file'] ) || UPLOAD_ERR_OK !== (int) $_FILES['file']['error'] ) { // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
			wp_send_json_error( array( 'message' => 'Dosya alınamadı (sunucunun yükleme sınırı aşılmış olabilir).' ), 400 );
		}
		$tmp  = (string) $_FILES['file']['tmp_name']; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		$name = sanitize_file_name( wp_unslash( (string) $_FILES['file']['name'] ) ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		$size = (int) $_FILES['file']['size'];
		$ext  = strtolower( pathinfo( $name, PATHINFO_EXTENSION ) );
		if ( ! is_uploaded_file( $tmp ) ) {
			wp_send_json_error( array( 'message' => 'Geçersiz yükleme.' ), 400 );
		}
		if ( ! in_array( $ext, $field['accept'], true ) ) {
			wp_send_json_error( array( 'message' => 'Bu dosya türü kabul edilmiyor. İzinli: ' . strtoupper( implode( ', ', $field['accept'] ) ) ), 415 );
		}
		if ( $size <= 0 || $size > $field['maxMb'] * MB_IN_BYTES ) {
			wp_send_json_error( array( 'message' => 'Dosya en fazla ' . $field['maxMb'] . ' MB olabilir.' ), 413 );
		}
		if ( ! self::content_ok( $tmp, $ext ) ) {
			wp_send_json_error( array( 'message' => 'Dosya içeriği uzantısıyla uyuşmuyor.' ), 415 );
		}
		list( $base, $base_url ) = self::base_dir();
		self::protect( $base );
		$sub = gmdate( 'Y/m' );
		wp_mkdir_p( $base . '/' . $sub );
		$token = $sub . '/' . bin2hex( random_bytes( 16 ) ) . '.' . $ext;
		if ( ! @move_uploaded_file( $tmp, $base . '/' . $token ) ) { // phpcs:ignore WordPress.PHP.NoSilencedErrors
			wp_send_json_error( array( 'message' => 'Dosya kaydedilemedi.' ), 500 );
		}
		@chmod( $base . '/' . $token, 0644 ); // phpcs:ignore
		wp_send_json_success(
			array(
				'token' => $token,
				'name'  => mb_substr( $name, 0, 120 ),
				'url'   => $base_url . '/' . $token,
				'image' => in_array( $ext, array( 'jpg', 'jpeg', 'png', 'webp', 'gif' ), true ),
			)
		);
	}

	/** İçerik denetimi: görsel gerçekten görsel, PDF "%PDF", metin tabanlılarda PHP/HTML betiği yok. */
	private static function content_ok( $path, $ext ) {
		$fh = @fopen( $path, 'rb' ); // phpcs:ignore
		if ( ! $fh ) {
			return false;
		}
		$head = (string) fread( $fh, 4096 ); // phpcs:ignore
		fclose( $fh ); // phpcs:ignore
		if ( preg_match( '/<\?php|<\?=|<script/i', $head ) ) {
			return false;
		}
		if ( in_array( $ext, array( 'jpg', 'jpeg', 'png', 'webp', 'gif' ), true ) ) {
			$info = @getimagesize( $path ); // phpcs:ignore
			return is_array( $info ) && ! empty( $info[0] ) && ! empty( $info[1] );
		}
		if ( 'heic' === $ext ) {
			return false !== strpos( substr( $head, 4, 8 ), 'ftyp' );
		}
		if ( 'pdf' === $ext ) {
			return 0 === strpos( ltrim( $head ), '%PDF' );
		}
		if ( '3mf' === $ext ) {
			return 0 === strpos( $head, 'PK' );
		}
		return true; // stl/obj/dxf/txt: biçim imzası yok; betik denetimi yukarıda.
	}

	private static function token_ok( $token, $field ) {
		if ( ! is_string( $token ) || ! preg_match( '#^\d{4}/\d{2}/[a-f0-9]{32}\.([a-z0-9]{2,4})$#', $token, $m ) || ! in_array( $m[1], $field['accept'], true ) ) {
			return false;
		}
		list( $base ) = self::base_dir();
		return is_file( $base . '/' . $token );
	}

	/* ───────────────────────── Sepet ───────────────────────── */

	/** Gönderilen değerler → [ok, values, error]. */
	private static function collect( $product_id ) {
		$fields = self::fields( $product_id );
		$posted = isset( $_POST['vst_pz'] ) && is_array( $_POST['vst_pz'] ) ? wp_unslash( $_POST['vst_pz'] ) : array(); // phpcs:ignore WordPress.Security.NonceVerification,WordPress.Security.ValidatedSanitizedInput
		$names  = isset( $_POST['vst_pz_name'] ) && is_array( $_POST['vst_pz_name'] ) ? wp_unslash( $_POST['vst_pz_name'] ) : array(); // phpcs:ignore WordPress.Security.NonceVerification,WordPress.Security.ValidatedSanitizedInput
		$values = array();
		foreach ( $fields as $f ) {
			$raw = isset( $posted[ $f['id'] ] ) && is_string( $posted[ $f['id'] ] ) ? $posted[ $f['id'] ] : '';
			$v   = null;
			switch ( $f['type'] ) {
				case 'text':
					$t = trim( sanitize_text_field( $raw ) );
					if ( mb_strlen( $t ) > $f['maxLength'] ) {
						return array( false, array(), sprintf( '"%s" en fazla %d karakter olabilir.', $f['label'], $f['maxLength'] ) );
					}
					$v = '' !== $t ? array( 'value' => $t, 'price' => $f['price'] ) : null;
					break;
				case 'textarea':
					$t = trim( sanitize_textarea_field( $raw ) );
					if ( mb_strlen( $t ) > $f['maxLength'] ) {
						return array( false, array(), sprintf( '"%s" en fazla %d karakter olabilir.', $f['label'], $f['maxLength'] ) );
					}
					$v = '' !== $t ? array( 'value' => $t, 'price' => $f['price'] ) : null;
					break;
				case 'select':
				case 'color':
					if ( '' !== $raw ) {
						foreach ( $f['options'] as $o ) {
							if ( $o['label'] === $raw ) {
								$v = array( 'value' => $o['label'], 'price' => $f['price'] + $o['price'] );
							}
						}
						if ( ! $v ) {
							return array( false, array(), sprintf( '"%s" için geçerli bir seçim yapın.', $f['label'] ) );
						}
					}
					break;
				case 'checkbox':
					$v = '1' === $raw ? array( 'value' => 'Evet', 'price' => $f['price'] ) : null;
					break;
				case 'image':
				case 'file':
					if ( '' !== $raw ) {
						if ( ! self::token_ok( $raw, $f ) ) {
							return array( false, array(), sprintf( '"%s" dosyası bulunamadı; lütfen yeniden yükleyin.', $f['label'] ) );
						}
						$fn = isset( $names[ $f['id'] ] ) && is_string( $names[ $f['id'] ] ) ? mb_substr( sanitize_file_name( $names[ $f['id'] ] ), 0, 120 ) : '';
						$v  = array( 'value' => '' !== $fn ? $fn : basename( $raw ), 'token' => $raw, 'price' => $f['price'] );
					}
					break;
			}
			if ( ! $v && $f['required'] ) {
				return array( false, array(), sprintf( 'Lütfen "%s" alanını doldurun.', $f['label'] ) );
			}
			if ( $v ) {
				$values[] = array_merge( array( 'id' => $f['id'], 'label' => $f['label'], 'type' => $f['type'] ), $v );
			}
		}
		return array( true, $values, '' );
	}

	public static function validate( $passed, $product_id, $qty = 1 ) {
		if ( ! $passed || ! self::fields( $product_id ) ) {
			return $passed;
		}
		list( $ok, , $err ) = self::collect( $product_id );
		if ( ! $ok ) {
			wc_add_notice( $err, 'error' );
			return false;
		}
		return $passed;
	}

	public static function cart_item_data( $data, $product_id ) {
		if ( ! self::fields( $product_id ) ) {
			return $data;
		}
		list( $ok, $values ) = self::collect( $product_id );
		if ( $ok && $values ) {
			$data['vst_pz']       = $values;
			$data['vst_pz_price'] = round( array_sum( wp_list_pluck( $values, 'price' ) ), 2 );
			$data['vst_pz_key']   = md5( wp_json_encode( $values ) ); // farklı kişiselleştirme = ayrı sepet satırı
		}
		return $data;
	}

	/** Ürün nesnesi her istekte veritabanından yeniden kurulur → ek ücret yüklemede BİR kez eklenir (tekrar eklenmez). */
	public static function apply_price( $item ) {
		if ( ! empty( $item['vst_pz_price'] ) && isset( $item['data'] ) && $item['data'] instanceof WC_Product && empty( $item['vst_tier'] ) ) {
			$item['data']->set_price( (float) $item['data']->get_price( 'edit' ) + (float) $item['vst_pz_price'] );
		}
		return $item;
	}

	public static function from_session( $item, $values ) {
		foreach ( array( 'vst_pz', 'vst_pz_price', 'vst_pz_key' ) as $k ) {
			if ( isset( $values[ $k ] ) ) {
				$item[ $k ] = $values[ $k ];
			}
		}
		return self::apply_price( $item );
	}

	public static function after_bundle( $cart ) {
		if ( is_admin() && ! wp_doing_ajax() ) {
			return;
		}
		foreach ( $cart->get_cart() as $item ) {
			if ( ! empty( $item['vst_tier'] ) && ! empty( $item['vst_pz_price'] ) && empty( $item['vst_gift_for'] ) ) {
				$item['data']->set_price( (float) $item['data']->get_price( 'edit' ) + (float) $item['vst_pz_price'] );
			}
		}
	}

	public static function item_data( $data, $item ) {
		if ( empty( $item['vst_pz'] ) || ! is_array( $item['vst_pz'] ) ) {
			return $data;
		}
		list( , $base_url ) = self::base_dir();
		foreach ( $item['vst_pz'] as $v ) {
			$display = esc_html( (string) $v['value'] );
			if ( ! empty( $v['token'] ) ) {
				$url     = $base_url . '/' . $v['token'];
				$display = 'image' === $v['type'] && preg_match( '/\.(jpe?g|png|webp|gif)$/i', $v['token'] )
					? '<a href="' . esc_url( $url ) . '" target="_blank" rel="noopener"><img src="' . esc_url( $url ) . '" alt="" style="width:40px;height:40px;object-fit:cover;border-radius:4px;vertical-align:middle"></a> ' . $display
					: '<a href="' . esc_url( $url ) . '" target="_blank" rel="noopener">' . $display . '</a>';
			}
			$data[] = array( 'key' => esc_html( (string) $v['label'] ), 'value' => wp_strip_all_tags( (string) $v['value'] ), 'display' => $display );
		}
		return $data;
	}

	/* ───────────────────────── Sipariş ───────────────────────── */

	public static function order_item( $line, $cart_item_key, $values, $order ) {
		if ( empty( $values['vst_pz'] ) || ! is_array( $values['vst_pz'] ) ) {
			return;
		}
		list( $base, $base_url ) = self::base_dir();
		$raw = array();
		foreach ( $values['vst_pz'] as $v ) {
			$row = array( 'id' => $v['id'], 'label' => $v['label'], 'type' => $v['type'], 'value' => (string) $v['value'] );
			if ( ! empty( $v['price'] ) ) {
				$row['price'] = (float) $v['price'];
			}
			if ( ! empty( $v['token'] ) && is_file( $base . '/' . $v['token'] ) ) {
				// Siparişe giren dosya temizlik dışı klasöre taşınır (o/). Aynı dosya iki satırda olabilir → kopya.
				self::protect( $base . '/o' );
				$dest = 'o/' . basename( $v['token'] );
				if ( ! is_file( $base . '/' . $dest ) ) {
					@copy( $base . '/' . $v['token'], $base . '/' . $dest ); // phpcs:ignore
				}
				$row['url'] = $base_url . '/' . $dest;
			}
			$raw[] = $row;
			$line->add_meta_data( $v['label'], isset( $row['url'] ) ? $row['url'] : (string) $v['value'], false );
		}
		$line->add_meta_data( '_vst_pz', wp_json_encode( $raw, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ), true );
	}

	/** Sipariş ekranı/e-postada dosya adresi tıklanabilir bağlantı olur. */
	public static function display_meta_value( $display, $meta = null, $item = null ) {
		list( , $base_url ) = self::base_dir();
		$plain = wp_strip_all_tags( (string) $display );
		if ( 0 === strpos( $plain, $base_url . '/o/' ) ) {
			return '<a href="' . esc_url( $plain ) . '" target="_blank" rel="noopener">' . esc_html( basename( $plain ) ) . '</a>';
		}
		return $display;
	}

	/** `_vst_pz` zaten gizli (alt çizgi) — güvence için biçimli listeden de çıkar. */
	public static function hide_raw_meta( $metas ) {
		foreach ( (array) $metas as $k => $m ) {
			if ( isset( $m->key ) && '_vst_pz' === $m->key ) {
				unset( $metas[ $k ] );
			}
		}
		return $metas;
	}

	/* ───────────────────────── Listeler / Store API ───────────────────────── */

	public static function loop_url( $url, $product ) {
		return $product instanceof WC_Product && ! is_product() && self::fields( $product->get_id() ) ? $product->get_permalink() : $url;
	}

	public static function loop_text( $text, $product ) {
		return $product instanceof WC_Product && ! is_product() && self::fields( $product->get_id() ) ? __( 'Kişiselleştir', 'velocity-storefront' ) : $text;
	}

	public static function loop_supports( $supports, $feature, $product ) {
		if ( 'ajax_add_to_cart' === $feature && $product instanceof WC_Product && self::fields( $product->get_id() ) ) {
			return false;
		}
		return $supports;
	}

	/** Blok sepeti / Store API: zorunlu alanlı ürün ürün sayfası dışından eklenemez (alanlar orada doldurulur). */
	public static function store_api_validate( $product, $request ) {
		if ( ! $product instanceof WC_Product ) {
			return;
		}
		foreach ( self::fields( $product->get_id() ) as $f ) {
			if ( $f['required'] && class_exists( '\Automattic\WooCommerce\StoreApi\Exceptions\RouteException' ) ) {
				throw new \Automattic\WooCommerce\StoreApi\Exceptions\RouteException( 'vst_pz_required', 'Bu ürün kişiselleştirme ister; lütfen ürün sayfasından ekleyin.', 400 );
			}
		}
	}

	/* ───────────────────────── Temizlik ───────────────────────── */

	public static function schedule() {
		if ( ! wp_next_scheduled( self::CRON ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', self::CRON );
		}
	}

	/** Siparişe girmeyen (Y/m altındaki) 3 günden eski yüklemeleri siler; o/ (sipariş dosyaları) korunur. */
	public static function cleanup() {
		list( $base ) = self::base_dir();
		if ( ! is_dir( $base ) ) {
			return;
		}
		$limit = time() - 3 * DAY_IN_SECONDS;
		foreach ( (array) glob( $base . '/[0-9][0-9][0-9][0-9]/[0-9][0-9]/*' ) as $file ) {
			if ( is_file( $file ) && preg_match( '#/[a-f0-9]{32}\.[a-z0-9]{2,4}$#', $file ) && filemtime( $file ) < $limit ) {
				@unlink( $file ); // phpcs:ignore
			}
		}
	}
}
