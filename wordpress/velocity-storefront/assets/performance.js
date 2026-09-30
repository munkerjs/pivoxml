(function () {
  'use strict';
  const cfg = window.VSTPerformance, root = document.getElementById('vst-performance-root');
  if (!cfg || !root) return;
  const tabs = { products: 'Ürünler', sources: 'Trafik kaynakları', coupons: 'Kupon dönüşümleri', opportunities: 'Fırsatlar', funnel: 'Satın Alma Hunisi' };
  const state = { tab: 'products', from: cfg.today, to: cfg.today, include_admin: '0', search: '', sort: 'views', direction: 'desc', page: 1 };
  let generation = 0;
  function el(tag, text, cls) { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; }
  function add(parent, ...children) { children.forEach(n => parent.appendChild(n)); return parent; }
  function btn(text, handler) { const n = el('button', text, 'button'); n.type = 'button'; n.addEventListener('click', handler); return n; }
  function field(label, input) { return add(el('label', null, 'vst-perf-field'), el('span', label), input); }
  function input(type, value) { const n = el('input'); n.type = type; n.value = value; return n; }
  function dateOffset(days) { const d = new Date(cfg.today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
  function num(n) { return Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 }); }
  function money(n, currency) { try { return Number(n || 0).toLocaleString('tr-TR', { style: 'currency', currency }); } catch (_) { return num(n) + ' ' + (currency || ''); } }
  function safeUrl(value) { try { const u = new URL(value, location.href); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch (_) { return ''; } }
  root.replaceChildren(); root.classList.add('vst-perf');
  add(root, el('h1', 'Ürün Performansı'), el('p', 'Ürün ilgisini, sepet hareketlerini ve satışa dönüşümü birlikte izleyin.', 'vst-lede'));
  const nav = el('nav', null, 'vst-perf-tabs'); nav.setAttribute('aria-label', 'Performans raporları');
  const tabButtons = {};
  Object.entries(tabs).forEach(([key, label]) => { const b = btn(label, () => { state.tab = key; state.page = 1; state.sort = key === 'coupons' ? 'sent' : 'views'; state.direction = 'desc'; load(); }); tabButtons[key] = b; nav.appendChild(b); });
  root.appendChild(nav);
  const form = el('form', null, 'vst-perf-filters'), period = el('select');
  Object.entries({ today: 'Bugün', yesterday: 'Dün', week: 'Son 7 gün', month: 'Son 30 gün', custom: 'Özel tarih' }).forEach(([key, text]) => { const o = el('option', text); o.value = key; period.appendChild(o); });
  const from = input('date', state.from), to = input('date', state.to), search = input('search', '');
  from.required = to.required = true; from.max = to.max = cfg.today; search.placeholder = 'Ürün adı, SKU, kaynak veya kupon';
  const admin = input('checkbox', '1'), apply = el('button', 'Uygula', 'button button-primary'); apply.type = 'submit';
  period.addEventListener('change', () => { if (period.value === 'custom') { from.focus(); return; } const offset = { today: 0, yesterday: -1, week: -6, month: -29 }[period.value]; from.value = dateOffset(offset); to.value = period.value === 'yesterday' ? from.value : cfg.today; });
  [from, to].forEach(i => i.addEventListener('change', () => { period.value = 'custom'; }));
  add(form, field('Dönem', period), field('Başlangıç', from), field('Bitiş', to), field('Ara', search), add(el('label', null, 'vst-perf-admin'), admin, el('span', 'Yönetici ziyaretlerini dahil et')), apply);
  const status = el('p', '', 'vst-perf-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  form.addEventListener('submit', e => { e.preventDefault(); const days = (Date.parse(to.value) - Date.parse(from.value)) / 86400000; if (!Number.isFinite(days) || days < 0 || days > 365 || to.value > cfg.today) { status.textContent = 'Geçerli bir tarih aralığı seçin (en fazla 366 gün, bugüne kadar).'; return; } Object.assign(state, { from: from.value, to: to.value, search: search.value.trim(), include_admin: admin.checked ? '1' : '0', page: 1 }); load(); });
  const summary = el('div', null, 'vst-perf-summary'), notes = el('div', null, 'vst-perf-notes'), tableArea = el('div', null, 'vst-perf-table-wrap'), paging = el('div', null, 'vst-perf-paging');
  tableArea.tabIndex = 0; tableArea.setAttribute('aria-label', 'Performans tablosu; yatay kaydırılabilir');
  add(root, form, status, summary, notes, tableArea, paging);
  function columns() {
    const base = [['label', state.tab === 'sources' ? 'Kaynak' : state.tab === 'coupons' ? 'Kupon' : 'Ürün']];
    if (state.tab === 'coupons') return base.concat([['sent', 'Gönderilen'], ['viewed', 'Görülen'], ['applied', 'Uygulanan'], ['orders', 'Net sipariş'], ['revenue', 'İlişkili net satış'], ['discount', 'Kupon indirimi']]);
    const metrics = [['views', 'Görüntüleme'], ['visitors', 'Günlük tekil oturum'], ['adds', 'Sepete ekleme işlemi'], ['added_qty', 'Eklenen adet'], ['carts', 'Tekil sepet'], ['abandoned_carts', 'Terk edilen sepet'], ['abandon_rate', 'Terk oranı'], ['cart_rate', 'Sepete ekleme oranı'], ['removes', 'Çıkarma işlemi'], ['removed_qty', 'Çıkarılan adet'], ['orders', 'Net sipariş'], ['units', 'Net satılan adet'], ['order_rate', 'Sepet → sipariş'], ['revenue', 'Net satış']];
    if (state.tab === 'opportunities') return base.concat([['opportunity', 'İnceleme önerisi'], ['reason', 'Gözlenen durum']], metrics);
    return base.concat(state.tab === 'products' ? [['price', 'Güncel fiyat'], ['stock', 'Güncel stok']] : [], metrics);
  }
  const sortable = new Set(['views', 'visitors', 'adds', 'carts', 'orders', 'revenue', 'cart_rate', 'order_rate', 'removed_qty', 'abandoned_carts', 'abandon_rate', 'sent', 'viewed', 'applied']);
  function productCell(row) {
    const box = el('div', null, 'vst-perf-product');
    if (row.image && safeUrl(row.image)) { const img = el('img'); img.src = safeUrl(row.image); img.alt = ''; img.loading = 'lazy'; box.appendChild(img); }
    const text = el('div'), href = safeUrl(row.url), name = el(href ? 'a' : 'span', row.label || 'Silinmiş ürün', 'vst-perf-name'); name.title = row.label || '';
    if (href) { name.href = href; name.target = '_blank'; name.rel = 'noopener noreferrer'; }
    add(text, name, el('small', 'SKU: ' + (row.sku || '—'))); box.appendChild(text); return box;
  }
  function renderFunnel(data) {
    const steps = data.steps || [];
    const started = new Date(Number(data.started_at) * 1000);
    notes.appendChild(el('p', 'Sıralı günlük oturumlar · Ölçüm başlangıcı: ' + (data.started_label || (Number.isNaN(started.getTime()) ? '—' : started.toLocaleDateString('tr-TR')))));
    const list = el('ol', null, 'vst-funnel');
    steps.forEach((step, i) => {
      const item = el('li', null, 'vst-funnel-step');
      add(item, el('h2', (i + 1) + '. ' + step.label), el('strong', num(step.count) + ' oturum'));
      const track = el('div', null, 'vst-funnel-track'), bar = el('div', null, 'vst-funnel-bar');
      bar.style.width = Math.max(0, Math.min(100, Number(step.overall) || 0)) + '%'; track.setAttribute('aria-hidden', 'true'); track.appendChild(bar); item.appendChild(track);
      if (i) add(item, el('p', step.rate == null ? 'Önceki adımda veri yok' : 'Önceki adımdan dönüşüm: %' + num(step.rate)), el('small', num(step.lost) + ' oturum sonraki adıma geçmedi'));
      else item.appendChild(el('p', 'Ürün görüntüleyen günlük oturumlar'));
      list.appendChild(item);
    });
    tableArea.appendChild(list);
    const final = steps[steps.length - 1];
    summary.appendChild(add(el('div', null, 'vst-perf-stat'), el('span', 'Ürün → satış dönüşümü'), el('strong', final && final.overall != null ? '%' + num(final.overall) : '—')));
    if (!steps.length || !steps[0].count) tableArea.appendChild(el('p', 'Bu dönemde ölçülen ürün hunisi yok. Canlı takip açıkken yeni ziyaretler geldikçe oluşur.', 'vst-perf-empty'));
    const details = add(el('details'), el('summary', 'Huni nasıl hesaplanır?'));
    (data.notes || []).forEach(n => details.appendChild(el('p', String(n)))); notes.appendChild(details);
  }
  function render(data) {
    summary.replaceChildren(); notes.replaceChildren(); tableArea.replaceChildren(); paging.replaceChildren();
    if (state.tab === 'funnel') { renderFunnel(data); return; }
    Object.entries(state.tab === 'coupons' ? { sent: 'Gönderilen', viewed: 'Görülen', applied: 'Uygulanan', orders: 'Net sipariş' } : { views: 'Görüntüleme', visitors: (state.tab === 'products' || state.tab === 'opportunities' ? 'Ürün × günlük tekil toplamı' : 'Günlük tekil oturum toplamı'), adds: 'Sepete ekleme', carts: 'Tekil sepet', orders: 'Net sipariş' }).forEach(([key, label]) => { summary.appendChild(add(el('div', null, 'vst-perf-stat'), el('span', label), el('strong', num((data.summary || {})[key])))); });
    const explanations = [
      'Tekiller, seçilen dönemdeki günlük tekil oturumların toplamıdır; farklı günlerde gelen aynı kişi tekrar sayılabilir. Ürün raporunun özetindeki tekil toplam, ürün başına günlük tekillerin toplamıdır; mağazanın tekil ziyaretçi sayısı değildir.',
      'Terk edilen sepet: en az 30 dakika hareketsiz kalan, siparişe dönüşmemiş dolu sepet. WP-Cron yaklaşık 5 dakikalık aralıklarla kontrol eder; ziyaretçinin geri dönmesi veya sipariş oluşturması sayımı geri alır. Terk oranı günlük tekil sepetlere göre hesaplanır.',
      'Net satışlar vergi ve kargo hariç ürün tutarıdır. İptal ve tam iadeler çıkarılır; kısmi iadeler düşülür. Farklı para birimleri ayrı satırlarda gösterilir.',
    ];
    if (state.tab === 'sources') explanations.push('Kaynak, takip edilen oturumun ilk temas kaynağıdır. Bu rapor bir reklam platformunun dönüşüm raporuyla birebir eşleşmeyebilir.');
    if (state.tab === 'coupons') explanations.push('Yalnız Velocity üzerinden gönderilen teklifler gösterilir. Sipariş, uygulanmış teklifin kuponunu içermelidir. Bir sipariş birden fazla kuponla ilişkili olabilir; kupon gelirlerini toplamayın.');
    if (state.tab === 'opportunities') explanations.push('İnceleme önerileri: en az 20 görüntüleme ve en fazla %5 sepete ekleme; en az 5 günlük tekil sepet ve en az %50 terk oranı; ayrıca en az 5 tekil sepet ve en fazla %20 sipariş/sepet oranı; stoksuz üründe en az 5 görüntüleme. “Sepet var, sipariş az” gerçek terk edilmiş sepet sayısı değildir.');
    if (data.started_at) { const started = new Date(typeof data.started_at === 'number' || /^\d+$/.test(String(data.started_at)) ? Number(data.started_at) * 1000 : data.started_at); explanations.push('Ölçüm başlangıcı: ' + (Number.isNaN(started.getTime()) ? 'Tarih bilinmiyor' : started.toLocaleDateString('tr-TR')) + '. Önceki ziyaretler geriye dönük oluşturulmaz.'); }
    else explanations.push('Ölçüm henüz başlamadı. Canlı takip açıkken oluşan yeni hareketler rapora yansır.');
    (data.notes || []).forEach(n => explanations.push(String(n)));
    const details = el('details'); add(details, el('summary', 'Bu rapordaki değerler nasıl hesaplanır?')); explanations.forEach(t => details.appendChild(el('p', t))); notes.appendChild(details);
    if (!(data.rows || []).length) { tableArea.appendChild(add(el('div', null, 'vst-perf-empty'), el('h2', state.tab === 'opportunities' ? 'Henüz inceleme önerisi yok' : 'Bu aralıkta kayıt bulunamadı'), el('p', state.tab === 'opportunities' ? 'Ürünler henüz belirtilen eşiklere ulaşmamış olabilir. Daha geniş bir tarih aralığı deneyin.' : 'Tarih aralığını veya aramayı değiştirin. Canlı takip açıkken yeni hareketler geldikçe bu rapor oluşur.'))); }
    else {
      const table = el('table', null, 'widefat striped'), head = el('thead'), hr = el('tr'), body = el('tbody'), cols = columns();
      cols.forEach(([key, label]) => { const th = el('th'); th.scope = 'col'; if (sortable.has(key)) { th.setAttribute('aria-sort', state.sort === key ? (state.direction === 'asc' ? 'ascending' : 'descending') : 'none'); const b = btn(label + (state.sort === key ? (state.direction === 'asc' ? ' ↑' : ' ↓') : ''), () => { state.direction = state.sort === key && state.direction === 'desc' ? 'asc' : 'desc'; state.sort = key; state.page = 1; load(); }); th.appendChild(b); } else th.textContent = label; hr.appendChild(th); }); head.appendChild(hr);
      data.rows.forEach(row => { const tr = el('tr'); cols.forEach(([key]) => { const td = el('td'); if (key === 'label') { if (state.tab === 'products' || state.tab === 'opportunities') td.appendChild(productCell(row)); else td.textContent = row.label || row.key || '—'; if (row.currency) td.appendChild(el('small', row.currency, 'vst-perf-currency')); } else if (['price', 'stock', 'opportunity', 'reason'].includes(key)) { td.textContent = row[key] == null ? '—' : String(row[key]); if (key === 'reason') td.className = 'vst-perf-reason'; } else if (key === 'revenue' || key === 'discount') td.textContent = money(row[key], row.currency); else if (key.endsWith('_rate')) td.textContent = '%' + num(row[key]); else td.textContent = num(row[key]); tr.appendChild(td); }); body.appendChild(tr); }); add(table, head, body); tableArea.appendChild(table);
    }
    const page = Number(data.page || 1), pages = Math.max(1, Number(data.pages || 1));
    const prev = btn('Önceki', () => { state.page = page - 1; load(); }), next = btn('Sonraki', () => { state.page = page + 1; load(); }); prev.disabled = page <= 1; next.disabled = page >= pages;
    add(paging, el('span', num(data.total) + ' kayıt · Sayfa ' + page + ' / ' + pages), prev, next);
  }
  async function load() {
    search.closest('label').hidden = state.tab === 'funnel';
    tableArea.setAttribute('aria-label', state.tab === 'funnel' ? 'Satın alma hunisi' : 'Performans tablosu; yatay kaydırılabilir');
    const request = ++generation; status.textContent = 'Veriler yükleniyor…'; root.setAttribute('aria-busy', 'true');
    Object.entries(tabButtons).forEach(([key, b]) => { b.classList.toggle('is-active', state.tab === key); b.setAttribute('aria-current', state.tab === key ? 'page' : 'false'); });
    // Do not show the previous tab's figures beneath a new tab while awaiting its response.
    summary.replaceChildren(); tableArea.replaceChildren(); paging.replaceChildren(); notes.replaceChildren();
    try {
      const body = new URLSearchParams({ action: 'vst_live_admin', nonce: cfg.nonce, op: 'performance', ...state });
      const response = await fetch(cfg.url, { method: 'POST', credentials: 'same-origin', body }); const payload = await response.json();
      if (request !== generation) return;
      if (!response.ok || !payload.success) throw new Error(typeof payload.data === 'string' ? payload.data : (payload.data && payload.data.message) || 'Rapor yüklenemedi.');
      render(payload.data); status.textContent = '';
    } catch (e) { if (request !== generation) return; status.textContent = e.message || 'Bağlantı kurulamadı.'; status.appendChild(btn('Tekrar dene', load)); }
    finally { if (request === generation) root.removeAttribute('aria-busy'); }
  }
  load();
})();
