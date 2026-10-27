<?php
/**
 * WooCommerce/WP mağaza yüzü İngilizce metinleri için TÜRKÇE GÜVENLİK AĞI.
 *
 * WC'nin çekirdek çevirisi (`woocommerce-tr_TR.mo`) kurulu DEĞİLSE mağaza yüzündeki çekirdek metinler
 * ("Add to cart", "Description", sepet/ödeme/hesap etiketleri) İngilizce çıkar. Bu filtre YALNIZ
 * çevrilmemiş (İngilizce geçen) WooCommerce stringlerini Türkçeye çevirir:
 *   - WC dil paketi KURULUYSA → no-op (çeviri zaten Türkçe, $translated !== $original → dokunmaz).
 *   - KURULU DEĞİLSE → boşluğu doldurur.
 * Türkçe-öncelikli SaaS mağazasında "hiçbir yerde İngilizce" garantisi. Erken-dönüş sayesinde ucuz
 * (yalnız woocommerce domain'inin çevrilmemiş stringleri harita araması yapar).
 *
 * @package VelocityTheme
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Ağ yalnız TÜRKÇE sitenin ÖN YÜZÜNDE çalışır: İngilizce/Almanca mağazada ya da WP yönetim panelinde (WooCommerce
 * ayarları vb.) çevrilmemiş metinleri Türkçeye çevirmek yanlış olurdu. AJAX (sepet parçaları) ön yüz sayılır.
 */
function vt_woo_tr_active() {
	if ( is_admin() && ! wp_doing_ajax() ) {
		return false;
	}
	$locale = function_exists( 'determine_locale' ) ? determine_locale() : get_locale();
	return 0 === strpos( (string) $locale, 'tr' );
}

/** İngilizce → Türkçe sözlük (mağaza yüzünde ziyaretçinin gördüğü çekirdek WooCommerce/WP metinleri). */
function vt_woo_tr_map() {
	static $m = null;
	if ( null !== $m ) {
		return $m;
	}
	$m = array(
		// Mağaza / ürün döngüsü
		'Add to cart'                                     => 'Sepete Ekle',
		'Read more'                                       => 'Devamını oku',
		'Select options'                                  => 'Seçenekleri seç',
		'Choose an option'                                => 'Bir seçenek seçin',
		'View cart'                                       => 'Sepeti Görüntüle',
		'View products'                                   => 'Ürünleri Görüntüle',
		'Buy product'                                     => 'Ürünü satın al',
		'Sale!'                                           => 'İndirim!',
		'Showing the single result'                       => 'Tek sonuç gösteriliyor',
		'Rated %s out of 5'                               => '5 üzerinden %s puan',
		'Default sorting'                                 => 'Varsayılan sıralama',
		'Sort by popularity'                              => 'Popülerliğe göre sırala',
		'Sort by average rating'                          => 'Ortalama puana göre sırala',
		'Sort by latest'                                  => 'En yeniye göre sırala',
		'Sort by price: low to high'                      => 'Fiyata göre: düşükten yükseğe',
		'Sort by price: high to low'                      => 'Fiyata göre: yüksekten düşüğe',
		'No products were found matching your selection.' => 'Seçiminizle eşleşen ürün bulunamadı.',
		'Filter'                                          => 'Filtrele',
		// Ürün detay
		'Description'                                     => 'Açıklama',
		'Additional information'                          => 'Ek Bilgiler',
		'Reviews'                                         => 'Değerlendirmeler',
		'Related products'                                => 'Benzer Ürünler',
		'In stock'                                        => 'Stokta',
		'Out of stock'                                    => 'Stokta yok',
		'Availability:'                                   => 'Durum:',
		'SKU:'                                            => 'Stok Kodu:',
		'SKU'                                             => 'Stok Kodu',
		'N/A'                                             => 'Yok',
		'Category:'                                       => 'Kategori:',
		'Categories:'                                     => 'Kategoriler:',
		'Tag:'                                            => 'Etiket:',
		'Tags:'                                           => 'Etiketler:',
		'Weight'                                          => 'Ağırlık',
		'Dimensions'                                      => 'Boyutlar',
		'Clear'                                           => 'Temizle',
		'Add a review'                                    => 'Değerlendirme ekle',
		'Your review'                                     => 'Değerlendirmeniz',
		'Your rating'                                     => 'Puanınız',
		'Submit'                                          => 'Gönder',
		'There are no reviews yet.'                       => 'Henüz değerlendirme yok.',
		// Sepet
		'Your cart is currently empty.'                   => 'Sepetiniz şu anda boş.',
		'Return to shop'                                  => 'Mağazaya Dön',
		'Product'                                         => 'Ürün',
		'Price'                                           => 'Fiyat',
		'Quantity'                                        => 'Adet',
		'Subtotal'                                        => 'Ara Toplam',
		'Total'                                           => 'Toplam',
		'Cart totals'                                     => 'Sepet Toplamı',
		'Update cart'                                     => 'Sepeti Güncelle',
		'Apply coupon'                                    => 'Kuponu Uygula',
		'Coupon code'                                     => 'Kupon Kodu',
		'Coupon:'                                         => 'Kupon:',
		'Proceed to checkout'                             => 'Ödemeye Geç',
		'Remove this item'                                => 'Bu ürünü kaldır',
		'Shipping'                                        => 'Kargo',
		'Calculate shipping'                              => 'Kargo Hesapla',
		'Free shipping'                                   => 'Ücretsiz kargo',
		'Update totals'                                   => 'Toplamları Güncelle',
		// Ödeme
		'Billing details'                                 => 'Fatura Bilgileri',
		'Your order'                                      => 'Siparişiniz',
		'Place order'                                     => 'Siparişi Tamamla',
		'First name'                                      => 'Ad',
		'Last name'                                       => 'Soyad',
		'Company name'                                    => 'Firma adı',
		'Country / Region'                                => 'Ülke / Bölge',
		'Street address'                                  => 'Adres',
		'Town / City'                                     => 'İl / İlçe',
		'Postcode / ZIP'                                  => 'Posta Kodu',
		'Phone'                                           => 'Telefon',
		'Email address'                                   => 'E-posta adresi',
		'Order notes'                                     => 'Sipariş notları',
		'Notes about your order, e.g. special notes for delivery.' => 'Siparişinizle ilgili notlar (ör. teslimat için özel notlar).',
		// Hesabım
		'Login'                                           => 'Giriş',
		'Register'                                        => 'Kayıt Ol',
		'Username or email address'                       => 'Kullanıcı adı veya e-posta',
		'Password'                                        => 'Parola',
		'Remember me'                                     => 'Beni hatırla',
		'Lost your password?'                             => 'Parolanızı mı unuttunuz?',
		'Log out'                                         => 'Çıkış Yap',
		'Dashboard'                                       => 'Panel',
		'Orders'                                          => 'Siparişler',
		'Downloads'                                       => 'İndirmeler',
		'Addresses'                                       => 'Adresler',
		'Account details'                                 => 'Hesap Bilgileri',
		// Genel
		'Search'                                          => 'Ara',
		'Search results'                                  => 'Arama sonuçları',
	);
	return $m;
}

