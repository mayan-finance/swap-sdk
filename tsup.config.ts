import { Format, defineConfig } from 'tsup';

// const format =

export default defineConfig((options) => {
	const format: Format[] = ['cjs', 'esm']
	if (options.minify) format.push('iife')

	return {
		// The optional Kit entry is for module consumers, not the browser IIFE.
		entry: options.minify ? ['src/index.ts'] : ['src/index.ts', 'src/kit.ts'],
		splitting: false,
		sourcemap: false,
		clean: false,
		outDir: 'dist',
		dts: options.minify || { entry: 'src/kit.ts' },
		format,
		outExtension: options.minify ? ({ format }) => {
			return {
				js: `.${format}.min.js`,
			};
		} : undefined,
		...options,
	};
});
