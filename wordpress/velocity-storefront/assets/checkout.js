/* global jQuery, VST_CHECKOUT */
( function ( $ ) {
	'use strict';
	var DATA     = ( window.VST_CHECKOUT && VST_CHECKOUT.districts ) || {};
	var SELECTED = ( window.VST_CHECKOUT && VST_CHECKOUT.selected_ilce ) || '';
	var SELECTED_SHIP = ( window.VST_CHECKOUT && VST_CHECKOUT.selected_ilce_shipping ) || '';
	var vstConsent = {}; // sözleşme onay kutuları #payment fragment'inde → re-render'da JS ile korunur

	// İl (<prefix>_state) seçimine göre İlçe dropdown'unu doldur. prefix = 'billing' | 'shipping'.
	function fillDistrictsFor( prefix, selectedDefault ) {
		var $state = $( '#' + prefix + '_state' );
		if ( ! $state.length ) { return; }
		var name   = $.trim( $state.find( 'option:selected' ).text() ) || $.trim( $state.val() );
		var list   = DATA[ name ] || [];
		var $ilce  = $( '#' + prefix + '_ilce' );
		if ( ! $ilce.length ) {
			return;
		}
		var cur = $ilce.val() || selectedDefault;
		$ilce.empty().append( '<option value="">' + ( VST_CHECKOUT.i18n_pick || 'İlçe seçin…' ) + '</option>' );
		$.each( list, function ( i, d ) {
			$ilce.append( $( '<option></option>' ).attr( 'value', d ).text( d ) );
		} );
		if ( cur && list.indexOf( cur ) >= 0 ) {
			$ilce.val( cur );
		}
		$( '#' + prefix + '_city' ).val( name ); // Mahalle/Semt gizli → <prefix>_city = İL (şehir); ilçe <prefix>_ilce'de tutulur.
	}
	// Fatura + (varsa) teslimat İlçe listelerini birlikte doldur.
	function fillDistricts() {
		fillDistrictsFor( 'billing', SELECTED );
		fillDistrictsFor( 'shipping', SELECTED_SHIP );
	}

	// Fatura tipine göre bireysel/kurumsal alanlarını göster/gizle.
	function toggleFatura() {
		var kurumsal = $( '#billing_fatura_tipi' ).val() === 'kurumsal';
		$( '.vst-kurumsal' ).toggle( kurumsal );
		$( '.vst-bireysel' ).toggle( ! kurumsal );
	}

	// WooCommerce address-i18n JS'i ülke/İl değişiminde alanları KENDİ locale önceliğiyle (state:80/city:70/
	// phone:100) yeniden dizer VE her satırın data-priority ATTRIBUTE'unu bu değerlerle EZER → sunucunun doğru
	// sırası bozulur ("bir an doğru, sonra bozuluyor"). Bu yüzden data-priority'ye GÜVENMEYİP sunucudan gelen
	// DEĞİŞMEZ kanonik sıraya (VST_CHECKOUT.order) göre sıralarız. WC ne yaparsa yapsın bizim sıra kazanır.
	var ORDER = ( window.VST_CHECKOUT && VST_CHECKOUT.order ) || [];
	var ORDER_IDX = {};
	$.each( ORDER, function ( i, id ) { ORDER_IDX[ id ] = i; } );
	function sortFields() {
		if ( ! ORDER.length ) { return; }
		$( '.woocommerce-billing-fields__field-wrapper, .woocommerce-shipping-fields__field-wrapper, .woocommerce-additional-fields__field-wrapper' ).each( function () {
			var $w   = $( this );
			var rows = $w.children( '.form-row' ).get();
			// Bu wrapper'da yönettiğimiz (listede olan) alan yoksa dokunma (ör. teslimat grubu → varsayılan sırası kalsın).
			var managed = false;
			$.each( rows, function ( i, r ) { if ( ORDER_IDX[ r.id ] !== undefined ) { managed = true; return false; } } );
			if ( ! managed ) { return; }
			rows.sort( function ( a, b ) {
				var ia = ORDER_IDX[ a.id ];
				var ib = ORDER_IDX[ b.id ];
				if ( ia === undefined && ib === undefined ) { return 0; } // ikisi de bilinmiyor → göreli sıra korunur
				if ( ia === undefined ) { return 1; }  // bilinmeyen alanlar bilinenlerden SONRA
				if ( ib === undefined ) { return -1; }
				return ia - ib;
			} );
			$.each( rows, function ( i, r ) { $w.append( r ); } );
		} );
	}

	// WC address-i18n TR locale, alan ETİKETLERİNİ de ezer (billing_state → "Şehir", billing_address_1 →
	// "Sokak adresi") — sıralama/priority gibi. İstediğimiz etiketleri (İl / Açık Adres) i18n'den SONRA
	// geri yaz. Zorunlu/opsiyonel işaretini (*) korur.
	function fixLabels() {
		var map = { billing_state: 'İl', billing_address_1: 'Açık Adres', shipping_state: 'İl', shipping_address_1: 'Açık Adres' };
		$.each( map, function ( id, txt ) {
			var $l = $( '#' + id + '_field' ).children( 'label' ).first();
			if ( ! $l.length ) { return; }
			var $mark = $l.children( '.required, .optional' ).first().clone();
			$l.empty().text( txt );
			if ( $mark.length ) { $l.append( ' ' ).append( $mark ); }
		} );
	}

	// (9) Hata bildirimlerini checkout formunun EN ÜSTÜNDEKİ woocommerce-notices-wrapper içinde topla.
	// WC bazı hataları (ör. ödeme yöntemi yok) order_review içinde bırakabiliyor → tek yerde göster.
	function relocateNotices() {
		var $form = $( 'form.checkout' );
		if ( ! $form.length ) { return; }
		var $wrap = $form.find( '.woocommerce-notices-wrapper' ).first();
		if ( ! $wrap.length ) { $wrap = $( '<div class="woocommerce-notices-wrapper" role="alert"></div>' ).prependTo( $form ); }
		var $errs = $( '.woocommerce-error' ).filter( function () { return $( this ).closest( '.woocommerce-notices-wrapper' ).length === 0; } );
		if ( $errs.length ) {
			$errs.each( function () { $wrap.append( this ); } );
			$( 'html, body' ).animate( { scrollTop: Math.max( 0, $wrap.offset().top - 100 ) }, 300 );
		}
	}

	$( function () {
		fillDistricts();
		toggleFatura();
		vknHint();
		tcknHint();
		setTimeout( function () { sortFields(); fixLabels(); }, 0 ); // WC init re-append'inden SONRA sırala + etiketle
		relocateNotices();
	} );
	// WC AJAX doğrulama hatası → hataları üstteki notices-wrapper'a taşı.
	$( document.body ).on( 'checkout_error', function () { setTimeout( relocateNotices, 0 ); } );
	// Woo checkout AJAX ile alanları yeniden çizebilir → delege dinleyiciler.
	$( document ).on( 'change', '#billing_state', function () { fillDistrictsFor( 'billing', SELECTED ); } );
	$( document ).on( 'change', '#shipping_state', function () { fillDistrictsFor( 'shipping', SELECTED_SHIP ); } );
	$( document ).on( 'change', '#billing_fatura_tipi', toggleFatura );
	// WC locale işleyicisi ülke değişiminde alanları yeniden dizer → SONRASINDA (setTimeout 0) yeniden sırala.
	$( document.body ).on( 'country_to_state_changed', function () { setTimeout( function () { sortFields(); fixLabels(); }, 0 ); } );
	$( document.body ).on( 'updated_checkout', function () {
		fillDistricts();
		toggleFatura();
		vknHint();
		tcknHint();
		setTimeout( function () { sortFields(); fixLabels(); }, 0 ); // WC'nin bu olaydaki olası re-append'inden SONRA sırala + etiketle
		// Onay kutuları fragment ile UNCHECKED yeniden çizilir → tutulan durumu geri uygula (yoksa adet değişince onay sıfırlanıp sipariş engellenir).
		$.each( vstConsent, function ( id, on ) { $( '#' + id ).prop( 'checked', !! on ); } );
		relocateNotices();
		closeDoc(); // açık modal fragment ile değişirse body kilidi (overflow) kalmasın
	} );
	// Vergi No 10 hane = Şirket, 11 hane = Şahıs şirketi — canlı bilgilendirme (istek).
	function vknHint() {
		var $f = $( '#billing_vergi_no' );
		if ( ! $f.length ) { return; }
		var $row = $f.closest( '.form-row' );
		var $h = $row.find( '.vst-vkn-hint' );
		if ( ! $h.length ) { $h = $( '<small class="vst-vkn-hint"></small>' ).appendTo( $row ); }
		var n = ( $f.val() || '' ).replace( /\D/g, '' );
		if ( 10 === n.length ) { $h.text( 'Şirket (10 haneli vergi no).' ).show(); }
		else if ( 11 === n.length ) { $h.text( 'Şahıs şirketi (11 haneli).' ).show(); }
		else { $h.hide(); }
	}
	// Sözleşme POPUP: "oku" → modal (yeni sekme YOK). Buton label içinde → checkbox toggle'ını engelle.
	function closeDoc() { $( '.vst-doc-modal' ).prop( 'hidden', true ); $( 'body' ).removeClass( 'vst-doc-lock' ); }
	$( document ).on( 'input', '#billing_vergi_no', vknHint );
	// TC Kimlik No canlı doğrulama ipucu (11 hane + sağlama algoritması) — 11 hane girip yine hata almanın
	// nedenini (geçersiz sağlama) anında gösterir; sunucu doğrulamasıyla aynı kural.
	function tcknValid( tc ) {
		if ( ! /^[1-9][0-9]{10}$/.test( tc ) ) { return false; }
		var d = tc.split( '' ).map( Number );
		var d10 = ( ( ( d[0] + d[2] + d[4] + d[6] + d[8] ) * 7 ) - ( d[1] + d[3] + d[5] + d[7] ) ) % 10;
		d10 = ( d10 + 10 ) % 10;
		if ( d10 !== d[9] ) { return false; }
		var s = 0; for ( var i = 0; i < 10; i++ ) { s += d[ i ]; }
		return ( s % 10 ) === d[10];
	}
	function tcknHint() {
		var $f = $( '#billing_tckn' );
		if ( ! $f.length ) { return; }
		var $row = $f.closest( '.form-row' );
		var $h = $row.find( '.vst-tckn-hint' );
		if ( ! $h.length ) { $h = $( '<small class="vst-tckn-hint"></small>' ).appendTo( $row ); }
		var n = ( $f.val() || '' ).replace( /\D/g, '' );
		if ( 0 === n.length ) { $h.hide(); return; }
		if ( '11111111111' === n ) { $h.text( 'TC Kimlik No paylaşılmadan fatura kesilir.' ).css( 'color', '#6b7280' ).show(); }
		else if ( 11 === n.length && tcknValid( n ) ) { $h.text( 'TC Kimlik No doğrulandı.' ).css( 'color', '#15803d' ).show(); }
		else if ( 11 === n.length ) { $h.text( 'TC Kimlik No geçersiz görünüyor, kontrol edin.' ).css( 'color', '#dc2626' ).show(); }
		else { $h.text( n.length + '/11 hane' ).css( 'color', '#6b7280' ).show(); }
	}
	$( document ).on( 'input', '#billing_tckn', tcknHint );
	$( document ).on( 'click', '.vst-doc-open', function ( e ) {
		e.preventDefault(); e.stopPropagation();
		var doc = $( this ).data( 'doc' );
		var $m = $( '#vst-doc-' + doc );
		if ( ! $m.length ) { return; }
		$m.appendTo( 'body' ); $m.prop( 'hidden', false ); $( 'body' ).addClass( 'vst-doc-lock' ); // body'ye taşı → header'ın üstünde açılır
		// CANLI: sepet + girilen fatura + seçili ödeme ile yeniden render (statik sayfa-yükü içeriğini tazele).
		if ( window.VST_CHECKOUT && VST_CHECKOUT.ajax_url ) {
			var slug = doc === 'mesafeli' ? 'mesafeli-satis-sozlesmesi' : ( doc === 'onbilgi' ? 'on-bilgilendirme' : '' );
			if ( slug ) {
				var $b = $m.find( '.vst-doc-body' );
				$.post( VST_CHECKOUT.ajax_url, { action: 'vst_doc_preview', nonce: VST_CHECKOUT.doc_nonce, slug: slug, form: $( 'form.checkout' ).serialize() } )
					.done( function ( r ) { if ( r && r.success && r.data && r.data.html ) { $b.html( r.data.html ); } } );
			}
		}
	} );
	$( document ).on( 'click', '[data-doc-close]', function ( e ) { e.preventDefault(); closeDoc(); } );
	$( document ).on( 'keyup', function ( e ) { if ( 'Escape' === e.key ) { closeDoc(); } } );
	// Telefon: yalnız rakam + boşluk (harf engelle); biçim placeholder ile yönlendirilir, sunucu ≥10 hane doğrular.
	$( document ).on( 'change', '#billing_ilce', function () { var il = $.trim( $( '#billing_state' ).find( 'option:selected' ).text() ); if ( il ) { $( '#billing_city' ).val( il ); } } );
	$( document ).on( 'change', '#shipping_ilce', function () { var il = $.trim( $( '#shipping_state' ).find( 'option:selected' ).text() ); if ( il ) { $( '#shipping_city' ).val( il ); } } );
	$( document ).on( 'change', '#vst_sozlesme_onbilgi, #vst_sozlesme_mesafeli', function () { vstConsent[ this.id ] = this.checked; } );
	// Telefon: Türk formatı — +90 sabit önek + "5XX XXX XX XX" maskesi (fatura + teslimat).
	function vstFmtTel( raw ) {
		var d = ( raw || '' ).replace( /\D/g, '' );
		if ( d.indexOf( '90' ) === 0 ) { d = d.slice( 2 ); } // ülke kodu +90 yazıldıysa at
		if ( d.indexOf( '0' ) === 0 ) { d = d.slice( 1 ); }  // baştaki 0'ı at
		d = d.slice( 0, 10 );                                 // 5XX XXX XX XX = 10 hane
		var p = [];
		if ( d.length ) { p.push( d.slice( 0, 3 ) ); }
		if ( d.length > 3 ) { p.push( d.slice( 3, 6 ) ); }
		if ( d.length > 6 ) { p.push( d.slice( 6, 8 ) ); }
		if ( d.length > 8 ) { p.push( d.slice( 8, 10 ) ); }
		return d ? '+90 ' + p.join( ' ' ) : '';
	}
	$( document ).on( 'input', '#billing_phone, #shipping_phone', function () { this.value = vstFmtTel( this.value ); } );
	$( '#billing_phone, #shipping_phone' ).attr( 'placeholder', '+90 5XX XXX XX XX' ).attr( 'inputmode', 'tel' );
}( jQuery ) );
