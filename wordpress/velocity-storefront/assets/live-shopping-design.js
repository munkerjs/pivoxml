(function () {
  'use strict';
  const layouts = [
    'minimal',
    'coupon',
    'celebration',
    'split',
    'midnight',
    'ticket',
  ];
  const base = {
    template: 'minimal',
    layout: 'minimal',
    accent: '#1f5fa7',
    background: '#ffffff',
    text: '#202b3c',
    button_text: '#ffffff',
    radius: 18,
    font: 'inherit',
    image_url: '',
    eyebrow: 'SİZE ÖZEL',
    fine_print: 'Kuponun kullanım koşulları geçerlidir.',
    apply_label: 'Kuponu sepetime uygula',
    dismiss_label: 'Şimdi değil',
  };
  const variants = {
    minimal: {},
    coupon: {
      accent: '#f36b21',
      background: '#fffaf4',
      text: '#29241f',
      radius: 24,
      font: 'system',
    },
    celebration: {
      accent: '#ff6a1a',
      background: '#fff8ef',
      text: '#362b22',
      radius: 24,
      font: 'system',
    },
    split: { accent: '#e86624', text: '#24282f', radius: 20, font: 'system' },
    midnight: {
      accent: '#e8bf77',
      background: '#172332',
      text: '#f5f1e9',
      button_text: '#172332',
      radius: 20,
      font: 'serif',
    },
    ticket: {
      accent: '#e96b2c',
      background: '#fff9f1',
      text: '#332a23',
      radius: 12,
      font: 'system',
    },
  };
  const presets = {};
  layouts.forEach(
    (k) =>
      (presets[k] = Object.assign({}, base, variants[k], {
        template: k,
        layout: k,
      })),
  );
  presets.custom = Object.assign({}, presets.coupon, { template: 'custom' });
  function normalize(value) {
    const v = value && typeof value === 'object' ? value : {};
    const template = layouts.concat('custom').includes(v.template)
      ? v.template
      : 'minimal';
    const d = Object.assign({}, presets[template] || base);
    d.template = template;
    if (template === 'custom' && layouts.includes(v.layout))
      d.layout = v.layout;
    ['accent', 'background', 'text', 'button_text'].forEach((k) => {
      if (typeof v[k] === 'string' && /^#[0-9a-f]{6}$/i.test(v[k]))
        d[k] = v[k].toLowerCase();
    });
    if (v.radius !== undefined && Number.isFinite(Number(v.radius)))
      d.radius = Math.min(32, Math.max(0, Math.trunc(Number(v.radius))));
    if (['inherit', 'system', 'serif'].includes(v.font)) d.font = v.font;
    Object.entries({
      eyebrow: 80,
      fine_print: 400,
      apply_label: 60,
      dismiss_label: 60,
    }).forEach(([k, max]) => {
      if (typeof v[k] === 'string') d[k] = v[k].slice(0, max);
    });
    if (!d.apply_label.trim()) d.apply_label = base.apply_label;
    if (!d.dismiss_label.trim()) d.dismiss_label = base.dismiss_label;
    if (
      typeof v.image_url === 'string' &&
      v.image_url &&
      v.image_url.length <= 2000
    ) {
      try {
        const u = new URL(v.image_url);
        if (
          ['https:', 'http:'].includes(u.protocol) &&
          !u.username &&
          !u.password
        )
          d.image_url = u.href;
      } catch (_) {}
    }
    return d;
  }
  function node(tag, text, cls) {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function render(offer, controls) {
    controls = controls || {};
    const d = normalize(offer.design),
      root = node('div', null, 'vst-promo vst-promo--' + d.layout);
    ['accent', 'background', 'text', 'button_text'].forEach((k) =>
      root.style.setProperty('--promo-' + k.replace('_', '-'), d[k]),
    );
    root.style.setProperty('--promo-radius', d.radius + 'px');
    root.style.setProperty(
      '--promo-font',
      d.font === 'system'
        ? 'system-ui,-apple-system,sans-serif'
        : d.font === 'serif'
          ? 'Georgia,serif'
          : 'inherit',
    );
    const visual = node('div', null, 'vst-promo-visual');
    if (d.layout !== 'split' || d.image_url)
      visual.setAttribute('aria-hidden', 'true');
    if (d.image_url) {
      const image = node('img');
      image.src = d.image_url;
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      visual.appendChild(image);
    } else if (d.layout === 'celebration') {
      const gift = node('div', null, 'vst-promo-gift');
      gift.append(
        node('i', null, 'vst-promo-bow'),
        node('i', null, 'vst-promo-ribbon'),
      );
      visual.appendChild(gift);
      for (let i = 0; i < 9; i++) {
        const confetti = node('i', null, 'vst-promo-confetti');
        confetti.style.setProperty('--i', i);
        visual.appendChild(confetti);
      }
    } else {
      visual.appendChild(
        node(
          'span',
          offer.discount_label || 'Özel teklif',
          'vst-promo-visual-label',
        ),
      );
    }
    const body = node('div', null, 'vst-promo-body'),
      eyebrow = node('span', d.eyebrow, 'vst-promo-eyebrow'),
      discount = node(
        'div',
        offer.discount_label || 'Özel teklif',
        'vst-promo-discount',
      ),
      title = node(
        'h2',
        offer.title || 'Sepetinize özel bir fırsat',
        'vst-promo-title',
      ),
      message = node('p', offer.message || '', 'vst-promo-message');
    if (String(offer.discount_label || 'Özel teklif').length > 8)
      discount.classList.add('vst-promo-discount--words');
    const code = node('input', null, 'vst-promo-code');
    code.type = 'text';
    code.readOnly = true;
    code.value = offer.coupon_code || 'KUPON';
    code.setAttribute('aria-label', 'Kupon kodu');
    const expiry = node(
      'small',
      offer.expires_at
        ? 'Geçerlilik: ' +
            new Date(Number(offer.expires_at) * 1000).toLocaleTimeString(
              'tr-TR',
              { hour: '2-digit', minute: '2-digit' },
            )
        : '',
      'vst-promo-expiry',
    );
    const status = controls.status || node('p', null, 'vst-live-popup-status');
    status.setAttribute('role', 'status');
    const actions = node(
        'div',
        null,
        'vst-live-popup-actions vst-promo-actions',
      ),
      apply =
        controls.apply || node('button', d.apply_label, 'vst-live-primary'),
      dismiss =
        controls.dismiss ||
        node('button', d.dismiss_label, 'vst-live-secondary');
    apply.textContent = d.apply_label;
    dismiss.textContent = d.dismiss_label;
    if (!controls.apply) {
      apply.type = 'button';
      apply.tabIndex = -1;
    }
    if (!controls.dismiss) {
      dismiss.type = 'button';
      dismiss.tabIndex = -1;
    }
    actions.append(apply, dismiss);
    body.append(
      eyebrow,
      discount,
      title,
      message,
      code,
      expiry,
      status,
      actions,
      node('small', d.fine_print, 'vst-promo-fine'),
    );
    root.append(visual, body);
    return { root, title, message, code, status, actions, apply, dismiss };
  }
  window.VSTLiveDesign = { presets, normalize, render };
})();
