<?php
/**
 * Pivomart yönetim paneli: gruplu sol menü (tüm Pivomart ekranlarında), ayar arama, sayfa yenilemeden kayıt (AJAX),
 * yedekle / taşı (dışa ve içe aktarma). Alanlar ve temizleme kuralları settings.php'deki şemadan gelir
 * (pm_admin_schema, pm_admin_clean); kayıtlı ayar biçimi ve yolları değişmez.
 *
 * @package Pivomart
 */

use Pivomart\Icons;
use Pivomart\Registry;
use Pivomart\Schema;
use Pivomart\Settings;
use Pivomart\Slots;

defined( 'ABSPATH' ) || exit;

/** Panel adresi: admin.php?page=pivomart&… */
function pm_panel_url( array $args = array() ): string {
	return add_query_arg( array_merge( array( 'page' => 'pivomart' ), $args ), admin_url( 'admin.php' ) );
}

/**
 * Sol menü grupları. tab: panelde açılan ayar bölümü (sayfa yenilemeden geçilir); k: aramada ek anahtar sözcükler.
 *
 * @return array<int, array{title:string, items:array}>
 */
function pm_panel_nav(): array {
	$schema = pm_admin_schema();
	$tab    = static function ( string $k, string $icon, string $kw = '' ) use ( $schema ): ?array {
		return isset( $schema[ $k ] ) ? array( 'id' => $k, 'label' => $schema[ $k ]['title'], 'icon' => $icon, 'url' => pm_panel_url( array( 'tab' => $k ) ), 'tab' => $k, 'k' => $kw ) : null;
	};
	$page = static fn( string $id, string $label, string $icon, string $url, string $kw = '', string $cap = 'edit_theme_options' ): ?array => current_user_can( $cap ) ? array( 'id' => $id, 'label' => $label, 'icon' => $icon, 'url' => $url, 'tab' => '', 'k' => $kw ) : null;
	$cpt  = static fn( string $type, string $id, string $label, string $icon, string $kw ): ?array => post_type_exists( $type ) && current_user_can( (string) get_post_type_object( $type )->cap->edit_posts ) ? $page( $id, $label, $icon, admin_url( 'edit.php?post_type=' . $type ), $kw, 'read' ) : null;
	$groups = array(
		array(
			'title' => 'Genel',
			'items' => array(
				$tab( 'facts', 'dashicons-store', 'ünvan adres telefon iade kargo mersis vergi whatsapp' ),
				$tab( 'brand', 'dashicons-art', 'logo renk yazı tipi font köşe genişlik' ),
			),
		),
		array(
			'title' => 'Sayfalar',
			'items' => array(
				$page( 'home', 'Anasayfa düzeni', 'dashicons-admin-home', pm_panel_url( array( 'tab' => 'layouts', 'slot' => 'home' ) ), 'banner slider vitrin kategori bölüm' ),
				$page( 'footer-layout', 'Footer düzeni', 'dashicons-table-row-after', pm_panel_url( array( 'tab' => 'layouts', 'slot' => 'footer' ) ), 'alt bilgi bölüm bağlantı' ),
				$tab( 'footer', 'dashicons-admin-appearance', 'sosyal ödeme alt bilgi' ),
				$tab( 'header', 'dashicons-heading', 'üst menü arama duyuru şerit mobil' ),
				$page( 'hb', 'Header oluşturucu', 'dashicons-editor-table', pm_panel_url( array( 'tab' => 'hb' ) ), 'header oluşturucu masaüstü mobil satır logo menü sürükle' ),
				$tab( 'blog', 'dashicons-welcome-write-blog', 'blog yazı arşiv kart içindekiler paylaş' ),
				$page( 'layouts', 'Diğer sayfa düzenleri', 'dashicons-layout', pm_panel_url( array( 'tab' => 'layouts', 'slot' => 'other' ) ), 'sayfa bölüm' ),
			),
		),
		array(
			'title' => 'Mağaza',
			'items' => array(
				$tab( 'catalog', 'dashicons-grid-view', 'kategori filtre sayfalama' ),
				$tab( 'product', 'dashicons-products', 'galeri benzer güven' ),
				$tab( 'cart', 'dashicons-cart', 'kupon havale ödeme sepeti boşalt boş sepet' ),
				$tab( 'price', 'dashicons-tag', 'fiyat gösterimi en az adet paket adet fiyatı toplam sepete eklenir' ),
				$tab( 'shop', 'dashicons-visibility', 'katalog fiyat gizle üye girişi karşılaştır' ),
				$tab( 'account', 'dashicons-admin-users', 'üye kayıt sözleşme kvkk' ),
			),
		),
		array(
			'title' => 'Pazarlama',
			'items' => array(
				$cpt( 'pm_campaign', 'campaigns', 'Kampanyalar', 'dashicons-megaphone', 'indirim kupon fırsat' ),
				$tab( 'camp_page', 'dashicons-flag', 'kampanyalar sayfası seo başlık meta açıklama bülten formu' ),
				$cpt( 'pm_popup', 'popups', "Popup'lar", 'dashicons-format-chat', 'açılır pencere' ),
				function_exists( 'pm_nl_admin_page' ) ? $page( 'subscribers', 'Bülten aboneleri', 'dashicons-email-alt', admin_url( 'admin.php?page=pm-subscribers' ), 'e-posta bülten abone', 'manage_woocommerce' ) : null,
				$tab( 'push', 'dashicons-smartphone', 'pwa uygulama bildirim' ),
				function_exists( 'pm_push_admin_page' ) ? $page( 'push-send', 'Bildirim gönder', 'dashicons-bell', admin_url( 'admin.php?page=pm-push' ), 'push bildirim gönder', 'manage_woocommerce' ) : null,
			),
		),
		array(
			'title' => 'Gelişmiş',
			'items' => array(
				$tab( 'tracking', 'dashicons-chart-area', 'google analytics ga4 ads gtm dönüşüm' ),
				$tab( 'perf', 'dashicons-dashboard', 'hız performans önbellek ön yükleme prefetch prerender lazy pagespeed' ),
				$tab( 'cookie', 'dashicons-shield', 'çerez cookie izin kvkk gdpr consent' ),
				$tab( 'maintenance', 'dashicons-hammer', 'bakım modu yakında geri sayım kapalı' ),
				$tab( 'code', 'dashicons-editor-code', 'özel css javascript js kod' ),
				function_exists( 'pm_texts_page' ) ? $page( 'texts', 'Metinler', 'dashicons-editor-textcolor', admin_url( 'admin.php?page=pm-texts' ), 'yazı çeviri sabit metin' ) : null,
				function_exists( 'pm_demos_page' ) ? $page( 'demos', 'Demo Kurulum', 'dashicons-images-alt2', admin_url( 'admin.php?page=pm-demos' ), 'tema hazır tasarım' ) : null,
				$page( 'backup', 'Yedekle / taşı', 'dashicons-backup', pm_panel_url( array( 'tab' => 'backup' ) ), 'dışa aktar içe aktar yedek indir yükle taşı' ),
				$page( 'cache', 'Önbellek', 'dashicons-performance', pm_panel_url( array( 'tab' => 'cache' ) ), 'temizle cache hız' ),
			),
		),
	);
	foreach ( $groups as $i => $g ) {
		$groups[ $i ]['items'] = array_values( array_filter( $g['items'] ) );
	}
	return array_values( array_filter( $groups, static fn( $g ) => (bool) $g['items'] ) );
}

