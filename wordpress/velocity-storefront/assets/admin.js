/**
 * Velocity Storefront — yönetim paneli sekmeleri.
 *
 * Sekme bağlantıları JS yokken de çalışır (?tab=... ile sunucu tarafı aktif paneli seçer).
 * JS varsa sayfa yenilenmeden geçilir ve adres çubuğu güncellenir; böylece kaydetme
 * sonrası dönüşte (redirect ?tab=...) doğru sekme açık gelir.
 */
( function () {
	'use strict';

	var tabs = document.querySelectorAll( '[data-vst-tab]' );
	var panels = document.querySelectorAll( '[data-vst-panel]' );

	if ( ! tabs.length || ! panels.length ) {
		return;
	}

	function activate( key, pushUrl ) {
		var found = false;

		Array.prototype.forEach.call( panels, function ( panel ) {
			var isMatch = panel.getAttribute( 'data-vst-panel' ) === key;
			if ( isMatch ) {
				found = true;
			}
			panel.hidden = ! isMatch;
			panel.classList.toggle( 'is-active', isMatch );
		} );

		if ( ! found ) {
			return false;
		}

		Array.prototype.forEach.call( tabs, function ( tab ) {
			tab.classList.toggle( 'nav-tab-active', tab.getAttribute( 'data-vst-tab' ) === key );
		} );

		if ( pushUrl && window.history && window.history.replaceState ) {
			try {
				var url = new URL( window.location.href );
				url.searchParams.set( 'tab', key );
				// Kaydetme bildirimleri sekme değişince tekrar tetiklenmesin.
				url.searchParams.delete( 'saved' );
				url.searchParams.delete( 'provisioned' );
				window.history.replaceState( {}, '', url.toString() );
			} catch ( e ) {
				/* eski tarayıcı: adres çubuğu güncellenmez, sekme yine de çalışır */
			}
		}

		return true;
	}

	Array.prototype.forEach.call( tabs, function ( tab ) {
		tab.addEventListener( 'click', function ( event ) {
			var key = tab.getAttribute( 'data-vst-tab' );
			if ( activate( key, true ) ) {
				event.preventDefault();
			}
		} );
	} );
} )();
