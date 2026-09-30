/** Run from the repository: node --test wordpress/tests/live-shopping-ui.cjs */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const assets = path.resolve(__dirname, '../velocity-storefront/assets');
const frontend = fs.readFileSync(path.join(assets, 'live-shopping.js'), 'utf8');
const design = fs.readFileSync(
  path.join(assets, 'live-shopping-design.js'),
  'utf8',
);
const admin = fs.readFileSync(
  path.join(assets, 'live-shopping-admin.js'),
  'utf8',
);
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const response = (data) => ({
  ok: true,
  json: async () => ({ success: true, data }),
});
function setup(t) {
  const dom = new JSDOM('<div id="vst-live-root"></div>', {
    url: 'https://shop.test/',
    referrer: 'https://search.test/private/path?secret=1',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  t.after(() => dom.window.close());
  const w = dom.window;
  w.matchMedia = () => ({ matches: false });
  // jsdom has no native modal implementation; browser keyboard behavior is separate QA.
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  w.VSTLive = { url: '/ajax', consentRequired: true };
  w.eval(design);
  return w;
}

test('unknown consent sends nothing; withdrawal drains delayed response before forget', async (t) => {
  const w = setup(t),
    calls = [];
  let release;
  w.fetch = (url, options) => {
    const op = options.body.get('op');
    calls.push(op);
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.headers['X-VST-Activity'], '1');
    if (op === 'heartbeat') {
      assert.equal(options.body.get('referrer'), 'https://search.test');
      assert.equal(options.body.has('user_id'), false);
      assert.equal(options.body.has('cart'), false);
      return new Promise((resolve) => {
        release = () => resolve(response({ offer: null }));
      });
    }
    return Promise.resolve(response({}));
  };
  w.eval(frontend);
  await settle();
  assert.deepEqual(calls, []);
  assert.equal(w.document.cookie, '');
  w.document.querySelector('.vst-live-primary').click();
  await settle();
  w.document.querySelector('.vst-live-revoke').click();
  await settle();
  assert.deepEqual(calls, ['heartbeat']);
  assert.equal(w.localStorage.getItem('vst_live_forget_pending'), '1');
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  await settle();
  assert.deepEqual(calls, ['heartbeat']);
  release();
  await settle();
  assert.deepEqual(calls, ['heartbeat', 'forget']);
  assert.equal(w.localStorage.getItem('vst_live_forget_pending'), null);
});

test('persisted withdrawal retries after network failure without creating a session', async (t) => {
  const w = setup(t),
    calls = [];
  w.localStorage.setItem('vst_live_consent', 'no');
  w.localStorage.setItem('vst_live_forget_pending', '1');
  let offline = true;
  w.fetch = async (url, options) => {
    calls.push(options.body.get('op'));
    if (offline) throw new Error('offline');
    return response({});
  };
  w.eval(frontend);
  await settle();
  assert.deepEqual(calls, ['forget']);
  assert.equal(w.localStorage.getItem('vst_live_forget_pending'), '1');
  offline = false;
  w.dispatchEvent(new w.Event('online'));
  await settle();
  assert.deepEqual(calls, ['forget', 'forget']);
  assert.equal(w.localStorage.getItem('vst_live_forget_pending'), null);
});

test('coupon requires a click; unsafe markup and external checkout URL stay inert', async (t) => {
  const w = setup(t),
    calls = [];
  w.VSTLive.consentRequired = false;
  w.fetch = async (url, options) => {
    const op = options.body.get('op');
    calls.push(op);
    return response(
      op === 'heartbeat'
        ? {
            offer: {
              id: 3,
              title: '<script>bad</script>',
              message: '<img src=x onerror=bad()>',
              coupon_code: 'TEST',
              expires_at: Date.now() / 1000 + 100,
            },
            checkout_url: 'https://shop.test/checkout',
          }
        : { message: 'Uygulandı', checkout_url: 'https://evil.test/' },
    );
  };
  w.eval(frontend);
  await settle();
  assert(calls.includes('viewed'));
  assert(!calls.includes('apply'));
  assert.equal(w.document.querySelector('input').readOnly, true);
  assert.equal(w.document.querySelectorAll('script,img').length, 0);
  assert.equal(
    w.document.querySelector('h2').textContent,
    '<script>bad</script>',
  );
  w.document.querySelector('.vst-live-popup .vst-live-primary').click();
  await settle();
  assert.equal(calls.filter((op) => op === 'apply').length, 1);
  assert.equal(w.document.querySelectorAll('a').length, 0);
  assert.equal(w.document.querySelector('dialog').dataset.applied, 'true');
});

test('withdrawal waits for both viewed and apply requests before cleanup', async (t) => {
  const w = setup(t),
    calls = [],
    releases = {};
  w.VSTLive.consentRequired = false;
  w.fetch = (url, options) => {
    const op = options.body.get('op');
    calls.push(op);
    if (op === 'heartbeat')
      return Promise.resolve(
        response({
          offer: {
            id: 4,
            title: 'Teklif',
            message: 'Mesaj',
            coupon_code: 'TEST',
            expires_at: Date.now() / 1000 + 100,
          },
        }),
      );
    if (op === 'viewed' || op === 'apply')
      return new Promise((resolve) => {
        releases[op] = () => resolve(response({ message: 'Tamam' }));
      });
    return Promise.resolve(response({}));
  };
  w.eval(frontend);
  await settle();
  w.document.querySelector('.vst-live-popup .vst-live-primary').click();
  await settle();
  w.dispatchEvent(
    new w.CustomEvent('vst:analytics-consent', { detail: { granted: false } }),
  );
  await settle();
  assert(!calls.includes('forget'));
  releases.apply();
  await settle();
  assert(!calls.includes('forget'));
  releases.viewed();
  await settle();
  assert.equal(calls.at(-1), 'forget');
  assert.equal(w.document.querySelector('dialog'), null);
});

test('admin renders safe Turkish details and recovers from revoke failure', async (t) => {
  const w = setup(t);
  const row = {
    id: 1,
    visitor: '<img src=x onerror=bad()>',
    page_title: 'Ürün',
    page_path: '/urun',
    device: 'desktop',
    cart_count: 1,
    cart_total: 42,
    currency: 'TRY',
    last_seen: Date.now() / 1000,
    status: 'active',
  };
  w.VSTLiveAdmin = {
    url: '/ajax',
    nonce: 'fixture',
    view: 'carts',
    settings: { enabled: true, consent_required: true, retention_days: 7 },
  };
  w.fetch = async (url, options) => {
    const op = options.body.get('op');
    if (op === 'revoke') throw new Error('Yeniden deneyin.');
    return response(
      op === 'detail'
        ? {
            session: row,
            cart: {
              items: [{ name: 'Ürün', quantity: 1, total: 42 }],
              coupons: [],
              total: 42,
              currency: 'TRY',
            },
            events: [],
            offers: [
              {
                id: 5,
                title: 'Teklif',
                message: 'Mesaj',
                coupon_code: 'TEST',
                status: 'queued',
              },
            ],
          }
        : {
            rows: [row],
            total: 1,
            page: 1,
            pages: 1,
            stats: { online: 1, carts: 1 },
          },
    );
  };
  w.eval(admin);
  await settle();
  assert.equal(w.document.querySelectorAll('img').length, 0);
  assert(w.document.querySelector('tbody').textContent.includes('Masaüstü'));
  [...w.document.querySelectorAll('button')]
    .find((b) => b.textContent === 'İncele')
    .click();
  await settle();
  const dialog = w.document.querySelector('dialog');
  assert.equal(dialog.open, true);
  assert(dialog.textContent.includes('Masaüstü'));
  assert(dialog.querySelector('.vst-live-preview'));
  const revoke = [...dialog.querySelectorAll('button')].find(
    (b) => b.textContent === 'Teklifi geri çek',
  );
  revoke.click();
  await settle();
  assert.equal(revoke.disabled, false);
  assert(dialog.textContent.includes('Yeniden deneyin.'));
  dialog.querySelector('header button').click();
  await settle();
  assert.equal(w.document.querySelector('dialog'), null);
});

test('startup CMP withdrawal cleans existing identity; native choice cannot override denial', async (t) => {
  const w = setup(t),
    calls = [];
  w.document.cookie = 'vst_live_permission=yes;path=/';
  w.document.cookie = 'cmplz_statistics=deny;path=/';
  w.localStorage.setItem('vst_live_consent', 'yes');
  w.fetch = async (url, options) => {
    calls.push(options.body.get('op'));
    assert(w.document.cookie.includes('vst_live_permission=no'));
    return response({});
  };
  w.eval(frontend);
  await settle();
  assert.deepEqual(calls, ['forget']);
  assert(w.document.cookie.includes('vst_live_permission=no'));
  w.dispatchEvent(
    new w.CustomEvent('vst:analytics-consent', { detail: { granted: true } }),
  );
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  await settle();
  assert.deepEqual(calls, ['forget']);
  assert.equal(w.document.querySelector('.vst-live-revoke'), null);
});

test('design normalization rejects executable input and constrains customization', (t) => {
  const w = setup(t),
    engine = w.VSTLiveDesign;
  const d = engine.normalize({
    template: 'custom',
    layout: 'evil',
    accent: 'red;background:url(javascript:bad)',
    image_url: 'javascript:bad()',
    radius: 999,
    font: 'evil',
    eyebrow: 'x'.repeat(100),
  });
  assert.equal(d.layout, 'coupon');
  assert.equal(d.accent, '#f36b21');
  assert.equal(d.image_url, '');
  assert.equal(d.radius, 32);
  assert.equal(d.font, 'system');
  assert.equal(d.eyebrow.length, 80);
  const blank = engine.normalize({ apply_label: '', dismiss_label: '   ' });
  assert.equal(blank.apply_label, 'Kuponu sepetime uygula');
  assert.equal(blank.dismiss_label, 'Şimdi değil');
  assert.equal(
    engine.normalize({ image_url: 'https://user:secret@shop.test/image.jpg' })
      .image_url,
    '',
  );
  const valid = engine.normalize({
    template: 'custom',
    layout: 'ticket',
    accent: '#aabbcc',
    radius: 7,
    font: 'serif',
    image_url: 'https://shop.test/banner.jpg',
    apply_label: 'Teklifi kullan',
  });
  assert.equal(valid.layout, 'ticket');
  assert.equal(valid.image_url, 'https://shop.test/banner.jpg');
  assert.equal(valid.apply_label, 'Teklifi kullan');
});

test('all six preview styles share exact production markup and actual discount labels', (t) => {
  const w = setup(t),
    engine = w.VSTLiveDesign;
  for (const template of [
    'minimal',
    'coupon',
    'celebration',
    'split',
    'midnight',
    'ticket',
  ]) {
    const offer = {
      title: '<img src=x>',
      message: 'Bir fırsat',
      coupon_code: 'SAVE',
      discount_label: '%17',
      design: engine.presets[template],
    };
    const preview = engine.render(offer),
      live = engine.render(offer);
    assert.equal(preview.root.outerHTML, live.root.outerHTML);
    assert(preview.root.classList.contains('vst-promo--' + template));
    assert.equal(
      preview.root.querySelector('.vst-promo-discount').textContent,
      '%17',
    );
    assert.equal(preview.root.querySelectorAll('img').length, 0);
    assert.equal(preview.title.textContent, '<img src=x>');
  }
});

test('admin editor previews validated coupon and submits customized design snapshot', async (t) => {
  const w = setup(t),
    sent = [];
  w.VSTLiveAdmin = {
    url: '/ajax',
    nonce: 'fixture',
    view: 'carts',
    settings: { enabled: true, consent_required: true, retention_days: 7 },
  };
  const session = {
    id: 8,
    visitor: 'Ziyaretçi',
    device: 'mobile',
    cart_count: 1,
    cart_total: 100,
    currency: 'TRY',
    last_seen: Date.now() / 1000,
    status: 'active',
  };
  w.fetch = async (url, options) => {
    const op = options.body.get('op');
    if (op === 'coupon_preview') return response({ discount_label: '%17' });
    if (op === 'offer') {
      sent.push(Object.fromEntries(options.body));
      return response({ id: 1 });
    }
    if (op === 'detail')
      return response({
        session,
        cart: {
          items: [{ name: 'Ürün', quantity: 1, total: 100 }],
          coupons: [],
          total: 100,
          currency: 'TRY',
        },
        events: [],
        offers: [],
      });
    return response({
      rows: [session],
      total: 1,
      page: 1,
      pages: 1,
      stats: {},
    });
  };
  w.eval(admin);
  await settle();
  [...w.document.querySelectorAll('button')]
    .find((b) => b.textContent === 'İncele')
    .click();
  await settle();
  const form = w.document.querySelector('.vst-live-offer-form');
  const byLabel = (label) =>
    [...form.querySelectorAll('label')]
      .find((l) => l.querySelector('span').textContent === label)
      .querySelector('input,select,textarea');
  const coupon = byLabel('Mevcut WooCommerce kuponu');
  coupon.value = 'REAL17';
  coupon.dispatchEvent(new w.Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 430));
  assert.equal(form.querySelector('.vst-promo-discount').textContent, '%17');
  [...form.querySelectorAll('.vst-design-preset')]
    .find((b) => b.textContent.endsWith('Kutlama'))
    .click();
  assert(form.querySelector('.vst-promo--celebration'));
  const accent = byLabel('Vurgu ve buton');
  accent.value = '#cc3377';
  accent.dispatchEvent(new w.Event('input'));
  assert.equal(
    form.querySelector('.vst-promo').style.getPropertyValue('--promo-accent'),
    '#cc3377',
  );
  form.dispatchEvent(new w.Event('submit', { cancelable: true }));
  await settle();
  assert.equal(sent.length, 1);
  const snapshot = JSON.parse(sent[0].design);
  assert.equal(snapshot.template, 'custom');
  assert.equal(snapshot.layout, 'celebration');
  assert.equal(snapshot.accent, '#cc3377');
  assert.equal(sent[0].coupon_code, 'REAL17');
});