/** Panel menüsünün göründüğü ekranlar: ekran kimliği → menü öğesi. */
function pm_panel_screens(): array {
	return array(
		'toplevel_page_pivomart'       => '',
		'pivomart_page_pm-texts'       => 'texts',
		'pivomart_page_pm-demos'       => 'demos',
		'pivomart_page_pm-subscribers' => 'subscribers',
		'pivomart_page_pm-push'        => 'push-send',
		'edit-pm_campaign'             => 'campaigns',
		'edit-pm_popup'                => 'popups',
	);
}

/** Bu ekran panel ekranıysa açık menü öğesi; değilse null. */
function pm_panel_current(): ?string {
	$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
	$map    = pm_panel_screens();
	if ( ! $screen || ! array_key_exists( $screen->id, $map ) ) {
		return null;
	}
	if ( '' !== $map[ $screen->id ] ) {
		return $map[ $screen->id ];
	}
	$view = pm_admin_view();
	if ( 'layouts' === $view ) {
		$slot = isset( $_GET['slot'] ) ? sanitize_text_field( wp_unslash( $_GET['slot'] ) ) : 'home'; // phpcs:ignore WordPress.Security.NonceVerification
		return in_array( $slot, array( '', 'home' ), true ) ? 'home' : ( 'footer' === $slot ? 'footer-layout' : 'layouts' );
	}
	return $view;
}

add_filter(
	'admin_body_class',
	static function ( $classes ) {
		return null === pm_panel_current() ? $classes : $classes . ' pm-panel-screen';
	}
);

/* Sol menü: #wpbody-content'in başına (ekran içeriğinin solunda durur; CSS ile yer açılır). */
add_action(
	'admin_notices',
	static function () {
		$cur = pm_panel_current();
		if ( null === $cur ) {
			return;
		}
		$label = 'Menü';
		foreach ( pm_panel_nav() as $g ) {
			foreach ( $g['items'] as $it ) {
				if ( $it['id'] === $cur ) {
					$label = $it['label'];
				}
			}
		}
		?>
		<nav class="pm-p-nav" id="pm-p-nav" aria-label="Pivomart ayarları">
			<div class="pm-p-nav__in">
				<a class="pm-p-nav__brand" href="<?php echo esc_url( pm_panel_url() ); ?>"><span class="dashicons dashicons-store" aria-hidden="true"></span> Pivomart</a>
				<div class="pm-p-search" role="search">
					<span class="dashicons dashicons-search" aria-hidden="true"></span>
					<input type="search" id="pm-p-q" placeholder="Ayar ara… (ör. logo, kargo, renk)" autocomplete="off" aria-label="Ayarlarda ara" aria-controls="pm-p-res" aria-expanded="false" role="combobox" aria-autocomplete="list">
					<div class="pm-p-res" id="pm-p-res" role="listbox" hidden></div>
				</div>
				<button type="button" class="pm-p-nav__toggle" id="pm-p-nav-toggle" aria-expanded="false" aria-controls="pm-p-nav-list">
					<span class="dashicons dashicons-menu-alt" aria-hidden="true"></span> <span id="pm-p-nav-cur"><?php echo esc_html( $label ); ?></span> <span class="dashicons dashicons-arrow-down-alt2" aria-hidden="true"></span>
				</button>
				<div class="pm-p-nav__list" id="pm-p-nav-list">
					<?php foreach ( pm_panel_nav() as $g ) : ?>
						<div class="pm-p-nav__g">
							<h2 class="pm-p-nav__gt"><?php echo esc_html( $g['title'] ); ?></h2>
							<ul>
								<?php foreach ( $g['items'] as $it ) : ?>
									<li><a class="pm-p-nav__a<?php echo $it['id'] === $cur ? ' is-active' : ''; ?>" href="<?php echo esc_url( $it['url'] ); ?>" data-pm-id="<?php echo esc_attr( $it['id'] ); ?>"<?php echo $it['tab'] ? ' data-pm-tab="' . esc_attr( $it['tab'] ) . '"' : ''; ?><?php echo $it['id'] === $cur ? ' aria-current="page"' : ''; ?>>
										<span class="dashicons <?php echo esc_attr( $it['icon'] ); ?>" aria-hidden="true"></span>
										<span class="pm-p-nav__l"><?php echo esc_html( $it['label'] ); ?></span>
										<span class="pm-p-nav__dot" title="Kaydedilmemiş değişiklik var" hidden></span>
									</a></li>
								<?php endforeach; ?>
							</ul>
						</div>
					<?php endforeach; ?>
				</div>
			</div>
		</nav>
		<?php
	},
	1
);

