// Pivomart varlık derlemesi: base + bileşen CSS/JS minify, ikon sprite'ı, fontlar.
// Kullanım: node build.mjs [--watch]
import * as esbuild from 'esbuild';
import { readdirSync, existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const theme = join(root, 'theme/pivomart');
const dist = join(theme, 'assets/dist');
const watch = process.argv.includes('--watch');

// Temada kullanılan Tabler (MIT) ikonları — sprite yalnız bunları içerir.
const ICONS = [
	'search', 'notebook', 'user', 'heart', 'shopping-bag', 'shopping-cart', 'menu-2', 'x', 'chevron-down', 'chevron-right',
	'chevron-left', 'chevron-up', 'arrow-right', 'arrow-left', 'phone', 'mail', 'map-pin', 'truck', 'truck-delivery',
	'shield-check', 'refresh', 'receipt', 'credit-card', 'building-bank', 'clock', 'star', 'star-filled', 'eye',
	'git-compare', 'share', 'copy', 'brand-whatsapp', 'brand-instagram', 'brand-facebook', 'brand-youtube',
	'brand-x', 'brand-linkedin', 'home', 'category', 'adjustments-horizontal', 'layout-grid', 'list', 'filter',
	'minus', 'plus', 'trash', 'check', 'circle-check', 'alert-circle', 'info-circle', 'bell', 'flame', 'tag',
	'discount', 'gift', 'package', 'zoom-in', 'player-play', 'trending-down', 'award', 'headset', 'lock',
	'printer', 'help-circle', 'external-link', 'calendar', 'login', 'logout', 'user-plus', 'eye-off', 'message-circle',
	'building-store', 'rosette-discount-check', 'map-2', 'clipboard-list', 'package-export', 'bolt', 'speakerphone',
];

function entries() {
	const list = [];
	for (const ext of ['css', 'js']) {
		const base = join(theme, `assets/src/base.${ext}`);
		if (existsSync(base)) list.push({ in: base, out: `base` });
	}
	const cdir = join(theme, 'components');
	if (existsSync(cdir)) {
		for (const id of readdirSync(cdir)) {
			for (const f of ['style.css', 'script.js']) {
				const p = join(cdir, id, f);
				if (existsSync(p)) list.push({ in: p, out: `c/${id}` });
			}
		}
	}
	return list;
}

function buildIcons() {
	const src = join(root, 'node_modules/@tabler/icons/icons');
	const symbols = ICONS.map((name) => {
		const filled = name.endsWith('-filled');
		const file = join(src, filled ? 'filled' : 'outline', `${filled ? name.replace(/-filled$/, '') : name}.svg`);
		const svg = readFileSync(file, 'utf8');
		const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s+/g, ' ').trim();
		const attrs = filled
			? 'fill="currentColor"'
			: 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
		return `<symbol id="${name}" viewBox="0 0 24 24" ${attrs}>${inner}</symbol>`;
	});
	writeFileSync(
		join(theme, 'assets/icons.svg'),
		`<svg xmlns="http://www.w3.org/2000/svg"><!-- Tabler Icons (MIT) https://tabler.io/icons -->${symbols.join('')}</svg>\n`,
	);
}

function copyFonts() {
	const out = join(theme, 'assets/fonts');
	mkdirSync(out, { recursive: true });
	const src = join(root, 'node_modules/@fontsource-variable/inter');
	for (const f of ['inter-latin-wght-normal.woff2', 'inter-latin-ext-wght-normal.woff2']) {
		copyFileSync(join(src, 'files', f), join(out, f));
	}
	copyFileSync(join(src, 'LICENSE'), join(out, 'Inter-OFL.txt'));
}

buildIcons();
copyFonts();

const common = {
	outdir: dist,
	minify: true,
	target: ['es2019', 'safari13'],
	format: 'iife',
	logLevel: 'info',
	legalComments: 'none',
};
const all = entries();
// CSS paketlenmez (url()'ler olduğu gibi kalır). JS paketlenir: bileşen betiği saf bir modülü import edebilir
// (ör. product-body/delivery.js — aynı dosyayı birim testi de node ile çalıştırır). Import'suz betiklerin çıktısı değişmez.
const builds = [
	{ ...common, entryPoints: all.filter((e) => e.in.endsWith('.css')), bundle: false },
	{ ...common, entryPoints: all.filter((e) => e.in.endsWith('.js')), bundle: true },
];

if (watch) {
	for (const o of builds) await (await esbuild.context(o)).watch();
} else {
	for (const o of builds) await esbuild.build(o);
}
