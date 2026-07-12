import { defineConfig } from "vite-plus";

export default defineConfig({
	pack: {
		outDir: ".dist",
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
