// PivoAffiliate varlık derlemesi (Pivomart'ın esbuild'i): assets/src → assets/dist (minify).
// Kullanım: node build.mjs   (wordpress/pivomart'ta npm ci yapılmış olmalı)
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(root, '../pivomart/package.json'));
const esbuild = require('esbuild');

await esbuild.build({
	entryPoints: [
		{ in: join(root, 'assets/src/pa.css'), out: 'pa' },
		{ in: join(root, 'assets/src/pa.js'), out: 'pa' },
	],
	outdir: join(root, 'assets/dist'),
	bundle: false,
	minify: true,
	target: ['es2019', 'safari13'],
	logLevel: 'info',
});
