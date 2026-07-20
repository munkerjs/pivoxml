/* global jQuery, VST_CHECKOUT */
( function ( $ ) {
	'use strict';
	var DATA     = ( window.VST_CHECKOUT && VST_CHECKOUT.districts ) || {};
	var SELECTED = ( window.VST_CHECKOUT && VST_CHECKOUT.selected_ilce ) || '';

	// İl (billing_state) seçimine göre İlçe dropdown'unu doldur.
	function fillDistricts() {
		var $state = $( '#billing_state' );
		var name   = $.trim( $state.find( 'option:selected' ).text() ) || $.trim( $state.val() );
		var list   = DATA[ name ] || [];
		var $ilce  = $( '#billing_ilce' );
		if ( ! $ilce.length ) {
			return;
		}
		var cur = $ilce.val() || SELECTED;
		$ilce.empty().append( '<option value="">' + ( VST_CHECKOUT.i18n_pick || 'İlçe seçin…' ) + '</option>' );
		$.each( list, function ( i, d ) {
			$ilce.append( $( '<option></option>' ).attr( 'value', d ).text( d ) );
		} );
		if ( cur && list.indexOf( cur ) >= 0 ) {
			$ilce.val( cur );
		}
	}

	// Fatura tipine göre bireysel/kurumsal alanlarını göster/gizle.
	function toggleFatura() {
		var kurumsal = $( '#billing_fatura_tipi' ).val() === 'kurumsal';
		$( '.vst-kurumsal' ).toggle( kurumsal );
		$( '.vst-bireysel' ).toggle( ! kurumsal );
	}

	$( function () {
		fillDistricts();
		toggleFatura();
	} );
	// Woo checkout AJAX ile alanları yeniden çizebilir → delege dinleyiciler.
	$( document ).on( 'change', '#billing_state', fillDistricts );
	$( document ).on( 'change', '#billing_fatura_tipi', toggleFatura );
	$( document.body ).on( 'updated_checkout', function () {
		fillDistricts();
		toggleFatura();
	} );
}( jQuery ) );
