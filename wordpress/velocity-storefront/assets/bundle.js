/* global jQuery */
( function ( $ ) {
	'use strict';

	function selectTier( $label ) {
		if ( ! $label.length ) {
			return;
		}
		$( '.vst-tier' ).removeClass( 'is-selected' );
		$label.addClass( 'is-selected' );
		$label.find( 'input[name="vst_tier_radio"]' ).prop( 'checked', true );
		$( '#vst_tier' ).val( $label.data( 'idx' ) );
		var qty  = parseInt( $label.data( 'qty' ), 10 ) || 1;
		var $qty = $( 'form.cart' ).find( 'input.qty' );
		if ( $qty.length ) {
			$qty.val( qty ).trigger( 'change' );
		}
	}

	$( document ).on( 'change', 'input[name="vst_tier_radio"]', function () {
		selectTier( $( this ).closest( '.vst-tier' ) );
	} );

	$( document ).on( 'click', '.vst-tier', function ( e ) {
		if ( ! $( e.target ).is( 'input' ) ) {
			selectTier( $( this ) );
		}
	} );

	// İlk yüklemede: seçili kademenin adedini uygula + adet (+/-) alanını GİZLE (müşteri paketi bozmasın;
	// adet kademe seçimiyle belirlenir). Input DOM'da kalır → seçilen adet sepete gider.
	$( function () {
		var $bundle = $( '.vst-bundle' );
		if ( ! $bundle.length ) {
			return;
		}
		var $form = $bundle.closest( 'form.cart' );
		var $sel  = $( '.vst-tier.is-selected' ).first();
		if ( $sel.length ) {
			$form.find( 'input.qty' ).val( parseInt( $sel.data( 'qty' ), 10 ) || 1 );
		}
		$form.find( '.quantity' ).hide();
	} );
}( jQuery ) );
