import adapter from "@sveltejs/adapter-static";
import type { Config } from "@sveltejs/kit";

export default {
	kit: {
		adapter: adapter(),
		paths: { base: "/base" },
	},
} satisfies Config;
