import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import { og } from "../../../src/vite.ts";

export default defineConfig({
	plugins: [
		sveltekit(),
		og({
			format: { file: "png", opts: { compressionLevel: 9 } },
			input: {
				docs: {
					link: "/og/docs/[category]/[slug]",
					entries: () => [{ category: "ser", slug: "intro" }],
				},
				home: "/og/home",
			},
			size: { x: 600, y: 315 },
		}),
	],
});