/** Görsel alanlarının önizleme adresleri: kimlik → küçük görsel. */
function pm_panel_imgs( array $values, array $fields ): array {
	$out = array();
	foreach ( $fields as $path => $x ) {
		$id = 'image' === $x['fd']['type'] ? (int) ( $values[ $path ] ?? 0 ) : 0;
		if ( $id > 0 ) {
			$u = wp_get_attachment_image_url( $id, 'medium' );
			if ( $u ) {
				$out[ $id ] = $u;
			}
		}
	}
	return $out;
}

add_action(
	'admin_enqueue_scripts',
	static function () {
		$cur = pm_panel_current();
		if ( null === $cur ) {
			return;
		}
		$schema = pm_admin_schema();
		$is_set = 'toplevel_page_pivomart' === get_current_screen()->id && isset( $schema[ pm_admin_view() ] );
		$ver    = PM_VERSION . '.' . (int) @filemtime( PM_DIR . '/assets/admin/panel.js' ) . '.' . (int) @filemtime( PM_DIR . '/assets/admin/panel.css' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		$deps   = array();
		if ( $is_set ) {
			wp_enqueue_media();
			wp_enqueue_editor(); // Biçimli metin alanları (ör. "Teslimat ve iade" sekmesi) WordPress editörüyle.
			wp_enqueue_style( 'wp-color-picker' );
			$deps = array( 'jquery', 'wp-color-picker' );
		}
		wp_enqueue_style( 'pm-panel', PM_URI . '/assets/admin/panel.css', $is_set ? array( 'wp-color-picker' ) : array(), $ver );
		wp_enqueue_script( 'pm-panel', PM_URI . '/assets/admin/panel.js', $deps, $ver, true );
		$nav = array();
		foreach ( pm_panel_nav() as $g ) {
			foreach ( $g['items'] as $it ) {
				$nav[] = array( 'id' => $it['id'], 'l' => $it['label'], 'g' => $g['title'], 'u' => $it['url'], 't' => $it['tab'], 'k' => $it['k'] );
			}
		}
		$tabs = array();
		foreach ( $schema as $k => $t ) {
			$tabs[ $k ] = array( 'title' => $t['title'], 'intro' => $t['intro'] ?? '', 'fields' => $t['fields'] );
		}
		$data = array(
			'view'   => $is_set ? pm_admin_view() : '',
			'cur'    => $cur,
			'base'   => pm_panel_url(),
			'nav'    => $nav,
			'tabs'   => $tabs,
		);
		if ( $is_set ) {
			$fields           = pm_admin_fields( $schema );
			$values           = pm_admin_values( $fields );
			$data['values']   = $values;
			$data['defaults'] = array_map( static fn( $x ) => pm_admin_default( $x['fd'] ), $fields );
			$data['imgs']     = (object) pm_panel_imgs( $values, $fields );
			$data['icons']    = Icons::names();
			$data['sprite']   = Icons::url();
			$data['ajax']     = admin_url( 'admin-ajax.php' );
			$data['nonce']    = wp_create_nonce( 'pm_panel_save' );
			$data['site']     = home_url( '/' );
		}
		wp_add_inline_script( 'pm-panel', 'window.PMP=' . wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP ) . ';', 'before' );
	}
);

/* Panelden kayıt (sayfa yenilemeden): yalnız değişen yollar gelir; her biri şemadaki türüne göre temizlenir. */
add_action(
	'wp_ajax_pm_panel_save',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_send_json_error( array( 'message' => 'Bu işlem için yetkiniz yok.' ), 403 );
		}
		if ( ! check_ajax_referer( 'pm_panel_save', 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'Oturumun süresi dolmuş. Sayfayı yenileyip tekrar deneyin.' ), 403 );
		}
		$in = json_decode( isset( $_POST['values'] ) ? (string) wp_unslash( $_POST['values'] ) : '', true ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- pm_admin_clean ile alan alan temizlenir.
		if ( ! is_array( $in ) ) {
			wp_send_json_error( array( 'message' => 'Gönderilen veri okunamadı.' ), 400 );
		}
		$fields = pm_admin_fields();
		$saved  = pm_admin_saved();
		$done   = pm_admin_apply( $saved, $in, $fields );
		if ( $done ) {
			pm_admin_commit( $saved );
		}
		$values = pm_admin_values( $fields );
		wp_send_json_success(
			array(
				'saved'    => count( $done ),
				'values'   => $values,
				'imgs'     => (object) pm_panel_imgs( $values, $fields ),
				'merchant' => pm_admin_merchant_ok(),
			)
		);
	}
);

