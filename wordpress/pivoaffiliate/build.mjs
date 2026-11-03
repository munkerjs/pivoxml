// PivoAffiliate varlık derlemesi: assets/src/pa.{css,js} → assets/dist/pa.{css,js} (esbuild, minify).
// Kullanım: npm ci && node build.mjs   (yalnız derleme aracı; temanın çalışma zamanında hiçbir bağımlılığı yoktur)
import * as esbuild from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));

await esbuild.build({
	entryPoints: [
		{ in: join(root, 'assets/src/pa.css'), out: 'pa' },
		{ in: join(root, 'assets/src/pa.js'), out: 'pa' },
	],
	outdir: join(root, 'assets/dist'),
	bundle: false, // url(../fonts/…) olduğu gibi kalır (dist/ ile fonts/ kardeş)
	minify: true,
	target: ['es2019', 'chrome100', 'safari15', 'firefox100'],
	logLevel: 'info',
});
