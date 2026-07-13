<h1 align="center">svelte-build-og</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/svelte-build-og">npm</a>
  •
  <a href="https://docs.barekey.dev/build-og">docs</a>
</p>

---

Build Open Graph images with the Svelte components, CSS, fonts, and design
tokens already in your app.

```sh
pnpm add -D svelte-build-og
```

Register the routes that should become images in `vite.config.ts`:

```ts
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import { og } from "svelte-build-og/vite";

export default defineConfig({
	plugins: [
		sveltekit(),
		og({
			input: {
				home: "/og/home",
				article: {
					link: "/og/article/[slug]",
					entries: () => [{ slug: "hello-world" }],
				},
			},
			size: { x: 1200, y: 630 },
		}),
	],
});
```

Build `/og/home` and `/og/article/[slug]` as ordinary SvelteKit routes. Static
inputs produce one image, while each object returned by a dynamic input's
`entries` function produces an image at the resolved route.

Import `resolved` from the package root to use those images with generated,
input-specific parameter types:

```svelte
<script lang="ts">
	import { page } from "$app/state";
	import { resolved } from "svelte-build-og";

	const image = new URL(
		resolved("article", { slug: "hello-world" }),
		page.url,
	).href;
</script>

<svelte:head>
	<meta property="og:image" content={image} />
	<meta name="twitter:image" content={image} />
</svelte:head>
```

`resolved` respects SvelteKit's configured base and asset paths. Open Graph
metadata needs an absolute URL, so the example resolves the generated path
against the current page URL. Prerendered applications should also configure
`kit.prerender.origin` with their production origin.

## Routes and output

Dynamic inputs support full-segment `[param]`, `[[param]]`, and `[...param]`
routes, including matcher suffixes. Embedded parameters such as `post-[slug]`
are not supported. PNG is the default output; WebP and AVIF are available with
their corresponding Sharp encoding options.

The plugin writes generated types to `src/.svelte-build-og/generated.d.ts` by
default. Add `src/.svelte-build-og` to `.gitignore`, or use `types_file` to choose
a different location.

## Capture lifecycle

During development, Vite captures configured image paths lazily and caches each
result until a watched file changes. During a client build, the plugin starts an
internal Vite server in the selected mode, captures every configured output,
and emits the encoded files with the application.

Chromium is installed automatically when the first capture cannot find it. Each
page must return a successful response; capture waits for `document.fonts.ready`
and two animation frames before taking a viewport-sized PNG with animations
disabled. Sharp performs any configured PNG, WebP, or AVIF encoding afterward.

Keep capture routes deterministic and available in Vite's serve mode. The
internal renderer does not run with `$app/environment.building`, and changing
the set returned by `entries` requires a Vite restart.

Requires Node.js 20.19 or newer, SvelteKit 2.26 through 2.x, and Vite 8.

Visit the **[docs](https://docs.barekey.dev/build-og)** for route parameters,
generated types, encoding options, capture behavior, and troubleshooting.

Licensed under BSD-3-Clause.