/* ───────────── Yedekle / taşı ───────────── */

/** Arayüzde olmayan ama demoların yazdığı tasarım ayarları: içe aktarmada bunlar da tanınır (aynı temizlikle). */
function pm_panel_extra_schema(): array {
	$f      = static fn( string $path, string $type, string $label, array $extra = array() ) => array_merge( array( 'path' => $path, 'key' => 'v', 'type' => $type, 'label' => $label ), $extra );
	$fields = array();
	foreach ( array( 'muted' => 'Soluk metin rengi', 'surface' => 'Zemin rengi', 'surface2' => 'İkinci zemin rengi', 'border' => 'Çizgi rengi', 'success' => 'Başarı rengi', 'danger' => 'Hata rengi', 'warning' => 'Uyarı rengi' ) as $k => $l ) {
		$fields[] = $f( 'tokens.' . $k, 'color', $l );
	}
	$fields[] = $f( 'tokens.radius_lg', 'number', 'Büyük köşe yuvarlaklığı (px)', array( 'min' => 0, 'max' => 48 ) );
	$ann      = Registry::get( 'announcement-bar' );
	if ( $ann ) {
		$fields[] = $f( 'announcement.variant', 'select', 'Duyuru şeridi stili', array( 'options' => array_map( static fn( $v ) => $v['id'], $ann['variants'] ) ) );
	}
	return array( 'design' => array( 'title' => 'Tasarım', 'fields' => $fields ) );
}

/** Etiketin kısa hali (parantez/açıklama olmadan) — rapor ve arama başlığı için. */
function pm_panel_short_label( string $l ): string {
	$s     = (string) preg_split( '/\s+\(|\.\s/u', $l, 2 )[0];
	$parts = preg_split( '/\s+—\s+/u', $s, 2 );
	if ( 2 === count( $parts ) && mb_strlen( $parts[1] ) > 20 ) {
		$s = $parts[0]; // Uzun açıklama atılır; "— tablet" gibi kısa ek kalır.
	}
	return '' === trim( $s ) ? $l : trim( $s );
}

/** Kayıtlı düzen yuvaları: slot → düzen. */
function pm_panel_layouts(): array {
	$out = array();
	foreach ( get_posts( array( 'post_type' => Slots::TYPE, 'post_status' => 'publish', 'posts_per_page' => 200, 'fields' => 'ids' ) ) as $id ) {
		$s = (string) get_post_meta( $id, '_pm_slot', true );
		if ( Slots::valid_slot( $s ) && ! isset( $out[ $s ] ) ) {
			$l = Slots::get( $s );
			if ( $l ) {
				$out[ $s ] = $l;
			}
		}
	}
	return $out;
}

/**
 * Düzenlerdeki site kimliklerini (kategori/marka/etiket, görsel, menü, elle seçilen ürünler) bileşen şemasına göre gezer:
 * $fn( tür, taksonomi, &değer ) — tür: term | image | menu | products (tek ürün alanı da tek öğeli liste olarak gelir).
 */
function pm_panel_walk_ids( array &$layouts, callable $fn ): void {
	$taxes  = array( 'category' => 'product_cat', 'brand' => 'product_brand', 'tag' => 'product_tag' );
	$fields = static function ( array $defs, array &$p ) use ( &$fields, $fn, $taxes ) {
		foreach ( $defs as $f ) {
			$k = (string) ( $f['key'] ?? '' );
			if ( '' === $k || ! array_key_exists( $k, $p ) ) {
				continue;
			}
			switch ( $f['type'] ?? '' ) {
				case 'term':
					$fn( 'term', (string) ( $f['taxonomy'] ?? 'product_cat' ), $p[ $k ] );
					break;
				case 'image':
				case 'menu':
					$fn( $f['type'], '', $p[ $k ] );
					break;
				case 'product':
					// Tek ürün: ürün listesi gibi eşlenir (SKU), sonra tek kimliğe döner (bulunamazsa 0).
					$one = (int) ( is_numeric( $p[ $k ] ) ? $p[ $k ] : 0 );
					if ( $one > 0 ) {
						$ids = array( $one );
						$fn( 'products', '', $ids );
						$p[ $k ] = (int) ( array_values( (array) $ids )[0] ?? 0 );
					}
					break;
				case 'product_source':
					if ( is_array( $p[ $k ] ) ) {
						$tax = $taxes[ $p[ $k ]['type'] ?? '' ] ?? '';
						if ( $tax && isset( $p[ $k ]['term'] ) ) {
							$fn( 'term', $tax, $p[ $k ]['term'] );
						} elseif ( 'ids' === ( $p[ $k ]['type'] ?? '' ) && isset( $p[ $k ]['ids'] ) ) {
							$fn( 'products', '', $p[ $k ]['ids'] );
						}
					}
					break;
				case 'repeater':
					if ( is_array( $p[ $k ] ) ) {
						foreach ( $p[ $k ] as &$row ) {
							if ( is_array( $row ) ) {
								$fields( (array) ( $f['fields'] ?? array() ), $row );
							}
						}
						unset( $row );
					}
					break;
			}
		}
	};
	foreach ( $layouts as &$l ) {
		if ( ! is_array( $l ) || ! isset( $l['sections'] ) || ! is_array( $l['sections'] ) ) {
			continue;
		}
		foreach ( $l['sections'] as &$sec ) {
			if ( ! is_array( $sec ) || ! isset( $sec['items'] ) || ! is_array( $sec['items'] ) ) {
				continue;
			}
			foreach ( $sec['items'] as &$it ) {
				$c = is_array( $it ) ? Registry::get( (string) ( $it['c'] ?? '' ) ) : null;
				if ( $c && isset( $it['p'] ) && is_array( $it['p'] ) ) {
					$fields( (array) $c['fields'], $it['p'] );
				}
			}
			unset( $it );
		}
		unset( $sec );
	}
	unset( $l );
}

