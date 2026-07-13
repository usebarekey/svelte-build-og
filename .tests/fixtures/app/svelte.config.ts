import adapter from "@sveltejs/adapter-static";
import type { Config } from "@sveltejs/kit";
import { mdsvex } from "mdsvex";
import { include_og_types } from "svelte-build-og/vite";
import { sveltekit_out_dir } from "./build-config.ts";

export default {
	extensions: [".svelte", ".mdx"],
	kit: {
		adapter: adapter(),
		outDir: sveltekit_out_dir,
		paths: { base: "/base" },
		typescript: { config: include_og_types },
	},
	preprocess: [mdsvex({ extensions: [".mdx"] })],
} satisfies Config;
