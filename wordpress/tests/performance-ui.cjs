const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const script = fs.readFileSync(require('node:path').resolve(__dirname, '../velocity-storefront/assets/performance.js'), 'utf8');
const settle = () => new Promise(r => setTimeout(r, 5));
const data = (rows = []) => ({ rows, total: rows.length, page: 1, pages: 1, summary: {}, started_at: '2026-10-01' });
const response = d => ({ ok: true, json: async () => ({ success: true, data: d }) });
function setup(t, fetch) { const dom = new JSDOM('<div id="vst-performance-root"></div>', { url: 'https://shop.test/wp-admin/admin.php', runScripts: 'outside-only' }); t.after(() => dom.window.close()); const w = dom.window; w.VSTPerformance = { url: '/ajax', nonce: 'nonce', today: '2026-10-01' }; w.fetch = fetch; w.eval(script); return w; }
function button(w, text) { return [...w.document.querySelectorAll('button')].find(b => b.textContent === text); }
function submit(w) { w.document.querySelector('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); }
test('report filters use site dates and exclude administrators by default; date range validated', async t => {
  const calls = []; const w = setup(t, async (_, req) => { calls.push(Object.fromEntries(req.body)); assert.equal(req.credentials, 'same-origin'); return response(data()); }); await settle();
  assert.equal(calls[0].include_admin, '0'); assert.equal(calls[0].op, 'performance');
  const period = w.document.querySelector('select'); period.value = 'week'; period.dispatchEvent(new w.Event('change'));
  w.document.querySelector('[type=checkbox]').checked = true; w.document.querySelector('[type=search]').value = 'Kalem'; submit(w); await settle();
  assert.equal(calls[1].from, '2026-09-25'); assert.equal(calls[1].to, '2026-10-01'); assert.equal(calls[1].include_admin, '1'); assert.equal(calls[1].search, 'Kalem');
  w.document.querySelector('[type=date]').value = '2024-01-01'; submit(w); await settle(); assert.equal(calls.length, 2); assert.match(w.document.querySelector('[role=status]').textContent, /366 gün/);
});
test('untrusted names stay text and javascript links/images never render', async t => {
  const w = setup(t, async () => response(data([{ label: '<img src=x onerror=alert(1)>', sku: '<script>bad</script>', url: 'javascript:alert(1)', image: 'javascript:alert(1)', currency: 'TRY', views: 20, cart_rate: 5 }]))); await settle();
  const box = w.document.querySelector('.vst-perf-product'); assert.equal(box.querySelector('a'), null); assert.equal(box.querySelector('img'), null); assert.match(box.textContent, /<img/); assert.match(w.document.querySelector('table').textContent, /%5/);
});
test('valid product links open separately, sorting and pagination are server-side', async t => {
  const calls = []; const w = setup(t, async (_, req) => { calls.push(Object.fromEntries(req.body)); return response({ ...data([{ label: 'Kalem', url: '/product/kalem', sku: '123' }]), total: 30, pages: 2, page: Number(req.body.get('page')) }); }); await settle();
  assert.equal(w.document.querySelector('.vst-perf-name').target, '_blank'); assert.match(w.document.querySelector('.vst-perf-name').rel, /noopener/);
  button(w, 'Görüntüleme ↓').click(); await settle(); assert.equal(calls.at(-1).direction, 'asc');
  button(w, 'Sonraki').click(); await settle(); assert.equal(calls.at(-1).page, '2'); assert.equal(button(w, 'Sonraki').disabled, true);
});
test('newer tab request wins over delayed old response', async t => {
  let release; const w = setup(t, (_, req) => req.body.get('tab') === 'products' ? new Promise(r => { release = () => r(response(data([{ label: 'STALE' }]))); }) : Promise.resolve(response(data([{ label: 'vst10', sent: 2 }]))));
  button(w, 'Kupon dönüşümleri').click(); await settle(); release(); await settle();
  assert.match(w.document.querySelector('table').textContent, /vst10/); assert.doesNotMatch(w.document.body.textContent, /STALE/); assert.match(w.document.body.textContent, /kupon gelirlerini toplamayın/);
});
test('error supports retry and opportunities explain insufficient evidence', async t => {
  let fail = true; const w = setup(t, async () => { if (fail) throw new Error('Geçici bağlantı hatası'); return response(data()); }); await settle(); assert.match(w.document.querySelector('[role=status]').textContent, /Geçici/);
  fail = false; button(w, 'Tekrar dene').click(); await settle(); button(w, 'Fırsatlar').click(); await settle();
  assert.match(w.document.body.textContent, /Henüz inceleme önerisi yok/); assert.match(w.document.body.textContent, /gerçek terk edilmiş sepet sayısı değildir/); assert.equal(w.document.querySelector('[aria-busy=true]'), null);
});
test('Unix start dates are readable; abandonment metrics and sorting are explicit', async t => {
  const calls = []; const w = setup(t, async (_, req) => { calls.push(Object.fromEntries(req.body)); return response({ ...data([{ label: 'Kalem', abandoned_carts: 3, abandon_rate: 60 }]), started_at: 1790856000 }); }); await settle();
  assert.doesNotMatch(w.document.body.textContent, /1790856000/); assert.match(w.document.body.textContent, /Ölçüm başlangıcı: \d{2}\.\d{2}\.2026/);
  assert.match(w.document.querySelector('table').textContent, /%60/); assert.match(w.document.body.textContent, /Ürün × günlük tekil toplamı/);
  button(w, 'Terk edilen sepet').click(); await settle(); assert.equal(calls.at(-1).sort, 'abandoned_carts');
  button(w, 'Terk oranı').click(); await settle(); assert.equal(calls.at(-1).sort, 'abandon_rate');
  button(w, 'Fırsatlar').click(); await settle(); assert.match(w.document.body.textContent, /en az %50 terk oranı/); assert.match(w.document.body.textContent, /en fazla %20 sipariş/);
});
test('coupon summary uses offer funnel metrics instead of unrelated product counters', async t => {
  const w = setup(t, async () => response({ ...data(), summary: { sent: 8, viewed: 6, applied: 3, orders: 2, views: 100 } })); await settle();
  button(w, 'Kupon dönüşümleri').click(); await settle();
  const cards = [...w.document.querySelectorAll('.vst-perf-stat')].map(n => n.textContent);
  assert.deepEqual(cards, ['Gönderilen8', 'Görülen6', 'Uygulanan3', 'Net sipariş2']);
});
test('purchase funnel renders ordered steps, losses and no unrelated search or paging', async t => {
  const calls=[];const w=setup(t,async(_,req)=>{calls.push(Object.fromEntries(req.body));return response(req.body.get('tab')==='funnel'?{steps:[{label:'Ürün görüntüledi',count:10,rate:null,lost:null,overall:100},{label:'Sepete ekledi',count:4,rate:40,lost:6,overall:40},{label:'Ödeme adımına geçti',count:2,rate:50,lost:2,overall:20},{label:'Satışa dönüştü',count:1,rate:50,lost:1,overall:10}],notes:['Sıralı günlük oturumlar.'],started_at:1790812800}:data());});await settle();
  assert.ok(button(w,'Satın Alma Hunisi'));button(w,'Satın Alma Hunisi').click();await settle();
  assert.equal(calls.at(-1).tab,'funnel');assert.equal(w.document.querySelectorAll('.vst-funnel-step').length,4);
  assert.match(w.document.body.textContent,/6 oturum sonraki adıma geçmedi/);assert.match(w.document.body.textContent,/%40/);
  assert.equal(w.document.querySelector('[type=search]').closest('label').hidden,true);assert.equal(w.document.querySelector('.vst-perf-paging').textContent,'');
  button(w,'Ürünler').click();await settle();assert.equal(w.document.querySelector('[type=search]').closest('label').hidden,false);
});