/** Başka siteye taşınabilmesi için kimlik → adres haritası: kategori/marka slug'ı, sayfa yolu, ürün SKU'su. */
function pm_panel_refs( array $settings, array $layouts ): array {
	$refs = array( 'term' => array(), 'page' => array(), 'product' => array() );
	pm_panel_walk_ids(
		$layouts,
		static function ( string $kind, string $tax, &$v ) use ( &$refs ) {
			if ( 'term' === $kind && (int) $v > 0 ) {
				$t = get_term( (int) $v, $tax );
				if ( $t instanceof WP_Term ) {
					$refs['term'][ $tax . ':' . (int) $v ] = $t->slug;
				}
			} elseif ( 'products' === $kind ) {
				foreach ( (array) $v as $id ) {
					$sku = (string) get_post_meta( (int) $id, '_sku', true );
					if ( '' !== $sku ) {
						$refs['product'][ (int) $id ] = $sku;
					}
				}
			}
		}
	);
	$pages = array_map( 'intval', array( $settings['account']['terms_page'] ?? 0, $settings['account']['kvkk_page'] ?? 0 ) );
	foreach ( array_keys( $layouts ) as $slot ) {
		if ( preg_match( '/^page:(\d+)$/', (string) $slot, $m ) ) {
			$pages[] = (int) $m[1];
		}
	}
	foreach ( array_filter( array_unique( $pages ) ) as $id ) {
		$path = get_page_uri( $id );
		if ( $path ) {
			$refs['page'][ $id ] = $path;
		}
	}
	return $refs;
}

/**
 * Başka siteden gelen yedek: kimlikler o sitenin kimlikleri, burada başka şeylere denk gelir. Kategori/marka slug'la,
 * sayfa yoluyla, ürün SKU'yla eşlenir; görseller ve menüler boşaltılır (siteye özgü). Bulunamayanlar rapora yazılır.
 *
 * @return array{0:array,1:array,2:array} [ayarlar, düzenler, rapor: missing[], images, pages_skipped[]]
 */
function pm_panel_localize( array $set, array $layouts, array $refs ): array {
	$rep  = array( 'missing' => array(), 'images' => 0, 'pages_skipped' => array() );
	$page = static function ( $id ) use ( $refs ) {
		$path = $refs['page'][ (int) $id ] ?? ( $refs['page'][ (string) (int) $id ] ?? '' );
		$p    = '' !== $path ? get_page_by_path( (string) $path ) : null;
		return $p instanceof WP_Post ? (int) $p->ID : 0;
	};
	pm_panel_walk_ids(
		$layouts,
		static function ( string $kind, string $tax, &$v ) use ( $refs, &$rep ) {
			if ( 'term' === $kind ) {
				if ( (int) $v <= 0 ) {
					return;
				}
				$slug = (string) ( $refs['term'][ $tax . ':' . (int) $v ] ?? '' );
				$t    = '' !== $slug && taxonomy_exists( $tax ) ? get_term_by( 'slug', $slug, $tax ) : false;
				if ( ! $t ) {
					$rep['missing'][] = ( '' !== $slug ? $slug : '#' . (int) $v ) . ' (' . $tax . ')';
				}
				$v = $t ? (int) $t->term_id : 0;
			} elseif ( 'image' === $kind || 'menu' === $kind ) {
				if ( (int) $v > 0 && 'image' === $kind ) {
					++$rep['images'];
				}
				$v = 0;
			} elseif ( 'products' === $kind ) {
				$out = array();
				foreach ( (array) $v as $id ) {
					$sku = (string) ( $refs['product'][ (int) $id ] ?? ( $refs['product'][ (string) (int) $id ] ?? '' ) );
					$new = '' !== $sku && function_exists( 'wc_get_product_id_by_sku' ) ? (int) wc_get_product_id_by_sku( $sku ) : 0;
					if ( $new ) {
						$out[] = $new;
					} else {
						$rep['missing'][] = ( '' !== $sku ? 'SKU ' . $sku : '#' . (int) $id ) . ' (ürün)';
					}
				}
				$v = $out;
			}
		}
	);
	$out = array();
	foreach ( $layouts as $slot => $l ) {
		if ( preg_match( '/^page:(\d+)$/', (string) $slot, $m ) ) {
			$id = $page( $m[1] );
			if ( ! $id ) {
				$rep['pages_skipped'][] = (string) ( $refs['page'][ (int) $m[1] ] ?? $slot );
				continue;
			}
			$slot = 'page:' . $id;
		}
		$out[ $slot ] = $l;
	}
	foreach ( array( 'terms_page', 'kvkk_page' ) as $k ) {
		if ( ! empty( $set['account'][ $k ] ) ) {
			$set['account'][ $k ] = (string) $page( $set['account'][ $k ] );
		}
	}
	if ( isset( $set['cart']['featured'] ) ) { // Ürün kimlikleri siteye özgü: başka sitede başka ürünlere denk gelir.
		unset( $set['cart']['featured'] );
	}
	foreach ( array( 'brand.logo', 'push.icon' ) as $path ) { // Görsel kimlikleri bu sitede başka dosyalar.
		list( $a, $b ) = explode( '.', $path );
		if ( isset( $set[ $a ][ $b ] ) ) {
			unset( $set[ $a ][ $b ] );
		}
	}
	$rep['missing'] = array_values( array_unique( $rep['missing'] ) );
	return array( $set, $out, $rep );
}