/** Çevrilmemiş (İngilizce geçen) bir WooCommerce string'ini haritadan çevir; yoksa/zaten çeviriliyse dokunma. */
function vt_woo_tr_lookup( $translated, $original, $domain ) {
	if ( 'woocommerce' !== $domain || $translated !== $original ) {
		return $translated;
	}
	$m = vt_woo_tr_map();
	return isset( $m[ $original ] ) ? $m[ $original ] : $translated;
}

if ( vt_woo_tr_active() ) {
	add_filter( 'gettext', 'vt_woo_tr_lookup', 20, 3 );
	add_filter( 'gettext_with_context', 'vt_woo_tr_ctx', 20, 4 );
	add_filter( 'ngettext', 'vt_woo_tr_n', 20, 5 );
}
function vt_woo_tr_ctx( $translated, $original, $context, $domain ) {
	return vt_woo_tr_lookup( $translated, $original, $domain );
}

/** Çoğul (result count vb.) — yalnız çevrilmemişse. */
function vt_woo_tr_n( $translated, $single, $plural, $number, $domain ) {
	if ( 'woocommerce' !== $domain ) {
		return $translated;
	}
	if ( $translated !== $single && $translated !== $plural ) {
		return $translated; // zaten çevrildi
	}
	static $n = null;
	if ( null === $n ) {
		$n = array(
			'Showing the single result'                  => 'Tek sonuç gösteriliyor',
			'Showing all %d result'                      => 'Toplam %d sonuç gösteriliyor',
			'Showing all %d results'                     => 'Toplam %d sonuç gösteriliyor',
			'Showing %1$d&ndash;%2$d of %3$d result'     => '%3$d sonuçtan %1$d–%2$d arası gösteriliyor',
			'Showing %1$d&ndash;%2$d of %3$d results'    => '%3$d sonuçtan %1$d–%2$d arası gösteriliyor',
			'%s item'                                    => '%s ürün',
			'%s items'                                   => '%s ürün',
		);
	}
	$key = ( 1 === (int) $number ) ? $single : $plural;
	return isset( $n[ $key ] ) ? $n[ $key ] : $translated;
}
if ( vt_woo_tr_active() ) {
	add_filter( 'ngettext_with_context', 'vt_woo_tr_nctx', 20, 6 );
}
function vt_woo_tr_nctx( $translated, $single, $plural, $number, $context, $domain ) {
	return vt_woo_tr_n( $translated, $single, $plural, $number, $domain );
}
