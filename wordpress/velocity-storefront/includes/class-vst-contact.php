<?php
/**
 * İletişim formu — [velocity_contact_form] kısa kodu + POST /velocity/v1/contact.
 *
 * Elementor Pro/ProElements GEREKTİRMEZ; e-posta wp_mail ile gider (Velocity SMTP modülü açıksa SMTP'den).
 * Alıcı: vst_settings.contact_email → WooCommerce "gönderen" adresi → yönetici e-postası. Ziyaretçinin
 * e-postası Reply-To olur. Spam koruması: gizli tuzak alanı + en az 3 sn doldurma süresi + IP başına
 * 10 dakikada 5 gönderim. Sayfa önbelleğe alınsa da çalışsın diye nonce KULLANILMAZ (önbellekte bayatlar).
 *
 * @package VelocityStorefront
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class VST_Contact
 */
class VST_Contact {

	const RATE_MAX    = 8;
	const RATE_WINDOW = 600;

	public function hooks() {
		add_shortcode( 'velocity_contact_form', array( $this, 'shortcode' ) );
		add_action( 'rest_api_init', array( $this, 'routes' ) );
	}

	public function routes() {
		register_rest_route(
			VST_REST_NS,
			'/contact',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => '__return_true', // herkese açık form; korumalar callback'te
				'callback'            => array( $this, 'submit' ),
			)
		);
	}

	/** Formun gideceği adres. */
	public static function recipient() {
		$s  = get_option( 'vst_settings', array() );
		$to = ( is_array( $s ) && ! empty( $s['contact_email'] ) ) ? (string) $s['contact_email'] : '';
		if ( ! is_email( $to ) ) {
			$to = (string) get_option( 'woocommerce_email_from_address', '' );
		}
		return is_email( $to ) ? $to : (string) get_option( 'admin_email' );
	}

	/**
	 * Kısa kod. Etiketler SaaS'tan (mağaza dili) gelir; boşsa sitenin diline göre varsayılan.
	 *
	 * @param array|string $atts Nitelikler.
	 */
	public function shortcode( $atts = array() ) {
		$tr = 0 === strpos( determine_locale(), 'tr' );
		$a  = shortcode_atts(
			array(
				'name'    => $tr ? 'Ad Soyad' : 'Full name',
				'email'   => $tr ? 'E-posta' : 'Email',
				'phone'   => $tr ? 'Telefon' : 'Phone',
				'subject' => $tr ? 'Konu' : 'Subject',
				'message' => $tr ? 'Mesajınız' : 'Your message',
				'consent' => $tr ? 'Kişisel verilerimin iletişim amacıyla işlenmesini kabul ediyorum.' : 'I agree to the processing of my personal data to handle this request.',
				'submit'  => $tr ? 'Gönder' : 'Send',
				'success' => $tr ? 'Mesajınız alındı, en kısa sürede dönüş yapacağız.' : 'Thanks! We received your message and will get back to you soon.',
				'error'   => $tr ? 'Mesaj gönderilemedi. Lütfen tekrar deneyin ya da e-posta ile yazın.' : 'Your message could not be sent. Please try again or email us.',
				'accent'  => '',
			),
			$atts,
			'velocity_contact_form'
		);
		$accent = preg_match( '/^#[0-9a-fA-F]{3,8}$/', (string) $a['accent'] ) ? $a['accent'] : 'var(--vt-accent, var(--vst-accent, #111827))';
		$uid    = 'vcf-' . wp_generate_password( 6, false, false );
		$api    = esc_url( rest_url( VST_REST_NS . '/contact' ) );

		ob_start();
		?>
		<form class="vst-cf" id="<?php echo esc_attr( $uid ); ?>" data-api="<?php echo $api; // phpcs:ignore WordPress.Security.EscapeOutput ?>" data-ts="<?php echo esc_attr( (string) time() ); ?>" novalidate>
			<div class="vst-cf-row">
				<label><?php echo esc_html( $a['name'] ); ?><input type="text" name="name" required maxlength="120" autocomplete="name"></label>
				<label><?php echo esc_html( $a['email'] ); ?><input type="email" name="email" required maxlength="160" autocomplete="email"></label>
			</div>
			<div class="vst-cf-row">
				<label><?php echo esc_html( $a['phone'] ); ?><input type="tel" name="phone" maxlength="40" autocomplete="tel"></label>
				<label><?php echo esc_html( $a['subject'] ); ?><input type="text" name="subject" maxlength="160"></label>
			</div>
			<label><?php echo esc_html( $a['message'] ); ?><textarea name="message" rows="5" required maxlength="5000"></textarea></label>
			<label class="vst-cf-hp" aria-hidden="true">Leave empty<input type="text" name="vst_cf_check" tabindex="-1" autocomplete="off" data-lpignore="true" data-1p-ignore></label>
			<label class="vst-cf-consent"><input type="checkbox" name="consent" value="1" required> <span><?php echo esc_html( $a['consent'] ); ?></span></label>
			<button type="submit"><?php echo esc_html( $a['submit'] ); ?></button>
			<p class="vst-cf-msg" role="status" aria-live="polite" data-ok="<?php echo esc_attr( $a['success'] ); ?>" data-err="<?php echo esc_attr( $a['error'] ); ?>"></p>
		</form>
		<style>
			.vst-cf{display:grid;gap:14px;font-family:inherit}
			.vst-cf-row{display:grid;grid-template-columns:1fr 1fr;gap:14px}
			@media(max-width:600px){.vst-cf-row{grid-template-columns:1fr}}
			.vst-cf label{display:grid;gap:6px;font-size:14px;font-weight:600;color:inherit}
			.vst-cf input,.vst-cf textarea{width:100%;padding:12px 14px;border:1px solid #d1d5db;border-radius:10px;font:inherit;font-weight:400;background:#fff;color:#111827}
			.vst-cf input:focus,.vst-cf textarea:focus{outline:2px solid <?php echo esc_html( $accent ); ?>;outline-offset:1px}
			.vst-cf .vst-cf-consent{grid-template-columns:auto 1fr;align-items:start;gap:10px;font-weight:400;font-size:13px;opacity:.85}
			.vst-cf .vst-cf-consent input{width:auto;margin-top:3px}
			.vst-cf .vst-cf-hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden}
			.vst-cf button{justify-self:start;background:<?php echo esc_html( $accent ); ?>;color:#fff;border:0;padding:13px 32px;border-radius:10px;font:inherit;font-weight:700;cursor:pointer;min-height:44px}
			.vst-cf button[disabled]{opacity:.6;cursor:wait}
			.vst-cf-msg{margin:0;font-size:14px}
			.vst-cf-msg.is-ok{color:#15803d}.vst-cf-msg.is-err{color:#b91c1c}
		</style>
		<script>
		(function(){
			var f=document.getElementById(<?php echo wp_json_encode( $uid ); ?>);if(!f||f.dataset.bound)return;f.dataset.bound="1";
			f.addEventListener("submit",function(e){
				e.preventDefault();var m=f.querySelector(".vst-cf-msg"),b=f.querySelector("button[type=submit]");
				if(!f.checkValidity()){f.reportValidity();return;}
				var d={};Array.prototype.forEach.call(f.elements,function(el){if(el.name)d[el.name]=el.type==="checkbox"?(el.checked?"1":""):el.value;});
				d.ts=f.dataset.ts;b.disabled=true;m.className="vst-cf-msg";m.textContent="";
				fetch(f.dataset.api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(d)})
					.then(function(r){return r.json().catch(function(){return{};}).then(function(j){return{ok:r.ok&&j.ok,j:j};});})
					.then(function(x){m.className="vst-cf-msg "+(x.ok?"is-ok":"is-err");m.textContent=x.ok?m.dataset.ok:((x.j&&x.j.message)||m.dataset.err);if(x.ok)f.reset();})
					.catch(function(){m.className="vst-cf-msg is-err";m.textContent=m.dataset.err;})
					.then(function(){b.disabled=false;});
			});
		})();
		</script>
		<?php
		return (string) ob_get_clean();
	}

	/**
	 * Ziyaretçi IP'si: Cloudflare/ters vekil arkasında REMOTE_ADDR tüm ziyaretçiler için aynı kenar IP'si olur → sınır
	 * herkesi birlikte kilitlerdi. Vekil başlığı varsa ilk IP kullanılır (sahteyse yalnız sınırı aşar; alıcı sabit).
	 */
	private static function client_ip() {
		foreach ( array( 'HTTP_CF_CONNECTING_IP', 'HTTP_X_FORWARDED_FOR', 'HTTP_X_REAL_IP', 'REMOTE_ADDR' ) as $h ) {
			if ( empty( $_SERVER[ $h ] ) ) {
				continue;
			}
			$ip = trim( explode( ',', sanitize_text_field( wp_unslash( $_SERVER[ $h ] ) ) )[0] );
			if ( filter_var( $ip, FILTER_VALIDATE_IP ) ) {
				return $ip;
			}
		}
		return '';
	}

	/** REST: formu doğrula ve e-postayı gönder. */
	public function submit( WP_REST_Request $r ) {
		$tr  = 0 === strpos( determine_locale(), 'tr' );
		$err = static function ( $msg, $code = 400 ) {
			return new WP_REST_Response( array( 'ok' => false, 'message' => $msg ), $code );
		};

		// Form zaman damgası ZORUNLU (formu açmadan doğrudan istek atan bot) → 400.
		$ts = (int) $r->get_param( 'ts' );
		if ( $ts <= 0 ) {
			return $err( $tr ? 'Geçersiz istek. Sayfayı yenileyip tekrar deneyin.' : 'Invalid request. Please reload the page and try again.' );
		}
		// Tuzak alanı dolu ya da form 3 sn'den hızlı gönderildi → bot. Sessizce "başarılı" de (bota ipucu verme).
		if ( '' !== trim( (string) $r->get_param( 'vst_cf_check' ) ) || time() - $ts < 3 ) {
			return rest_ensure_response( array( 'ok' => true ) );
		}

		$key  = 'vst_cf_' . md5( self::client_ip() );
		$hits = (int) get_transient( $key );
		if ( $hits >= self::RATE_MAX ) {
			return $err( $tr ? 'Çok fazla deneme. Lütfen birkaç dakika sonra tekrar deneyin.' : 'Too many attempts. Please try again in a few minutes.', 429 );
		}

		$name    = sanitize_text_field( (string) $r->get_param( 'name' ) );
		$email   = sanitize_email( (string) $r->get_param( 'email' ) );
		$phone   = sanitize_text_field( (string) $r->get_param( 'phone' ) );
		$subject = sanitize_text_field( (string) $r->get_param( 'subject' ) );
		$message = sanitize_textarea_field( (string) $r->get_param( 'message' ) );
		if ( '' === $name || ! is_email( $email ) || '' === trim( $message ) ) {
			return $err( $tr ? 'Lütfen ad, geçerli bir e-posta ve mesaj girin.' : 'Please enter your name, a valid email and a message.' );
		}
		if ( '1' !== (string) $r->get_param( 'consent' ) ) {
			return $err( $tr ? 'Lütfen onay kutusunu işaretleyin.' : 'Please tick the consent box.' );
		}
		set_transient( $key, $hits + 1, self::RATE_WINDOW );

		$site  = wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES );
		$title = sprintf( '[%s] %s%s', $site, $tr ? 'İletişim formu' : 'Contact form', '' !== $subject ? ': ' . mb_substr( $subject, 0, 120 ) : '' );
		$body  = implode(
			"\n",
			array_filter(
				array(
					( $tr ? 'Ad Soyad: ' : 'Name: ' ) . $name,
					( $tr ? 'E-posta: ' : 'Email: ' ) . $email,
					'' !== $phone ? ( $tr ? 'Telefon: ' : 'Phone: ' ) . $phone : false,
					'' !== $subject ? ( $tr ? 'Konu: ' : 'Subject: ' ) . $subject : false,
					'',
					mb_substr( $message, 0, 5000 ),
					'',
					'— ' . home_url( '/' ),
				),
				static function ( $l ) {
					return false !== $l; // boş satırlar (paragraf aralığı) kalır, eksik alanlar düşer
				}
			)
		);
		// Reply-To'ya yalnız doğrulanmış e-posta + başlık enjeksiyonuna karşı satır sonları temizli ad.
		$headers = array( 'Reply-To: ' . str_replace( array( "\r", "\n" ), '', $name ) . ' <' . $email . '>' );
		$sent    = wp_mail( self::recipient(), $title, $body, $headers );
		if ( ! $sent ) {
			return $err( $tr ? 'E-posta gönderilemedi. Sitenin e-posta (SMTP) ayarlarını kontrol edin.' : 'The email could not be sent.', 500 );
		}
		return rest_ensure_response( array( 'ok' => true ) );
	}
}
