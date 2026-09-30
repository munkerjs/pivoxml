(function () {
  'use strict';
  const cfg = window.VSTLiveAdmin,
    root = document.getElementById('vst-live-root');
  if (!cfg || !root) return;
  const labels = {
    online: 'Çevrimiçi',
    offline: 'Çevrimdışı',
    active: 'Aktif',
    inactive: 'Bekleyen',
    abandoned: 'Terk edilmiş',
    converted: 'Sipariş oluştu',
    queued: 'Gönderildi',
    viewed: 'Görüldü',
    applied: 'Uygulandı',
    dismissed: 'Reddedildi',
    expired: 'Süresi doldu',
    revoked: 'Geri çekildi',
  };
  const devices = { desktop: 'Masaüstü', mobile: 'Mobil', tablet: 'Tablet' };
  const state = {
      page: 1,
      search: '',
      status: '',
      sort: 'last_seen',
      direction: 'desc',
    },
    settings = cfg.settings || {};
  let loading = false,
    reloadRequested = false,
    modal = null,
    generation = 0;
  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function append(p, ...nodes) {
    nodes.forEach((n) => p.appendChild(n));
    return p;
  }
  function button(text, fn, primary) {
    const b = el('button', text, 'button' + (primary ? ' button-primary' : ''));
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function field(label, input) {
    const l = el('label', null, 'vst-live-field');
    append(l, el('span', label), input);
    return l;
  }
  function input(type, value) {
    const i = el('input');
    i.type = type;
    i.value = value == null ? '' : value;
    return i;
  }
  function select(options, value) {
    const s = el('select');
    Object.entries(options).forEach(([v, t]) => {
      const o = el('option', t);
      o.value = v;
      s.appendChild(o);
    });
    s.value = value;
    return s;
  }
  function date(v) {
    return v ? new Date(Number(v) * 1000).toLocaleString('tr-TR') : '—';
  }
  function money(v, c) {
    try {
      return new Intl.NumberFormat('tr-TR', {
        style: 'currency',
        currency: c || 'TRY',
      }).format(Number(v) || 0);
    } catch (_) {
      return String(v || 0) + ' ' + String(c || '');
    }
  }
  async function api(op, data) {
    const r = await fetch(cfg.url, {
      method: 'POST',
      credentials: 'same-origin',
      body: new URLSearchParams(
        Object.assign(
          { action: 'vst_live_admin', nonce: cfg.nonce, op },
          data || {},
        ),
      ),
    });
    const j = await r.json();
    if (!r.ok || !j.success)
      throw new Error(
        (j.data && j.data.message) || 'İşlem tamamlanamadı. Yeniden deneyin.',
      );
    return j.data;
  }
  function designEditor(initial, getOffer) {
    const engine = window.VSTLiveDesign;
    let value = engine.normalize(initial);
    const names = {
      minimal: 'Sade',
      coupon: 'Büyük indirim',
      celebration: 'Kutlama',
      split: 'İki sütun',
      midnight: 'Gece',
      ticket: 'Bilet',
      custom: 'Özel tasarım',
    };
    const section = el('section', null, 'vst-design-editor'),
      presets = el('div', null, 'vst-design-presets'),
      grid = el('div', null, 'vst-design-grid'),
      controls = el('div', null, 'vst-design-controls'),
      preview = el('div', null, 'vst-live-preview vst-design-preview');
    preview.setAttribute('aria-label', 'Canlı teklif önizlemesi');
    const editorFields = {};
    const presetButtons = {};
    function paint() {
      const offer = Object.assign({}, getOffer(), { design: value });
      preview.replaceChildren(engine.render(offer).root);
      Object.entries(presetButtons).forEach(([key, b]) => {
        b.setAttribute('aria-pressed', String(key === value.template));
      });
    }
    function syncFields() {
      Object.entries(editorFields).forEach(([key, n]) => {
        n.value = value[key];
      });
    }
    Object.entries(names).forEach(([key, label]) => {
      const b = button('', () => {
        value =
          key === 'custom'
            ? Object.assign({}, value, { template: 'custom' })
            : engine.normalize(
                (cfg.designPresets || engine.presets)[key] ||
                  engine.presets[key],
              );
        syncFields();
        paint();
      });
      b.className = 'vst-design-preset';
      const sample = el(
        'span',
        key === 'celebration' ? '✦' : key === 'ticket' ? '⌁' : 'Aa',
        'vst-design-swatch',
      );
      const colors = (cfg.designPresets || engine.presets)[key] || value;
      sample.style.background = engine.normalize(colors).background;
      sample.style.color = engine.normalize(colors).accent;
      append(b, sample, el('span', label));
      presets.appendChild(b);
      presetButtons[key] = b;
    });
    function addField(key, label, n) {
      editorFields[key] = n;
      n.value = value[key];
      n.addEventListener('input', () => {
        value = engine.normalize(
          Object.assign({}, value, { [key]: n.value, template: 'custom' }),
        );
        paint();
      });
      controls.appendChild(field(label, n));
    }
    addField(
      'layout',
      'Yerleşim',
      select(
        Object.fromEntries(
          Object.entries(names).filter(([k]) => k !== 'custom'),
        ),
        value.layout,
      ),
    );
    addField(
      'font',
      'Yazı karakteri',
      select(
        { inherit: 'Mağazanın yazı tipi', system: 'Modern', serif: 'Klasik' },
        value.font,
      ),
    );
    [
      ['accent', 'Vurgu ve buton'],
      ['background', 'Arka plan'],
      ['text', 'Metin'],
      ['button_text', 'Buton metni'],
    ].forEach(([key, label]) =>
      addField(key, label, input('color', value[key])),
    );
    const radius = input('range', value.radius);
    radius.min = 0;
    radius.max = 32;
    addField('radius', 'Köşe yuvarlaklığı', radius);
    const url = input('url', value.image_url);
    url.placeholder = 'https://…';
    addField('image_url', 'Görsel adresi (isteğe bağlı)', url);
    let mediaFrame = null;
    const media = button('Medya kütüphanesinden seç', () => {
      if (!window.wp || !window.wp.media) return;
      if (mediaFrame) { mediaFrame.open(); return; }
      const frame = mediaFrame = window.wp.media({
        title: 'Teklif görseli seç',
        button: { text: 'Görseli kullan' },
        multiple: false,
        library: { type: 'image' },
      });
      const owner = media.closest('dialog');
      if (owner && frame.modal) {
        // WordPress body katmanı native dialog'un üst katmanına çıkamaz.
        frame.modal.options.container = owner;
        frame.on('open', () => {
          owner.vstMediaFrame = frame;
          // WP FocusManager body çocuklarını gizler; medya artık bu dialog'un çocuğudur.
          owner.removeAttribute('aria-hidden');
        });
        frame.on('close', () => {
          if (owner.vstMediaFrame === frame) owner.vstMediaFrame = null;
          owner.removeAttribute('aria-hidden');
          if (media.isConnected) media.focus();
        });
        owner.addEventListener('close', () => { frame.close(); frame.remove(); }, { once: true });
      }
      frame.on('select', () => {
        const image = frame.state().get('selection').first().toJSON();
        value = engine.normalize(
          Object.assign({}, value, {
            image_url: image.url,
            template: 'custom',
          }),
        );
        syncFields();
        paint();
      });
      frame.open();
    });
    media.disabled = !(window.wp && window.wp.media);
    controls.appendChild(media);
    controls.appendChild(
      button('Görseli kaldır', () => {
        value.image_url = '';
        value.template = 'custom';
        syncFields();
        paint();
      }),
    );
    [
      ['eyebrow', 'Üst etiket', 80],
      ['fine_print', 'Alt açıklama', 400],
      ['apply_label', 'Uygulama butonu', 60],
      ['dismiss_label', 'Vazgeçme butonu', 60],
    ].forEach(([key, label, max]) => {
      const n = input('text', value[key]);
      n.maxLength = max;
      addField(key, label, n);
    });
    append(grid, controls, preview);
    append(
      section,
      el('h3', 'Teklif tasarımı'),
      el(
        'p',
        'Bir stil seçin veya renkleri, görseli ve metinleri kendinize göre düzenleyin.',
        'vst-live-muted',
      ),
      presets,
      grid,
    );
    paint();
    return {
      element: section,
      value: () => engine.normalize(value),
      refresh: paint,
    };
  }

  root.replaceChildren();
  append(
    root,
    el('h1', cfg.view === 'carts' ? 'Sepetler' : 'Canlı alışveriş analizi'),
    el(
      'p',
      'Ziyaretçilerin alışveriş yolculuğunu ve sepetlerini tek ekranda takip edin.',
      'vst-lede',
    ),
  );
  const stats = el('div', null, 'vst-status'),
    notice = el('p', null, 'vst-live-notice'),
    live = el('p', '15 saniyede bir yenilenir.', 'vst-live-muted');
  notice.setAttribute('role', 'status');
  append(root, stats);
  const panel = el('details', null, 'vst-live-settings');
  append(panel, el('summary', 'Takip ve gizlilik ayarları'));
  const form = el('form', null, 'vst-live-toolbar'),
    enabled = input('checkbox'),
    consent = input('checkbox'),
    retention = input('number', settings.retention_days || 7);
  enabled.checked = !!settings.enabled;
  consent.checked = settings.consent_required !== false;
  retention.min = '1';
  retention.max = '30';
  retention.required = true;
  const save = el('button', 'Ayarları kaydet', 'button');
  save.type = 'submit';
  append(
    form,
    field('Canlı takibi etkinleştir', enabled),
    field('Ziyaretçi izni gerektir', consent),
    field('Saklama süresi (gün)', retention),
    save,
  );
  append(
    panel,
    el(
      'p',
      'Ziyaretçi verileri yalnız bu WordPress sitesinde saklanır. Yöneticiler de izlenir ve Yönetici etiketiyle görünür. İzin gereksinimi kapalıysa yeni ziyaretlerde izin sorulmaz; ziyaretçinin önceki açık ret tercihi korunur.',
    ),
    form,
  );
  const globalDesign = designEditor(settings.design, () => ({
    title: 'Sepetinize küçük bir sürpriz',
    message: 'Bu örnek, tasarımınızı göstermek için hazırlanmıştır.',
    coupon_code: 'ÖRNEK-KUPON',
    discount_label: '%20',
  }));
  globalDesign.element.prepend(
    el(
      'p',
      'TASARIM ÖRNEĞİ · %20 yalnız gösterim amaçlıdır. Gönderilen teklif gerçek kupon tutarını kullanır.',
      'vst-design-demo',
    ),
  );
  form.appendChild(globalDesign.element);
  form.appendChild(save);
  root.appendChild(panel);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    save.disabled = true;
    try {
      await api('save_settings', {
        enabled: enabled.checked ? '1' : '0',
        consent_required: consent.checked ? '1' : '0',
        retention_days: retention.value,
        design: JSON.stringify(globalDesign.value()),
      });
      settings.design = globalDesign.value();
      notice.textContent = 'Ayarlar kaydedildi.';
      await load();
    } catch (err) {
      notice.textContent = err.message;
    } finally {
      save.disabled = false;
    }
  });
  const toolbar = el('form', null, 'vst-live-toolbar'),
    search = input('search'),
    filter = select(
      Object.assign(
        { '': 'Tüm durumlar' },
        cfg.view === 'carts'
          ? {
              active: labels.active,
              inactive: labels.inactive,
              abandoned: labels.abandoned,
              converted: labels.converted,
            }
          : {
              online: labels.online,
              offline: labels.offline,
              active: labels.active,
              inactive: labels.inactive,
              abandoned: labels.abandoned,
              converted: labels.converted,
            },
      ),
      '',
    ),
    sort = select(
      {
        last_seen: 'Son görülme',
        started_at: 'Başlangıç',
        cart_total: 'Sepet tutarı',
      },
      state.sort,
    ),
    direction = select({ desc: 'Azalan', asc: 'Artan' }, 'desc');
  search.placeholder = 'Ziyaretçi veya sayfa ara';
  append(
    toolbar,
    field('Ara', search),
    field('Durum', filter),
    field('Sırala', sort),
    field('Yön', direction),
    button('Yenile', () => load()),
  );
  toolbar.addEventListener('submit', (e) => {
    e.preventDefault();
    change();
  });
  let timer;
  function change() {
    state.search = search.value;
    state.status = filter.value;
    state.sort = sort.value;
    state.direction = direction.value;
    state.page = 1;
    load();
  }
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(change, 350);
  });
  [filter, sort, direction].forEach((n) =>
    n.addEventListener('change', change),
  );
  const tableWrap = el('div', null, 'vst-live-table-wrap'),
    table = el('table', null, 'widefat striped'),
    head = el('thead'),
    tr = el('tr');
  ['Ziyaretçi', 'Sayfa', 'Cihaz', 'Sepet', 'Durum', 'Son görülme', ''].forEach(
    (t) => tr.appendChild(el('th', t)),
  );
  head.appendChild(tr);
  const body = el('tbody');
  append(table, head, body);
  tableWrap.appendChild(table);
  const pager = el('div', null, 'vst-live-pager');
  append(root, toolbar, notice, tableWrap, pager, live);
  async function load() {
    if (modal) return;
    if (loading) {
      reloadRequested = true;
      return;
    }
    loading = true;
    root.setAttribute('aria-busy', 'true');
    try {
      const d = await api('list', Object.assign({ view: cfg.view }, state));
      stats.replaceChildren();
      Object.entries({
        online: 'Çevrimiçi',
        carts: 'Sepetler',
        abandoned: 'Terk edilmiş',
        converted: 'Sipariş oluştu',
      }).forEach(([key, label]) => {
        append(
          stats,
          append(
            el('div', null, 'vst-status__card'),
            el('span', label, 'vst-status__label'),
            el(
              'strong',
              String((d.stats && d.stats[key]) || 0),
              'vst-live-stat',
            ),
          ),
        );
      });
      body.replaceChildren();
      (d.rows || []).forEach((row) => {
        const r = el('tr');
        const page = append(
          el('td'),
          el('strong', row.page_title || '—'),
          el('small', row.page_path || '', 'vst-live-path'),
        );
        append(
          r,
          append(el('td'), el('span', row.visitor || 'Anonim ziyaretçi'), ...(row.is_admin ? [el('span','Yönetici','vst-live-admin-badge')] : [])),
          page,
          el('td', devices[row.device] || '—'),
          el(
            'td',
            row.cart_count + ' ürün · ' + money(row.cart_total, row.currency),
          ),
          append(
            el('td'),
            el(
              'span',
              labels[row.status] || row.status,
              'vst-live-badge vst-live-' + row.status,
            ),
          ),
          el('td', date(row.last_seen)),
          append(
            el('td'),
            button('İncele', (e) => openDetail(row.id, e.currentTarget)),
          ),
        );
        body.appendChild(r);
      });
      if (!d.rows || !d.rows.length) {
        const td = el('td', 'Bu filtrelere uygun oturum bulunamadı.');
        td.colSpan = 7;
        body.appendChild(append(el('tr'), td));
      }
      state.page = Number(d.page) || 1;
      pager.replaceChildren();
      const prev = button('← Önceki', () => {
          state.page--;
          load();
        }),
        next = button('Sonraki →', () => {
          state.page++;
          load();
        });
      prev.disabled = state.page <= 1;
      next.disabled = state.page >= Number(d.pages || 1);
      append(
        pager,
        el(
          'span',
          (d.total || 0) +
            ' oturum · Sayfa ' +
            state.page +
            ' / ' +
            Math.max(1, d.pages || 1),
        ),
        prev,
        next,
      );
      live.textContent =
        'Son güncelleme: ' +
        new Date().toLocaleTimeString('tr-TR') +
        ' · 15 saniyede bir yenilenir.';
    } catch (err) {
      notice.textContent = err.message;
    } finally {
      loading = false;
      root.removeAttribute('aria-busy');
      if (reloadRequested) {
        reloadRequested = false;
        load();
      }
    }
  }
  function closeDialog() {
    if (modal) modal.close();
  }
  async function openDetail(id, trigger) {
    const ticket = ++generation;
    const dialog = el('dialog', null, 'vst-live-dialog');
    modal = dialog;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const title = el('h2', 'Oturum ayrıntıları');
    title.id = 'vst-live-detail-title';
    dialog.setAttribute('aria-labelledby', title.id);
    const content = el('div', 'Yükleniyor…');
    append(
      dialog,
      append(el('header'), title, button('Kapat', closeDialog)),
      content,
    );
    document.body.appendChild(dialog);
    dialog.addEventListener(
      'close',
      () => {
        generation++;
        if (dialog.vstMediaFrame) dialog.vstMediaFrame.close();
        modal = null;
        dialog.remove();
        document.body.style.overflow = oldOverflow;
        trigger.focus();
        load();
      },
      { once: true },
    );
    let outsideDown = false;
    const outside = e => {
      if (e.target !== dialog) return false;
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', e => { outsideDown = outside(e); });
    dialog.addEventListener('pointercancel', () => { outsideDown = false; });
    dialog.addEventListener('click', e => {
      if (outsideDown && outside(e) && !dialog.vstMediaFrame) dialog.close();
      outsideDown = false;
    });
    dialog.addEventListener('cancel', e => {
      if (dialog.vstMediaFrame) { e.preventDefault(); dialog.vstMediaFrame.close(); }
    });
    dialog.showModal();
    try {
      const d = await api('detail', { id });
      if (ticket !== generation) return;
      content.replaceChildren();
      const s = d.session;
      append(
        content,
        el(
          'p',
          (s.visitor || 'Anonim ziyaretçi') + (s.is_admin ? ' · Yönetici' : '') +
            ' · ' +
            (labels[s.status] || s.status) +
            ' · ' +
            (devices[s.device] || '—'),
        ),
        el(
          'p',
          'Başlangıç: ' +
            date(s.started_at) +
            ' · Son görülme: ' +
            date(s.last_seen),
          'vst-live-muted',
        ),
        el('p', (s.page_title || '') + ' ' + (s.page_path || '')),
      );
      const grid = el('div', null, 'vst-live-detail-panels'),
        left = el('section'),
        right = el('section');
      append(left, el('h3', 'Sepet içeriği'));
      const items = el('table', null, 'widefat striped');
      const ih = el('tr');
      ['Ürün / SKU', 'Adet', 'Tutar'].forEach((t) =>
        ih.appendChild(el('th', t)),
      );
      items.appendChild(append(el('thead'), ih));
      const ib = el('tbody');
      (d.cart.items || []).forEach((item) =>
        append(
          ib,
          append(
            el('tr'),
            append(
              el('td'),
              el('strong', item.name),
              el('small', item.sku || '', 'vst-live-path'),
            ),
            el('td', item.quantity),
            el('td', money(item.total, d.cart.currency)),
          ),
        ),
      );
      items.appendChild(ib);
      append(
        left,
        items,
        el('p', 'Toplam: ' + money(d.cart.total, d.cart.currency)),
        el('p', 'Kuponlar: ' + ((d.cart.coupons || []).join(', ') || 'Yok')),
        el('h3', 'Ziyaret geçmişi'),
      );
      const history = el('ol', null, 'vst-live-history');
      (d.events || []).forEach((ev) =>
        append(
          history,
          append(
            el('li'),
            el('time', date(ev.at)),
            el('span', ev.message || ev.type),
          ),
        ),
      );
      if (!d.events.length)
        history.appendChild(el('li', 'Henüz etkinlik yok.'));
      left.appendChild(history);
      append(right, el('h3', 'Oturuma özel teklif'));
      offerForm(right, id, d);
      append(right, el('h3', 'Teklif geçmişi'));
      (d.offers || []).forEach((offer) => {
        const card = el('div', null, 'vst-live-offer-record');
        append(
          card,
          el('strong', offer.title),
          el('p', offer.message),
          el(
            'p',
            offer.coupon_code + ' · ' + (labels[offer.status] || offer.status),
          ),
          el('small', date(offer.created_at) + ' → ' + date(offer.expires_at)),
        );
        if (['queued', 'viewed'].includes(offer.status))
          card.appendChild(
            button('Teklifi geri çek', async (e) => {
              const revoke = e.currentTarget;
              revoke.disabled = true;
              try {
                await api('revoke', { offer_id: offer.id });
                card.replaceChildren(el('p', 'Teklif geri çekildi.'));
              } catch (err) {
                card.appendChild(el('p', err.message));
                revoke.disabled = false;
              }
            }),
          );
        right.appendChild(card);
      });
      const tablist = el('div', null, 'vst-live-detail-tabs');
      tablist.setAttribute('role', 'tablist');
      tablist.setAttribute('aria-label', 'Oturum ayrıntıları bölümleri');
      const panels = [left, right], tabButtons = [];
      const activate = index => {
        panels.forEach((panel, i) => {
          panel.hidden = i !== index;
          tabButtons[i].setAttribute('aria-selected', i === index ? 'true' : 'false');
          tabButtons[i].tabIndex = i === index ? 0 : -1;
        });
      };
      ['Oturum ve Sepet', 'Özel Teklif'].forEach((label, i) => {
        const tab = button(label, () => activate(i));
        tab.id = 'vst-detail-tab-' + i; tab.setAttribute('role', 'tab');
        panels[i].id = 'vst-detail-panel-' + i;
        panels[i].setAttribute('role', 'tabpanel');
        panels[i].setAttribute('aria-labelledby', tab.id);
        tab.setAttribute('aria-controls', panels[i].id);
        tab.addEventListener('keydown', e => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
          e.preventDefault(); const next = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : 1 - i;
          activate(next); tabButtons[next].focus();
        });
        tabButtons.push(tab); tablist.appendChild(tab);
      });
      activate(0);
      append(grid, left, right);
      append(content, tablist, grid);
    } catch (err) {
      content.textContent = err.message;
    }
  }
  function offerForm(parent, id, d) {
    const f = el('form', null, 'vst-live-offer-form'),
      title = input('text', 'Sepetinize özel bir fırsat'),
      message = el('textarea'),
      coupon = input('text'),
      minutes = input('number', 10),
      feedback = el('p');
    feedback.setAttribute('role', 'status');
    title.required = true;
    title.maxLength = 120;
    message.maxLength = 600;
    message.rows = 3;
    coupon.required = true;
    minutes.min = 1;
    minutes.max = 60;
    minutes.required = true;
    let discountLabel = 'Özel teklif',
      couponSequence = 0,
      couponTimer;
    const design = designEditor(settings.design, () => ({
      title: title.value,
      message: message.value,
      coupon_code: coupon.value,
      discount_label: discountLabel,
    }));
    const couponStatus = el(
      'p',
      'İndirim vurgusu gerçek kupon doğrulandıktan sonra görünür.',
      'vst-live-muted',
    );
    couponStatus.setAttribute('role', 'status');
    [title, message].forEach((n) =>
      n.addEventListener('input', design.refresh),
    );
    coupon.addEventListener('input', () => {
      const seq = ++couponSequence;
      clearTimeout(couponTimer);
      discountLabel = 'Özel teklif';
      design.refresh();
      couponStatus.textContent = coupon.value
        ? 'Kupon kontrol ediliyor…'
        : 'Mevcut bir WooCommerce kuponu girin.';
      if (!coupon.value) return;
      couponTimer = setTimeout(async () => {
        try {
          const result = await api('coupon_preview', {
            coupon_code: coupon.value,
          });
          if (seq !== couponSequence) return;
          discountLabel = result.discount_label || 'Özel teklif';
          couponStatus.textContent = 'Kupon vurgusu: ' + discountLabel;
          design.refresh();
        } catch (err) {
          if (seq === couponSequence) couponStatus.textContent = err.message;
        }
      }, 400);
    });
    const chooser = el('details', null, 'vst-live-coupon-tools');
    chooser.appendChild(el('summary','Kupon seç veya hızlı oluştur'));
    const search = input('search'), results = el('div'), listStatus = el('p'),
      previous = button('Önceki',()=>fetchCoupons(couponPage-1)),
      next = button('Sonraki',()=>fetchCoupons(couponPage+1));
    search.placeholder='Kupon kodunda ara';
    let couponPage=1, listSequence=0, searchTimer;
    const selectCoupon = (row) => {
      coupon.value=row.code;
      coupon.dispatchEvent(new Event('input', {bubbles:true}));
      chooser.open=false;
    };
    async function fetchCoupons(page=1) {
      const seq=++listSequence;
      listStatus.textContent='Kuponlar yükleniyor…'; previous.disabled=true; next.disabled=true;
      try {
        const data=await api('coupon_list',{search:search.value,page});
        if (seq!==listSequence || !f.isConnected) return;
        couponPage=data.page; results.replaceChildren();
        for (const row of data.rows) {
          const pick=button(row.code+' · '+row.discount_label+(row.available?'':' · Süresi veya limiti dolmuş'),()=>selectCoupon(row));
          pick.disabled=!row.available; results.appendChild(pick);
        }
        listStatus.textContent=data.rows.length ? 'Sayfa '+data.page+' / '+data.pages : 'Eşleşen kupon bulunamadı.';
        previous.disabled=data.page<=1; next.disabled=data.page>=data.pages;
      } catch(err) { if(seq===listSequence) listStatus.textContent=err.message; }
    }
    search.addEventListener('keydown',(e)=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(searchTimer);fetchCoupons(1);}});
    search.addEventListener('input',()=>{++listSequence; clearTimeout(searchTimer);searchTimer=setTimeout(()=>fetchCoupons(1),300);});
    chooser.addEventListener('toggle',()=>{if(chooser.open) fetchCoupons(1);});
    append(chooser,field('Kupon ara',search),results,listStatus,append(el('div'),previous,next));
    const createBox=el('details'), createStatus=el('p');
    createStatus.setAttribute('role','status'); createBox.appendChild(el('summary','Hızlı kupon oluştur'));
    const code=input('text'), amount=input('text','10'),
      kind=el('select'), duration=input('number','30'), uses=input('number','1'), minimum=input('text','0');
    const requestId=window.crypto.randomUUID ? window.crypto.randomUUID() : Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-vst';
    code.value='VST-'+requestId.replace(/-/g,'').slice(0,12).toUpperCase(); code.maxLength=100;
    amount.inputMode='decimal'; minimum.inputMode='decimal';
    [['percent','Yüzde indirim'],['fixed_cart','Sabit sepet indirimi'],['fixed_product','Ürün başına sabit indirim']].forEach(([value,label])=>{const o=el('option',label);o.value=value;kind.appendChild(o);});
    duration.min=1;duration.max=43200;uses.min=1;uses.max=10000;
    const create=button('Kuponu oluştur ve seç',async()=>{
      create.disabled=true; createStatus.textContent='Kupon oluşturuluyor…';
      try {
        const row=await api('coupon_create',{code:code.value,discount_type:kind.value,amount:amount.value,minutes:duration.value,usage_limit:uses.value,minimum_amount:minimum.value,request_id:requestId});
        selectCoupon(row); createStatus.textContent='Kupon oluşturuldu ve seçildi. Teklif henüz gönderilmedi.';
        create.textContent='Kupon oluşturuldu';
      } catch(err) { createStatus.textContent=err.message;create.disabled=false; }
    });
    append(createBox,el('p','Yeni kupon tüm uygun ürünlerde geçerlidir; başka kuponlarla birleşmez ve kişi başı bir kez kullanılabilir. Site kuponudur, yalnız bu oturuma bağlı değildir. Daha ayrıntılı kısıtlar WooCommerce kupon düzenleyicisinden yönetilir.'),
      field('Yeni kupon kodu',code),field('İndirim türü',kind),field('İndirim tutarı / yüzdesi',amount),
      field('Kupon süresi (dakika)',duration),field('Toplam kullanım limiti',uses),field('Minimum sepet tutarı',minimum),create,createStatus);
    chooser.appendChild(createBox);
    const send = el(
      'button',
      'Önizlemedeki teklifi gönder',
      'button button-primary',
    );
    send.type = 'submit';
    const pending = (d.offers || []).some((o) =>
      ['queued', 'viewed'].includes(o.status),
    );
    send.disabled =
      pending ||
      !d.cart.items.length ||
      d.session.status === 'converted' ||
      Date.now() / 1000 - Number(d.session.last_seen) > 120;
    append(
      f,
      field('Başlık', title),
      field('Mesaj', message),
      field('Mevcut WooCommerce kuponu', coupon),
      chooser,
      couponStatus,
      field('Geçerlilik (dakika)', minutes),
      design.element,
      send,
      feedback,
    );
    if (send.disabled)
      feedback.textContent =
        'Teklif için son 2 dakikada aktif, dolu sepetli ve bekleyen teklifi olmayan bir oturum gerekir.';
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      send.disabled = true;
      feedback.textContent = 'Gönderiliyor…';
      try {
        await api('offer', {
          id,
          title: title.value,
          message: message.value,
          coupon_code: coupon.value,
          minutes: minutes.value,
          design: JSON.stringify(design.value()),
        });
        feedback.textContent =
          'Teklif gönderildi. Ziyaretçinin bir sonraki bağlantısında gösterilecek.';
      } catch (err) {
        feedback.textContent = err.message;
        send.disabled = false;
      }
    });
    parent.appendChild(f);
  }
  load();
  setInterval(() => {
    if (!document.hidden && !modal && !form.contains(document.activeElement))
      load();
  }, 15000);
})();
