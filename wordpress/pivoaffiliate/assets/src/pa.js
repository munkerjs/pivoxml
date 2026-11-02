/* PivoAffiliate: mobil yapışkan "Amazon'da gör" çubuğu — üstteki buton ekrandan çıkınca görünür. jQuery yok. */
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
