(function () {
  'use strict';
  const cfg = window.VSTLive;
  if (!cfg || !cfg.url) return;
  let choice = null,
    granted = false,
    busy = false,
    dialog = null,
    offerId = null,
    heartbeatTimer = null,
    debounceTimer = null,
    consentBox = null,
    revokeButton = null,
    consentEpoch = 0;
  let settingsReady = !cfg.settingsCheck;
  const viewToken = (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const seen = new Set();
  const inFlight = new Set();
  let pendingForget = false,
    forgetting = false,
    forgetRetry = null;
  try {
    pendingForget = localStorage.getItem('vst_live_forget_pending') === '1';
  } catch (_) {}
  function markForget(value) {
    pendingForget = value;
    try {
      if (value) localStorage.setItem('vst_live_forget_pending', '1');
      else localStorage.removeItem('vst_live_forget_pending');
    } catch (_) {}
  }
  // İzin kaldırılırken sunucunun geç yanıtındaki HttpOnly çerez de temizlenmelidir.
  async function flushForget() {
    if (!pendingForget || forgetting) return;
    forgetting = true;
    clearTimeout(forgetRetry);
    try {
      await Promise.allSettled(Array.from(inFlight));
      await transport('forget');
      markForget(false);
    } catch (_) {
      forgetRetry = setTimeout(flushForget, 5000);
    } finally {
      forgetting = false;
      if (!pendingForget && granted) heartbeat();
    }
  }
  try {
    const stored = localStorage.getItem('vst_live_consent');
    if (stored === 'yes' || stored === 'no') choice = stored === 'yes';
  } catch (_) {}
  function node(tag, text, cls) {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function button(text, fn, cls) {
    const n = node('button', text, cls);
    n.type = 'button';
    n.addEventListener('click', fn);
    return n;
  }
  function cookie(name) {
    const match = document.cookie
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith(name + '='));
    if (!match) return null;
    try {
      return decodeURIComponent(match.slice(name.length + 1));
    } catch (_) {
      return null;
    }
  }
  function cmp() {
    const c = cookie('cmplz_statistics');
    if (c === 'allow') return true;
    if (c === 'deny') return false;
    const cy = cookie('cookieyes-consent');
    if (cy) {
      if (/(?:^|,)analytics:yes(?:,|$)/.test(cy)) return true;
      if (/(?:^|,)analytics:no(?:,|$)/.test(cy)) return false;
    }
    return null;
  }
  function saveChoice(value) {
    choice = value;
    try {
      localStorage.setItem('vst_live_consent', value ? 'yes' : 'no');
    } catch (_) {}
    setConsent(value);
  }
  function request(op, data) {
    if (!granted || pendingForget)
      return Promise.reject(new Error('Alışveriş analizi izni yok.'));
    const work = transport(op, data);
    inFlight.add(work);
    const remove = () => inFlight.delete(work);
    work.then(remove, remove);
    return work;
  }
  async function transport(op, data) {
    const r = await fetch(cfg.url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-VST-Activity': '1' },
      body: new URLSearchParams(
        Object.assign(
          { action: 'vst_live_visit', op, consent: '1' },
          data || {},
        ),
      ),
    });
    const j = await r.json();
    if (!r.ok || !j.success)
      throw new Error(
        (j.data && j.data.message) ||
          'İşlem tamamlanamadı. Lütfen yeniden deneyin.',
      );
    return j.data;
  }
  function safeUrl(value) {
    try {
      const u = new URL(value, location.origin);
      return u.origin === location.origin && /^https?:$/.test(u.protocol)
        ? u.href
        : null;
    } catch (_) {
      return null;
    }
  }
  function removeDialog() {
    if (dialog) {
      dialog.close();
    }
  }
  function setPermission(value) {
    document.cookie =
      'vst_live_permission=' +
      (value ? 'yes' : 'no') +
      ';path=/;SameSite=Lax' +
      (location.protocol === 'https:' ? ';Secure' : '');
  }
  function setConsent(value) {
    // Yerel seçim bilinen CMP reddini geçersiz kılamaz.
    value = value && settingsReady && cfg.enabled !== false && cmp() !== false;
    const previousPermission = cookie('vst_live_permission');
    const withdrawing = !value && (granted || previousPermission === 'yes');
    if (value || previousPermission !== null || granted) setPermission(value);
    if (withdrawing) {
      markForget(true);
      flushForget();
    }
    if (consentBox) {
      consentBox.remove();
      consentBox = null;
    }
    if (granted === value) {
      if (value) showRevoke();
      return;
    }
    granted = value;
    consentEpoch++;
    clearInterval(heartbeatTimer);
    clearTimeout(debounceTimer);
    if (granted) {
      showRevoke();
      heartbeat();
      heartbeatTimer = setInterval(
        heartbeat,
        Math.max(20000, Number(cfg.interval) || 20000),
      );
    } else {
      removeDialog();
      if (revokeButton) {
        revokeButton.remove();
        revokeButton = null;
      }
    }
  }
  function showRevoke() {
    if (revokeButton) return;
    revokeButton = button(
      'Alışveriş analizi iznini kaldır',
      () => {
        saveChoice(false);
      },
      'vst-live-revoke',
    );
    document.body.appendChild(revokeButton);
  }
  function prompt() {
    if (consentBox || choice !== null) return;
    consentBox = node('section', null, 'vst-live-consent');
    consentBox.setAttribute('aria-label', 'Alışveriş analizi tercihi');
    consentBox.appendChild(
      node(
        'p',
        'Alışveriş deneyiminizi analiz etmemize ve sepetinize özel teklifler sunmamıza izin verir misiniz?',
      ),
    );
    const actions = node('div');
    actions.append(
      button('İzin ver', () => saveChoice(true), 'vst-live-primary'),
      button('Şimdi değil', () => saveChoice(false), 'vst-live-secondary'),
    );
    consentBox.appendChild(actions);
    document.body.appendChild(consentBox);
  }
  function reconcile() {
    if (!settingsReady) return;
    if (cfg.enabled === false) { setConsent(false); return; }
    const external = cmp();
    const allowed =
      choice === false
        ? false
        : external !== null
          ? external
          : choice !== null
            ? choice
            : cfg.consentRequired === false;
    if (allowed) setConsent(true);
    else {
      setConsent(false);
      if (external === null && choice === null && cfg.consentRequired !== false)
        prompt();
    }
  }
  async function heartbeat() {
    if (!granted || pendingForget || document.hidden || busy) return;
    const external = cmp();
    if (external === false) {
      reconcile();
      return;
    }
    busy = true;
    const epoch = consentEpoch;
    try {
      const d = await request('heartbeat', {
        page: location.pathname,
        view_token: viewToken,
        source_hint: sourceHint(),
        title: document.title,
        referrer: referrerOrigin(),
        device: matchMedia('(max-width:767px)').matches ? 'mobile' : 'desktop',
      });
      if (!granted || document.hidden || epoch !== consentEpoch) return;
      if (dialog && dialog.dataset.applied === 'true') return;
      if (d.offer) {
        if (dialog && String(offerId) !== String(d.offer.id)) {
          removeDialog();
          return;
        }
        if (!seen.has(String(d.offer.id)) && !dialog)
          showOffer(d.offer, d.checkout_url);
      } else if (dialog) {
        removeDialog();
      }
    } catch (_) {
      /* Takip hataları alışverişi kesmez. */
    } finally {
      busy = false;
    }
  }
  function sourceHint() {
    const q=new URLSearchParams(location.search);
    const source=(q.get('utm_source')||'').toLowerCase(), medium=(q.get('utm_medium')||'').toLowerCase();
    if(q.has('gclid') || q.has('gbraid') || q.has('wbraid')) return 'google_paid';
    if(q.has('msclkid')) return 'bing_paid';
    const paid=['cpc','ppc','paid','paid_social','paidsearch'].includes(medium);
    if(paid) return /facebook|instagram|tiktok|linkedin|social/.test(source)?'social_paid':source==='google'?'google_paid':'search_paid';
    if(medium==='email') return 'email';
    if(medium==='social' || /^(facebook|instagram|tiktok|linkedin)$/.test(source)) return 'social';
    return '';
  }
  function referrerOrigin() {
    try {
      return document.referrer ? new URL(document.referrer).origin : '';
    } catch (_) {
      return '';
    }
  }
  function schedule() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(heartbeat, 800);
  }
  function showOffer(offer, checkout) {
    if (
      !granted ||
      document.hidden ||
      Number(offer.expires_at) * 1000 <= Date.now()
    )
      return;
    const d = node('dialog', null, 'vst-live-popup');
    dialog = d;
    offerId = offer.id;
    const previous = document.activeElement,
      overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    d.setAttribute('aria-labelledby', 'vst-live-offer-title');
    d.setAttribute('aria-describedby', 'vst-live-offer-message');
    const status = node('p', null, 'vst-live-popup-status');
    status.setAttribute('role', 'status');
    let actions = node('div', null, 'vst-live-popup-actions');
    let applying = false,
      finished = false;
    const decline = button('Şimdi değil', dismiss, 'vst-live-secondary'),
      apply = button(
        'Kuponu sepetime uygula',
        async () => {
          if (applying || !granted) return;
          applying = true;
          apply.disabled = true;
          decline.disabled = true;
          status.textContent = 'Kupon uygulanıyor…';
          const epoch = consentEpoch;
          try {
            const result = await request('apply', { offer_id: offer.id });
            if (!granted || epoch !== consentEpoch || !d.isConnected) return;
            finished = true;
            d.dataset.applied = 'true';
            seen.add(String(offer.id));
            status.textContent =
              result.message || 'Kupon sepetinize uygulandı.';
            apply.remove();
            decline.textContent = 'Alışverişe devam et';
            const url = safeUrl(result.checkout_url || checkout);
            if (url) {
              const a = node('a', 'Ödemeye geç', 'vst-live-primary');
              a.href = url;
              actions.prepend(a);
            }
            if (window.jQuery) {
              window
                .jQuery(document.body)
                .trigger('wc_fragment_refresh')
                .trigger('update_checkout');
            }
            document.body.dispatchEvent(
              new CustomEvent('wc-blocks_added_to_cart', { bubbles: true }),
            );
          } catch (err) {
            status.textContent = err.message;
            apply.disabled = false;
          } finally {
            applying = false;
            decline.disabled = false;
          }
        },
        'vst-live-primary',
      );
    function dismiss() {
      if (applying) return;
      seen.add(String(offer.id));
      if (!finished && granted)
        request('dismiss', { offer_id: offer.id }).catch(() => {});
      d.close();
    }
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      dismiss();
    });
    const expiry = setInterval(() => {
      if (
        !finished &&
        Date.now() >= Number(offer.expires_at) * 1000 &&
        !applying
      ) {
        seen.add(String(offer.id));
        d.close();
      }
    }, 1000);
    d.addEventListener(
      'close',
      () => {
        clearInterval(expiry);
        d.remove();
        if (dialog === d) {
          dialog = null;
          offerId = null;
        }
        document.body.style.overflow = overflow;
        if (previous && previous.isConnected) previous.focus();
      },
      { once: true },
    );
    const rendered = window.VSTLiveDesign.render(offer, {
      apply,
      dismiss: decline,
      status,
    });
    rendered.title.id = 'vst-live-offer-title';
    rendered.message.id = 'vst-live-offer-message';
    actions = rendered.actions;
    d.classList.add('vst-live-designed');
    d.style.setProperty(
      '--popup-radius',
      window.VSTLiveDesign.normalize(offer.design).radius + 'px',
    );
    d.appendChild(rendered.root);
    document.body.appendChild(d);
    d.showModal();
    seen.add(String(offer.id));
    request('viewed', { offer_id: offer.id }).catch(() => {});
  }
  window.addEventListener('vst:analytics-consent', (e) => {
    if (e.detail && typeof e.detail.granted === 'boolean') {
      saveChoice(e.detail.granted);
    }
  });
  window.addEventListener('storage', (e) => {
    if (e.key === 'vst_live_consent') {
      choice = e.newValue === 'yes' ? true : e.newValue === 'no' ? false : null;
      reconcile();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      reconcile();
      heartbeat();
    }
  });
  ['cmplz_status_change', 'cookieyes_consent_update'].forEach((event) =>
    document.addEventListener(event, reconcile),
  );
  ['wc-blocks_added_to_cart', 'wc-blocks_removed_from_cart'].forEach((event) =>
    document.body.addEventListener(event, schedule),
  );
  if (window.jQuery)
    window
      .jQuery(document.body)
      .on(
        'added_to_cart removed_from_cart updated_cart_totals updated_checkout applied_coupon removed_coupon',
        schedule,
      );
  async function loadSettings() {
    try {
      const fresh = await transport('config');
      cfg.enabled = fresh.enabled === true;
      cfg.consentRequired = fresh.consent_required !== false;
      settingsReady = true;
      reconcile();
    } catch (_) { setTimeout(loadSettings, 5000); }
  }
  if (cfg.settingsCheck) loadSettings();
  else reconcile();
  flushForget();
  window.addEventListener('online', flushForget);
})();
