/* PivoAffiliate: tıklama sayacı + mobil yapışkan "Amazon'da gör" çubuğu. jQuery yok. */

// "Amazon'dan satın al" tıklaması → PivoXML sayacına arka planda bildirim (sayfadan çıkışı bekletmez, kişisel veri yok).
document.addEventListener('click', (ev) => {
	const a = ev.target instanceof Element ? ev.target.closest('a[data-pa-click]') : null;
	if (!a) return;
	const url = a.getAttribute('data-pa-click');
	try {
		if (!(navigator.sendBeacon && navigator.sendBeacon(url))) fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true });
	} catch (e) { /* sayaç ulaşılamazsa yönlendirme yine olur */ }
}, true);

(() => {
	const bar = document.querySelector('[data-pa-sbar]');
	const cta = document.querySelector('[data-pa-cta]');
	if (!bar || !cta || !('IntersectionObserver' in window)) return;
	const io = new IntersectionObserver(([e]) => {
		const below = e.boundingClientRect.top < 0;
		bar.hidden = e.isIntersecting || !below;
	});
	io.observe(cta);
})();
