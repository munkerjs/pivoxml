/* Velocity Storefront — ürün vitrini carousel'i (vanilla JS, jQuery gerektirmez).
   Ok butonları şeridi bir "sayfa" (ekrana sığan ürün sayısı) kaydırır. Dokunmatik/trackpad
   ile native yatay kaydırma zaten çalışır; JS yalnız butonları ve uç-nokta durumunu yönetir. */
( function () {
	'use strict';

	var REDUCE = window.matchMedia && window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;

	/** Butonun bağlı olduğu şeridi bul. */
	function trackOf( btn ) {
		var root = btn.closest( '.vst-carousel' );
		return root ? root.querySelector( '.vst-carousel-track' ) : null;
	}

	/** Bir "sayfa" kaydırma miktarı: ekrana sığan ürün sayısı kadar (yoksa şerit genişliği). */
	function pageSize( track ) {
		var first = track.querySelector( 'li.product, .product' );
		if ( ! first ) {
			return Math.max( 120, track.clientWidth );
		}
		var styles = window.getComputedStyle( track );
		var g = parseInt( styles.columnGap || styles.gap || '0', 10 ) || 0;
		var per = first.getBoundingClientRect().width + g;
		var count = Math.max( 1, Math.floor( track.clientWidth / per ) );
		return Math.max( 120, per * count );
	}

	/** Uç noktalarda ilgili oku pasifleştir. */
	function updateButtons( track ) {
		var root = track.closest( '.vst-carousel' );
		if ( ! root ) {
			return;
		}
		var prev = root.querySelector( '.vst-carousel-btn[data-dir="prev"]' );
		var next = root.querySelector( '.vst-carousel-btn[data-dir="next"]' );
		var max = track.scrollWidth - track.clientWidth - 1;
		var atStart = track.scrollLeft <= 0;
		var atEnd = track.scrollLeft >= max;
		// Kartların tümü sığıyorsa (kaydırma yok) iki ok da pasif.
		var noScroll = track.scrollWidth <= track.clientWidth + 1;
		if ( prev ) {
			prev.disabled = atStart || noScroll;
		}
		if ( next ) {
			next.disabled = atEnd || noScroll;
		}
	}

	// Ok butonu tıklaması — delegasyon (dinamik/Elementor içeriğinde de çalışır).
	document.addEventListener( 'click', function ( e ) {
		var btn = e.target && e.target.closest ? e.target.closest( '.vst-carousel-btn' ) : null;
		if ( ! btn ) {
			return;
		}
		var track = trackOf( btn );
		if ( ! track ) {
			return;
		}
		var dir = 'prev' === btn.getAttribute( 'data-dir' ) ? -1 : 1;
		// RTL: kaydırma yönünü ters çevir.
		if ( 'rtl' === window.getComputedStyle( track ).direction ) {
			dir *= -1;
		}
		track.scrollBy( { left: dir * pageSize( track ), behavior: REDUCE ? 'auto' : 'smooth' } );
	} );

	/** Tüm şeritleri bağla + buton durumlarını güncelle (tekrar bağlanmaz). */
	function init() {
		var tracks = document.querySelectorAll( '.vst-carousel-track' );
		for ( var i = 0; i < tracks.length; i++ ) {
			var t = tracks[ i ];
			if ( ! t.dataset.vstBound ) {
				t.dataset.vstBound = '1';
				( function ( el ) {
					el.addEventListener( 'scroll', function () {
						updateButtons( el );
					}, { passive: true } );
				} )( t );
			}
			updateButtons( t );
		}
	}

	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
	window.addEventListener( 'resize', init );
} )();
