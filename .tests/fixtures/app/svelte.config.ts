import adapter from "@sveltejs/adapter-static";
import type { Config } from "@sveltejs/kit";
import { mdsvex } from "mdsvex";

export default {
	extensions: [".svelte", ".mdx"],
	kit: {
		adapter: adapter(),
		paths: { base: "/base" },
	},
	preprocess: [mdsvex({ extensions: [".mdx"] })],
} satisfies Config;