test('fresh server settings override cached consent requirement without prompting or identifying on config', async (t) => {
  const w=setup(t), calls=[];
  w.VSTLive.settingsCheck=true;
  w.fetch=async (url,o)=>{const op=o.body.get('op');calls.push(op);return response(op==='config'?{enabled:true,consent_required:false}:{offer:null});};
  w.eval(frontend); await settle(); await settle();
  assert.deepEqual(calls,['config','heartbeat']);
  assert.equal(w.document.querySelector('.vst-live-consent'),null);
});
test('fresh required setting overrides cached permission-free mode', async (t)=>{
  const w=setup(t),calls=[];w.VSTLive.settingsCheck=true;w.VSTLive.consentRequired=false;
  w.fetch=async (url,o)=>{calls.push(o.body.get('op'));return response({enabled:true,consent_required:true});};
  w.eval(frontend);await settle();assert.deepEqual(calls,['config']);assert.ok(w.document.querySelector('.vst-live-consent'));
});

test('coupon picker and quick creation keep the offer open and do not send it automatically', async(t)=>{
 const w=setup(t),calls=[];
 w.VSTLiveAdmin={url:'/ajax',nonce:'fixture',view:'carts',settings:{enabled:true}};
 const session={id:'s1',visitor:'Admin',is_admin:true,last_seen:Date.now()/1000,status:'active',cart_count:1};
 w.fetch=async(url,o)=>{const q=Object.fromEntries(o.body);calls.push(q);
  if(q.op==='detail')return response({session,cart:{items:[{name:'Kalem',quantity:1,total:100}],total:100,currency:'TRY'},events:[],offers:[]});
  if(q.op==='coupon_list')return response({rows:[{code:'EXISTING',discount_label:'%10',available:true}],page:1,pages:1});
  if(q.op==='coupon_create')return response({code:q.code,discount_label:'%10',available:true});
  if(q.op==='coupon_preview')return response({discount_label:'%10'});
  return response({rows:[session],stats:{},total:1,page:1,pages:1});
 };
 w.eval(admin);await settle();assert.equal(w.document.querySelector('.vst-live-admin-badge').textContent,'Yönetici');
 const click=(text)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===text).click();
 click('İncele');await settle();
 const box=w.document.querySelector('.vst-live-coupon-tools');box.open=true;box.dispatchEvent(new w.Event('toggle'));await settle();
 click('EXISTING · %10');
 const form=w.document.querySelector('.vst-live-offer-form');
 const byLabel=(label)=>[...form.querySelectorAll('label')].find(l=>l.querySelector('span').textContent===label).querySelector('input,select');
 assert.equal(byLabel('Mevcut WooCommerce kuponu').value,'EXISTING');
 box.open=true;byLabel('Yeni kupon kodu').value='QUICK10';click('Kuponu oluştur ve seç');await settle();
 assert.equal(byLabel('Mevcut WooCommerce kuponu').value,'QUICK10');assert.equal(w.document.querySelector('dialog').open,true);
 assert.equal(calls.filter(c=>c.op==='coupon_create').length,1);assert.equal(calls.filter(c=>c.op==='offer').length,0);
});
test('detail tabs preserve draft; media is inside native dialog; backdrop and Escape respect nested media', async t => {
  const w=setup(t); let frame, hooks={};
  w.wp={media:()=>{hooks={};const host=w.document.createElement('div');host.className='media-host';frame={modal:{options:{container:w.document.body},el:host},on:(name,fn)=>{hooks[name]=fn;return frame;},open:()=>{frame.modal.options.container.appendChild(host);w.document.querySelector('dialog').setAttribute('aria-hidden','true');hooks.open?.();},close:()=>{host.style.display='none';hooks.close?.();},remove:()=>host.remove(),state:()=>({get:()=>({first:()=>({toJSON:()=>({url:'https://shop.test/image.png'})})})})};return frame;}};
  w.VSTLiveAdmin={url:'/ajax',nonce:'n',view:'carts',settings:{enabled:true}};
  const session={id:'abc',visitor:'Test',status:'active',currency:'TRY'};
  w.fetch=async(_,r)=>response(r.body.get('op')==='detail'?{session,cart:{items:[],coupons:[],total:0,currency:'TRY'},events:[],offers:[]}:{rows:[session],total:1,page:1,pages:1,stats:{}});
  w.eval(admin);await settle();const b=text=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===text);
  b('İncele').click();await settle();const dialog=w.document.querySelector('dialog');
  assert.ok(b('Özel Teklif'));assert.equal(dialog.querySelector('.vst-live-offer-form').closest('[role=tabpanel]').hidden,true);
  b('Özel Teklif').click();const field=dialog.querySelector('.vst-live-offer-form input');field.value='Taslak';b('Oturum ve Sepet').click();b('Özel Teklif').click();assert.equal(field.value,'Taslak');
  [...dialog.querySelectorAll('button')].find(b=>b.textContent==='Medya kütüphanesinden seç').click();assert.equal(frame.modal.options.container,dialog);assert.ok(dialog.contains(frame.modal.el));assert.equal(dialog.hasAttribute('aria-hidden'),false);
  const escape=new w.Event('cancel',{cancelable:true});dialog.dispatchEvent(escape);assert.equal(escape.defaultPrevented,true);assert.ok(dialog.isConnected);
  [...dialog.querySelectorAll('button')].find(b=>b.textContent==='Medya kütüphanesinden seç').click();hooks.select();assert.equal(dialog.querySelector('input[type=url]').value,'https://shop.test/image.png');frame.close();
  dialog.getBoundingClientRect=()=>({left:100,right:800,top:100,bottom:600});
  const pointer=(type,x,y)=>dialog.dispatchEvent(new w.MouseEvent(type,{bubbles:true,clientX:x,clientY:y}));
  pointer('pointerdown',120,120);pointer('click',120,120);assert.ok(dialog.isConnected);
  pointer('pointerdown',120,120);pointer('click',20,120);assert.ok(dialog.isConnected);
  pointer('pointerdown',20,120);pointer('click',20,120);assert.equal(dialog.isConnected,false);assert.equal(w.document.body.style.overflow,'');
});
