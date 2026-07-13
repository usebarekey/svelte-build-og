import chromium from "@sparticuz/chromium";
import { sveltekit } from "@sveltejs/kit/vite";
import { og, serverless_chromium } from "svelte-build-og/vite";
import { defineConfig, type Plugin } from "vite";
import { sveltekit_out_dir } from "./build-config.ts";

const browser =
	process.env.BUILD_OG_BROWSER === "serverless" ? serverless_chromium(chromium) : undefined;

const fail_first_cold_request = (): Plugin => ({
	name: "fixture:fail-first-cold-request",
	configureServer: (server) => {
		let has_failed = false;
		server.middlewares.use((request, response, next) => {
			if (!has_failed && request.url?.startsWith("/og/retry")) {
				has_failed = true;
				response.statusCode = 503;
				response.end("The cold capture route is still preparing.");
				return;
			}
			next();
		});
	},
});

export default defineConfig({
	plugins: [
		fail_first_cold_request(),
		sveltekit(),
		og({
			browser,
			capture: { concurrency: 1 },
			format: { file: "png", opts: { compressionLevel: 9 } },
			input: {
				docs: {
					link: "/og/docs/[category]/[slug]",
					entries: () => [
						{ category: "ser", slug: "installation" },
						{ category: "ser", slug: "intro" },
					],
				},
				home: "/og/home",
				retry: "/og/retry",
			},
			size: { x: 600, y: 315 },
			sveltekit_out_dir,
		}),
	],
});