/** Dışa aktarılan ayarlardan gizli alanları (ör. Google gizli anahtarı) çıkarır. */
function pm_panel_strip_secrets( array $saved ): array {
	foreach ( pm_admin_schema() as $tab ) {
		foreach ( $tab['fields'] as $fd ) {
			if ( empty( $fd['secret'] ) ) {
				continue;
			}
			$keys = explode( '.', $fd['path'] );
			$last = array_pop( $keys );
			$ref  = &$saved;
			foreach ( $keys as $k ) {
				if ( ! isset( $ref[ $k ] ) || ! is_array( $ref[ $k ] ) ) {
					continue 2;
				}
				$ref = &$ref[ $k ];
			}
			unset( $ref[ $last ], $ref );
		}
	}
	return $saved;
}

add_action(
	'admin_post_pm_export',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_export' );
		$data = array(
			'pivomart' => 'ayarlar',
			'version'  => PM_VERSION,
			'site'     => home_url( '/' ),
			'date'     => gmdate( 'c' ),
			'settings' => (object) pm_panel_strip_secrets( pm_admin_saved() ),
		);
		$layouts = ! empty( $_POST['layouts'] ) ? pm_panel_layouts() : array();
		if ( $layouts ) {
			$data['layouts'] = (object) $layouts;
		}
		$data['refs'] = pm_panel_refs( pm_admin_saved(), $layouts ); // Başka siteye içe aktarırken kimlik eşleme.
		$host = sanitize_title( (string) wp_parse_url( home_url(), PHP_URL_HOST ) );
		nocache_headers();
		header( 'Content-Type: application/json; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="pivomart-yedek-' . $host . '-' . gmdate( 'Y-m-d' ) . '.json"' );
		header( 'X-Content-Type-Options: nosniff' );
		echo wp_json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ); // phpcs:ignore WordPress.Security.EscapeOutput -- indirilen JSON dosyası.
		exit;
	}
);

/**
 * İçe aktarma: yalnız bilinen yollar (şema + ek tasarım ayarları + Metinler) alınır, her biri aynı kuralla temizlenir.
 *
 * @return array{changed:string[], same:int, skipped:int, invalid:int, texts:int, known:int, layouts:string[]}
 */
function pm_panel_import( array $set, ?array $layouts ): array {
	$schema = pm_admin_schema() + pm_panel_extra_schema();
	$fields = pm_admin_fields( $schema );
	$saved  = pm_admin_saved();
	$cur    = Settings::all();
	$rep    = array( 'changed' => array(), 'same' => 0, 'skipped' => 0, 'invalid' => 0, 'texts' => 0, 'known' => 0, 'layouts' => array() );
	$input  = array();
	// Dosyadaki değerleri yollara aç: bilinen yolda dur, bilinmeyen yaprakları say.
	$walk = static function ( array $a, string $pre ) use ( &$walk, &$input, &$rep, $fields ) {
		foreach ( $a as $k => $v ) {
			$p = '' === $pre ? (string) $k : $pre . '.' . $k;
			if ( isset( $fields[ $p ] ) ) {
				$input[ $p ] = $v;
			} elseif ( 'texts' === $p ) {
				continue;
			} elseif ( is_array( $v ) && $v && array_values( $v ) !== $v ) {
				$walk( $v, $p );
			} else {
				++$rep['skipped'];
			}
		}
	};
	$walk( $set, '' );
	$write = 0;
	foreach ( $input as $path => $v ) {
		$fd = $fields[ $path ]['fd'];
		if ( ! empty( $fd['secret'] ) ) { // Gizli anahtarlar dosyayla taşınmaz.
			++$rep['skipped'];
			continue;
		}
		// Geçersiz seçim/renk mevcut değeri boşaltmasın: atlanır.
		$opts = 'select' === $fd['type'] ? array_map( static fn( $o ) => (string) ( is_array( $o ) ? $o['value'] : $o ), (array) $fd['options'] ) : array();
		if ( ( 'select' === $fd['type'] && ( ! is_scalar( $v ) || ! in_array( (string) $v, $opts, true ) ) ) || ( 'color' === $fd['type'] && '' !== $v && null === Schema::color( $v ) ) ) {
			++$rep['invalid'];
			continue;
		}
		$clean = pm_admin_clean( $fd, $v );
		// Aynı değer yazılmaz (kayıtlı biçim ve varsayılanı izleyen ayarlar olduğu gibi kalır); karşılaştırma iki taraf da temizlenerek.
		$now = pm_get_path( $cur, $path );
		if ( null !== $now && wp_json_encode( $clean ) === wp_json_encode( pm_admin_clean( $fd, $now ) ) ) {
			++$rep['same'];
			continue;
		}
		$rep['changed'][] = $schema[ $fields[ $path ]['tab'] ]['title'] . ' › ' . pm_panel_short_label( (string) $fd['label'] );
		pm_set_path( $saved, $path, $clean );
		++$write;
	}
	// Header oluşturucu: şemadaki alan değil; kendi doğrulamasıyla alınır.
	if ( isset( $set['hb'] ) && is_array( $set['hb'] ) ) {
		$saved['hb'] = \Pivomart\HeaderBuilder::validate( $set['hb'] );
		++$write;
	}
	// Metinler: dosyadaki anahtarlar (texts.php ile aynı temizlik); varsayılana eşitse kayıttan silinir.
	if ( isset( $set['texts'] ) && is_array( $set['texts'] ) && function_exists( 'pm_texts' ) ) {
		$own = isset( $saved['texts'] ) && is_array( $saved['texts'] ) ? $saved['texts'] : array();
		foreach ( pm_texts() as $k => $d ) {
			if ( ! array_key_exists( $k, $set['texts'] ) || ! is_scalar( $set['texts'][ $k ] ) ) {
				continue;
			}
			$v = ! empty( $d['area'] ) ? sanitize_textarea_field( str_replace( "\r\n", "\n", (string) $set['texts'][ $k ] ) ) : sanitize_text_field( (string) $set['texts'][ $k ] );
			++$rep['known'];
			$was = array_key_exists( $k, $own ) ? $own[ $k ] : null;
			if ( $v === $d['d'] ) {
				unset( $own[ $k ] );
			} else {
				$own[ $k ] = $v;
			}
			if ( ( $own[ $k ] ?? null ) !== $was ) {
				++$rep['texts'];
			}
		}
		$saved['texts'] = $own;
	}
	if ( $write || $rep['texts'] ) {
		pm_admin_commit( $saved );
	}
	foreach ( (array) $layouts as $slot => $layout ) {
		$slot = (string) $slot;
		if ( ! is_array( $layout ) || ! Slots::valid_slot( $slot ) ) {
			continue;
		}
		if ( preg_match( '/^page:(\d+)$/', $slot, $m ) && 'page' !== get_post_type( (int) $m[1] ) ) {
			continue; // Bu sitede olmayan sayfanın düzeni alınmaz.
		}
		$post = Slots::post( $slot ); // Var olan düzenin adı korunur.
		if ( Slots::save( $slot, $layout, $post ? $post->post_title : 'İçe aktarıldı — ' . $slot ) ) {
			$rep['layouts'][] = $slot;
		}
	}
	return $rep;
}

