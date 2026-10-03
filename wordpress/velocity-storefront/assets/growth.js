(() => {
  'use strict';
  const rendered = new Set();
  let popupUsed = false;
  const storage = { get: (k) => { try { return sessionStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) {} } };
  const element = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
  const visibleDialog = () => [...document.querySelectorAll('dialog[open], .vst-live-consent')].some(n => n.getClientRects().length);
  async function mount(slot) {
    try {
      const response = await fetch(slot.dataset.endpoint, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!data.active || rendered.has(data.id)) return;
      const s = data.spec, expires = Date.parse(s.endsAt);
      if (expires <= Date.now()) return;
      if (s.audience === 'cart') {
        const cartResponse = await fetch(data.cartUrl, { credentials: 'same-origin', cache: 'no-store' });
        if (!cartResponse.ok || !(await cartResponse.json()).items_count) return;
      }
      const popup = s.kind === 'popup';
      if (popup && (popupUsed || storage.get('vst_growth_popup') || visibleDialog())) return;
      rendered.add(data.id);
      let session = storage.get('vst_growth_session');
      if (!session) { session = [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join(''); storage.set('vst_growth_session', session); }
      const sent = new Set();
      const event = kind => {
        // Mevcut canlı alışveriş izin seçimini kullan; izinsiz ölçüm yapma.
        let choice; try { choice = localStorage.getItem('vst_live_consent'); } catch (_) {}
        const cookie = name => { const item = document.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'=')); try { return item ? decodeURIComponent(item.slice(name.length+1)) : ''; } catch (_) { return ''; } };
        const cy=cookie('cookieyes-consent'), permission=cookie('vst_live_permission'), cmp=cookie('cmplz_statistics');
        if (!data.trackingAllowed || choice==='no' || permission==='no' || cmp==='deny' || /(?:^|,)analytics:no(?:,|$)/.test(cy)) return;
        const consent=choice==='yes' || permission==='yes' || cmp==='allow' || /(?:^|,)analytics:yes(?:,|$)/.test(cy);
        if (data.consentRequired && !consent) return;
        if (sent.has(kind)) return; sent.add(kind);
        fetch(data.eventUrl, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, session, token: data.token, consent }) }).catch(() => {});
      };
      const root = element(popup ? 'dialog' : 'section', null, 'vst-growth');
      const removeCampaign = () => { if (popup && root.open) root.close(); root.remove(); };
      root.setAttribute('aria-label', s.title);
      if (popup) {
        const close = element('button', 'Kapat', 'vst-growth-close'); close.type = 'button'; close.addEventListener('click', () => root.close()); root.append(close);
      }
      if (s.imageUrl) { const img = element('img'); img.src = s.imageUrl; img.alt = ''; img.loading = 'lazy'; root.append(img); }
      root.append(element('h2', s.title), element('p', s.body));
      if (s.couponCode) root.append(element('p', `Kupon: ${s.couponCode} · Uygunluk ve koşullar sepette doğrulanır.`));
      if (s.kind === 'products') {
        const grid = element('div', null, 'vst-growth-products');
        for (const p of data.products) {
          const link = element('a'); link.href = p.url;
          if (p.image) { const img = element('img'); img.src = p.image; img.alt = ''; img.loading = 'lazy'; link.append(img); }
          link.append(element('strong', p.name), element('span', p.price)); grid.append(link);
        }
        root.append(grid);
      }
      if (s.url && s.buttonText) { const link = element('a', s.buttonText, 'vst-growth-button'); link.href = s.url; root.append(link); }
      root.addEventListener('click', e => { if (e.target.closest('a')) event('clicks'); }); slot.append(root);
      if (popup) {
        if (visibleDialog()) { removeCampaign(); return; }
        popupUsed = true; storage.set('vst_growth_popup', '1'); root.showModal();
        // Canlı alışveriş teklifi açılırsa mevcut modülü önceliklendir.
        const observer = new MutationObserver(() => { if (document.querySelector('.vst-live-popup[open]')) { root.close(); observer.disconnect(); } });
        observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'], childList: true });
        root.addEventListener('close', () => observer.disconnect(), { once: true });
      }
      const observe = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { event('views'); observe.disconnect(); } }, { threshold: 0.5 }); observe.observe(root);
      const expiryTimer = setInterval(() => { if (!root.isConnected || Date.now() >= expires) { removeCampaign(); clearInterval(expiryTimer); } }, 1000);
      const timer = setInterval(async () => {
        if (!root.isConnected) { clearInterval(timer); return; }
        if (Date.now() >= expires) { removeCampaign(); clearInterval(timer); return; }
        try { const check = await fetch(slot.dataset.endpoint, { cache: 'no-store', credentials: 'same-origin' }); if (check.ok) { const current=await check.json(); data.trackingAllowed=current.trackingAllowed; data.consentRequired=current.consentRequired; if (!current.active) { removeCampaign(); clearInterval(timer); } } } catch (_) {}
      }, 15000);
    } catch (_) { /* Ağ/izin hatasında kampanya gösterilmez. */ }
  }
  document.querySelectorAll('.vst-growth-slot').forEach(mount);
})();
