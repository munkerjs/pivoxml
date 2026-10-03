const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const script = fs.readFileSync(require('node:path').resolve(__dirname, '../velocity-storefront/assets/growth.js'), 'utf8');
const settle = () => new Promise(r => setTimeout(r, 20));
function setup(t, extra='', override={}) {
  const dom=new JSDOM(`<div class="vst-growth-slot" data-endpoint="/display"></div>${extra}`,{url:'https://shop.example',runScripts:'outside-only'});t.after(()=>dom.window.close());
  const w=dom.window;w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'));};w.Element.prototype.getClientRects=function(){return this.matches('dialog[open],.vst-live-consent')?[{}]:[];};
  w.IntersectionObserver=class{constructor(cb){this.cb=cb;}observe(){this.cb([{isIntersecting:true}]);}disconnect(){}};
  const data={active:true,id:'campaign',spec:{kind:'popup',title:'Seçkimizi keşfedin',body:'<script>unsafe()</script>',buttonText:'İncele',url:'/shop',imageUrl:'',audience:'all',couponCode:'woo10',endsAt:new Date(Date.now()+100000).toISOString()},products:[],eventUrl:'/event',token:'token',...override};
  w.testIntervals=[];w.setInterval=(fn)=>{w.testIntervals.push(fn);return w.testIntervals.length;};w.clearInterval=()=>{};
  w.fetch=async url=>({ok:true,json:async()=>url==='/display'?data:{items_count:0}});w.eval(script);return {w,data};
}
test('popup escaped content and coupon eligibility, native close',async t=>{const {w}=setup(t);await settle();assert.ok(w.document.querySelector('dialog[open]'));assert.equal(w.document.querySelector('script'),null);assert.match(w.document.body.textContent,/woo10.*koşullar sepette/);w.document.querySelector('button').click();assert.equal(w.document.querySelector('dialog[open]'),null);});
test('existing live-shopping popup blocks new popup',async t=>{const {w}=setup(t,'<dialog class="vst-live-popup" open></dialog>');await settle();assert.equal(w.document.querySelector('dialog.vst-growth'),null);});
test('new live-shopping popup closes growth popup',async t=>{const {w}=setup(t);await settle();const live=w.document.createElement('dialog');live.className='vst-live-popup';live.setAttribute('open','');w.document.body.append(live);await settle();assert.equal(w.document.querySelector('dialog.vst-growth[open]'),null);});
test('expired campaigns never display',async t=>{const {w}=setup(t,'',{spec:{endsAt:new Date(Date.now()-100).toISOString()}});await settle();assert.equal(w.document.querySelector('.vst-growth'),null);});

test('stock or coupon invalidation removes displayed campaign on refresh',async t=>{const {w,data}=setup(t);await settle();assert.ok(w.document.querySelector('.vst-growth'));data.active=false;await w.testIntervals[1]();assert.equal(w.document.querySelector('.vst-growth'),null);});