add_action(
	'admin_post_pm_import',
	static function () {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			wp_die( 'Yetkiniz yok.' );
		}
		check_admin_referer( 'pm_import' );
		$back = static function ( string $msg, string $err = '' ) {
			wp_safe_redirect( pm_panel_url( array_filter( array( 'tab' => 'backup', 'pm_msg' => $msg, 'pm_err' => $err ) ) ) );
			exit;
		};
		$file = $_FILES['pm_file'] ?? null; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- yalnız geçici dosya okunur, içerik aşağıda temizlenir.
		if ( ! is_array( $file ) || UPLOAD_ERR_OK !== (int) ( $file['error'] ?? -1 ) || ! is_uploaded_file( (string) $file['tmp_name'] ) ) {
			$back( 'imperr', 'file' );
		}
		if ( (int) $file['size'] > 2 * MB_IN_BYTES ) {
			$back( 'imperr', 'size' );
		}
		$data = json_decode( (string) file_get_contents( (string) $file['tmp_name'] ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		if ( ! is_array( $data ) ) {
			$back( 'imperr', 'json' );
		}
		// Panelin yedek dosyası ya da doğrudan pm_settings içeriği.
		$set     = isset( $data['pivomart'] ) ? ( isset( $data['settings'] ) && is_array( $data['settings'] ) ? $data['settings'] : array() ) : $data;
		$layouts = ! empty( $_POST['layouts'] ) && isset( $data['layouts'] ) && is_array( $data['layouts'] ) ? $data['layouts'] : null;
		$local   = null;
		if ( isset( $data['site'], $data['refs'] ) && is_array( $data['refs'] ) && untrailingslashit( (string) $data['site'] ) !== untrailingslashit( home_url( '/' ) ) ) {
			list( $set, $layouts, $local ) = pm_panel_localize( $set, (array) $layouts, $data['refs'] + array( 'term' => array(), 'page' => array(), 'product' => array() ) );
			$layouts                       = ! empty( $_POST['layouts'] ) ? $layouts : null;
		}
		$rep          = pm_panel_import( $set, $layouts );
		$rep['local'] = $local;
		if ( ! $rep['changed'] && ! $rep['same'] && ! $rep['invalid'] && ! $rep['known'] && ! $rep['layouts'] ) {
			$back( 'imperr', 'empty' );
		}
		set_transient( 'pm_import_' . get_current_user_id(), $rep, 10 * MINUTE_IN_SECONDS );
		$back( 'imported' );
	}
);

/** Yedekle / taşı ekranı (panel içinde). */
function pm_panel_backup_view(): void {
	$msg  = isset( $_GET['pm_msg'] ) ? sanitize_key( wp_unslash( $_GET['pm_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$err  = isset( $_GET['pm_err'] ) ? sanitize_key( wp_unslash( $_GET['pm_err'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$errs = array(
		'file'  => 'Dosya yüklenemedi. Lütfen bir yedek dosyası (.json) seçin.',
		'size'  => 'Dosya çok büyük (en fazla 2 MB).',
		'json'  => 'Dosya okunamadı: geçerli bir Pivomart yedek dosyası değil.',
		'empty' => 'Dosyada tanınan bir ayar bulunamadı. Hiçbir şey değiştirilmedi.',
	);
	$rep  = 'imported' === $msg ? get_transient( 'pm_import_' . get_current_user_id() ) : false;
	if ( is_array( $rep ) ) {
		delete_transient( 'pm_import_' . get_current_user_id() );
	}
	?>
	<?php if ( 'imperr' === $msg ) : ?>
		<div class="notice notice-error"><p><?php echo esc_html( $errs[ $err ] ?? 'İçe aktarılamadı.' ); ?></p></div>
	<?php endif; ?>
	<?php if ( is_array( $rep ) ) : ?>
		<div class="pm-p-card pm-p-report">
			<h2><span class="dashicons dashicons-yes-alt" aria-hidden="true"></span> İçe aktarıldı</h2>
			<p>
				<?php
				$parts = array( count( $rep['changed'] ) . ' ayar değişti', (int) $rep['same'] . ' ayar zaten aynıydı' );
				if ( $rep['texts'] ) {
					$parts[] = (int) $rep['texts'] . ' metin değişti';
				}
				if ( $rep['layouts'] ) {
					$parts[] = count( $rep['layouts'] ) . ' sayfa düzeni alındı';
				}
				if ( ! empty( $rep['invalid'] ) ) {
					$parts[] = (int) $rep['invalid'] . ' geçersiz değer atlandı';
				}
				if ( $rep['skipped'] ) {
					$parts[] = (int) $rep['skipped'] . ' tanınmayan değer atlandı';
				}
				echo esc_html( implode( ' · ', $parts ) . '.' );
				?>
			</p>
			<?php if ( $rep['changed'] ) : ?>
				<details open><summary>Değişen ayarlar</summary><ul class="pm-p-report__list">
					<?php foreach ( $rep['changed'] as $l ) : ?>
						<li><?php echo esc_html( $l ); ?></li>
					<?php endforeach; ?>
				</ul></details>
			<?php endif; ?>
			<?php if ( $rep['layouts'] ) : ?>
				<details><summary>Alınan sayfa düzenleri</summary><ul class="pm-p-report__list">
					<?php foreach ( $rep['layouts'] as $l ) : ?>
						<li><?php echo esc_html( $l ); ?></li>
					<?php endforeach; ?>
				</ul></details>
			<?php endif; ?>
			<?php $pm_loc = $rep['local'] ?? null; ?>
			<?php if ( is_array( $pm_loc ) ) : ?>
				<p><strong>Başka siteden alındı:</strong> kategori, marka ve sayfalar bu sitede aynı adresle eşlendi.
					<?php if ( $pm_loc['images'] ) : ?><?php echo esc_html( (int) $pm_loc['images'] . ' görsel (banner, logo) boş bırakıldı — Anasayfa düzeni ve Marka ayarlarından bu sitenin görsellerini seçin.' ); ?><?php endif; ?></p>
				<?php if ( $pm_loc['missing'] ) : ?>
					<details open><summary>Bu sitede bulunamayanlar (o alanlar boş kaldı; düzende yeniden seçin)</summary><ul class="pm-p-report__list">
						<?php foreach ( $pm_loc['missing'] as $l ) : ?>
							<li><?php echo esc_html( $l ); ?></li>
						<?php endforeach; ?>
					</ul></details>
				<?php endif; ?>
				<?php if ( $pm_loc['pages_skipped'] ) : ?>
					<details open><summary>Bu sitede olmayan sayfaların düzeni alınmadı</summary><ul class="pm-p-report__list">
						<?php foreach ( $pm_loc['pages_skipped'] as $l ) : ?>
							<li><?php echo esc_html( '/' . $l . '/' ); ?></li>
						<?php endforeach; ?>
					</ul></details>
				<?php endif; ?>
			<?php endif; ?>
		</div>
	<?php endif; ?>
	<div class="pm-p-grid2">
		<div class="pm-p-card">
			<h2><span class="dashicons dashicons-download" aria-hidden="true"></span> Yedeği indir</h2>
			<p>Tüm Pivomart ayarlarını (mağaza bilgileri, renkler, header, ürün kartı, metinler…) tek bir dosyaya kaydeder. Bu dosyayla ayarları başka bir siteye taşıyabilir ya da sonradan geri yükleyebilirsiniz.</p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="pm_export">
				<?php wp_nonce_field( 'pm_export' ); ?>
				<p><label><input type="checkbox" name="layouts" value="1" checked> Sayfa düzenlerini de ekle (anasayfa, footer ve diğer sayfalar)</label></p>
				<button class="button button-primary" id="pm-p-export">Yedeği indir</button>
			</form>
		</div>
		<div class="pm-p-card">
			<h2><span class="dashicons dashicons-upload" aria-hidden="true"></span> Yedekten geri yükle</h2>
			<p>Daha önce indirdiğiniz yedek dosyasını seçin. Yalnız tanınan ayarlar alınır ve her biri kaydedilmeden önce denetlenir. Dosyada olmayan ayarlarınız değişmez.</p>
			<form method="post" enctype="multipart/form-data" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="pm-p-import">
				<input type="hidden" name="action" value="pm_import">
				<?php wp_nonce_field( 'pm_import' ); ?>
				<p><input type="file" name="pm_file" accept=".json,application/json" required></p>
				<p><label><input type="checkbox" name="layouts" value="1" checked> Dosyadaki sayfa düzenlerini de al (mevcut düzenlerin yerine geçer)</label></p>
				<button class="button button-primary" data-pm-confirm="Yedekteki ayarlar bu sitedeki ayarların yerine geçecek. Devam edilsin mi?">İçe aktar</button>
			</form>
		</div>
	</div>
	<?php
}
