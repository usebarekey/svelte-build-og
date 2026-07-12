import { defineConfig } from "vite-plus";

export default defineConfig({
	pack: {
		entry: ["src/index.ts", "src/vite.ts"],
		outDir: ".dist",
		outExtensions: () => ({ dts: ".d.ts", js: ".js" }),
		format: ["esm"],
		dts: {
			tsgo: true,
		},
		exports: true,
	},
	lint: {
		options: {
			typeAware: true,
			typeCheck: true,
		},
	},
	fmt: {},
});
