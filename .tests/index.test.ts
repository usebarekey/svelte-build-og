import { expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import type { Browser } from "playwright-core";
import sharp from "sharp";
import { ImageEncoder, ImageEncoderLive } from "../src/encoder.ts";
import { ExpandInputs, ResolveOptions, resolve_capture_path } from "../src/registry.ts";
import { create_resolver } from "../src/runtime.ts";

it.effect("defaults to one capture page and preserves an injected browser", () =>
	Effect.gen(function* () {
		const browser = {
			launch: () => Promise.resolve({} as Browser),
		};
		const options = yield* ResolveOptions({ browser, input: { home: "/og/home" } });

		expect(options.browser).toBe(browser);
		expect(options.capture.concurrency).toBe(1);
		expect(options.legacy_types_file).toBe("src/.svelte-build-og/generated.d.ts");
		expect(options.sveltekit_out_dir).toBe(".svelte-kit");
	}),
);

it.effect("rejects an empty SvelteKit output directory", () =>
	Effect.gen(function* () {
		const exit = yield* Effect.exit(
			ResolveOptions({ input: { home: "/og/home" }, sveltekit_out_dir: "" }),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		expect(String(exit)).toContain("sveltekit_out_dir must be a non-empty path inside");
	}),
);

it.effect("rejects generated directories outside the Vite root", () =>
	Effect.gen(function* () {
		for (const sveltekit_out_dir of ["../.svelte-kit", "/tmp/.svelte-kit", "D:outside"]) {
			const exit = yield* Effect.exit(
				ResolveOptions({ input: { home: "/og/home" }, sveltekit_out_dir }),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			expect(String(exit)).toContain("sveltekit_out_dir must be a non-empty path inside");
		}
	}),
);

it.effect("rejects legacy declaration cleanup outside the Vite root", () =>
	Effect.gen(function* () {
		for (const types_file of ["../generated.d.ts", "D:generated.d.ts"]) {
			const exit = yield* Effect.exit(
				ResolveOptions({ input: { home: "/og/home" }, types_file }),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			expect(String(exit)).toContain(
				"types_file must identify a 0.2 generated declaration inside",
			);
		}
	}),
);

it.effect("accepts a positive capture concurrency", () =>
	Effect.gen(function* () {
		const options = yield* ResolveOptions({
			capture: { concurrency: 3 },
			input: { home: "/og/home" },
		});

		expect(options.capture.concurrency).toBe(3);
	}),
);

it.effect("rejects an invalid capture concurrency", () =>
	Effect.gen(function* () {
		for (const concurrency of [0, -1, 1.5]) {
			const exit = yield* Effect.exit(
				ResolveOptions({ capture: { concurrency }, input: { home: "/og/home" } }),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			expect(String(exit)).toContain("capture.concurrency must be a positive integer");
		}
	}),
);

it.effect("resolves static and nested dynamic inputs", () =>
	Effect.gen(function* () {
		const options = yield* ResolveOptions({
			format: { file: "png" },
			input: {
				docs: {
					link: "/og/docs/[category]/[...slug]",
					entries: () => [{ category: "ser", slug: "remote-functions/query" }],
				},
				home: "/og/home",
			},
		});

		const expanded = yield* ExpandInputs(options);
		expect(expanded).toEqual([
			{
				capture_path: "/og/docs/ser/remote-functions/query",
				name: "docs",
				output_path: "/og/docs/ser/remote-functions/query.png",
			},
			{ capture_path: "/og/home", name: "home", output_path: "/og/home.png" },
		]);
	}),
);

it("creates a named application resolver", () => {
	const resolve = create_resolver(
		{
			extension: "webp",
			inputs: {
				docs: {
					link: "/og/docs/[category]/[slug]",
				},
			},
		},
		(path) => `/base${path}`,
	);

	expect(resolve("docs", { category: "ser", slug: "intro" })).toBe(
		"/base/og/docs/ser/intro.webp",
	);
});

it("does not resolve inherited input names", () => {
	const resolve = create_resolver(
		{ extension: "png", inputs: { home: { link: "/og/home" } } },
		(path) => path,
	);
	expect(() => resolve("toString")).toThrow('Unknown svelte-build-og input "toString"');
});

it("rejects missing and extra parameters", () => {
	expect(() => resolve_capture_path("/og/[category]/[slug]", { category: "ser" })).toThrow(
		'Missing route parameter "slug"',
	);
	expect(() => resolve_capture_path("/og/[slug]", { category: "ser", slug: "intro" })).toThrow(
		"Unexpected route parameter",
	);
});

it.effect("rejects path-normalizing static routes", () =>
	Effect.gen(function* () {
		for (const link of ["/og/%2e%2e/admin", "/og\\..\\admin"] as const) {
			const exit = yield* Effect.exit(ResolveOptions({ input: { unsafe: link } }));
			expect(Exit.isFailure(exit)).toBe(true);
		}
	}),
);

it.effect("rejects unsupported embedded route parameters", () =>
	Effect.gen(function* () {
		const exit = yield* Effect.exit(
			ResolveOptions({
				input: { post: { link: "/og/post-[slug]", entries: () => [{ slug: "intro" }] } },
			}),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		expect(String(exit)).toContain("unsupported embedded");
	}),
);

it("rejects path-normalizing route parameters", () => {
	for (const value of [".", "..", "folder\\escape"] as const) {
		expect(() => resolve_capture_path("/og/[slug]", { slug: value })).toThrow(
			"unsafe path segment",
		);
	}
});

it("allows an omitted zero-or-more rest parameter", () => {
	expect(resolve_capture_path("/og/[...slug]/card", {})).toBe("/og/card");
	expect(resolve_capture_path("/og/[...slug=valid]/card", { slug: "one/two" })).toBe(
		"/og/one/two/card",
	);
});

it.effect("rejects duplicate generated outputs", () =>
	Effect.gen(function* () {
		const options = yield* ResolveOptions({
			input: {
				docs: {
					link: "/og/[slug]",
					entries: () => [{ slug: "intro" }, { slug: "intro" }],
				},
			},
		});

		const exit = yield* Effect.exit(ExpandInputs(options));
		expect(Exit.isFailure(exit)).toBe(true);
		expect(String(exit)).toContain("Multiple entries resolve");
		expect(String(exit)).toContain("/og/intro.png");
	}),
);

it.effect("encodes every configured output format", () =>
	Effect.gen(function* () {
		const encoder = yield* ImageEncoder;
		const input = yield* Effect.tryPromise(() =>
			sharp({
				create: {
					background: "#ff3366",
					channels: 4,
					height: 2,
					width: 2,
				},
			})
				.png()
				.toBuffer(),
		);

		for (const format of [
			{ file: "png", opts: { compressionLevel: 9 } },
			{ file: "webp", opts: { quality: 80 } },
			{ file: "avif", opts: { quality: 50 } },
		] as const) {
			const output = yield* encoder.Encode(input, format);
			const metadata = yield* Effect.tryPromise(() => sharp(output).metadata());
			expect(metadata.format).toBe(format.file === "avif" ? "heif" : format.file);
			expect(metadata.width).toBe(2);
			expect(metadata.height).toBe(2);
		}
	}).pipe(Effect.provide(ImageEncoderLive)),
);
