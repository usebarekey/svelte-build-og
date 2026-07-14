import { Effect } from "effect";
import type { Plugin, ResolvedConfig, ViteDevServer } from "vite";
import { create_development_generator, GenerateBuildAssets } from "./generator.ts";
import { WriteGeneratedTypes } from "./generated-types.ts";
import { ExpandInputs, ResolveOptions, to_runtime_manifest } from "./registry.ts";
import type { ExpandedInput, NormalizedOptions, OgOptions } from "./types.ts";

export { playwright_chromium, serverless_chromium } from "./browser.ts";
export { include_og_types } from "./sveltekit-types.ts";
export type { PlaywrightChromiumOptions, ServerlessChromiumRuntime } from "./browser.ts";
export type {
	OgBrowserProvider,
	OgCaptureOptions,
	OgEntries,
	OgEntry,
	OgFormat,
	OgInput,
	OgOptions,
} from "./types.ts";

const virtual_runtime_id = "\0svelte-build-og:runtime";

const RunEffect = <Value>(program: Effect.Effect<Value, unknown>) => Effect.runPromise(program);

const get_content_type = (extension: "png" | "webp" | "avif") =>
	extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/avif";

const create_virtual_runtime = (options: NormalizedOptions) => `
import { asset } from "$app/paths";

const manifest = JSON.parse(${JSON.stringify(JSON.stringify(to_runtime_manifest(options)))});
const required_parameter_pattern = /^\\[([A-Za-z_][A-Za-z0-9_]*)(?:=[^\\]]+)?\\]$/;
const optional_parameter_pattern = /^\\[\\[([A-Za-z_][A-Za-z0-9_]*)(?:=[^\\]]+)?\\]\\]$/;
const rest_parameter_pattern = /^\\[\\.\\.\\.([A-Za-z_][A-Za-z0-9_]*)(?:=[^\\]]+)?\\]$/;

const parse_segment = (segment) => {
	const rest_match = rest_parameter_pattern.exec(segment);
	if (rest_match) return { kind: "rest", name: rest_match[1] };
	const optional_match = optional_parameter_pattern.exec(segment);
	if (optional_match) return { kind: "optional", name: optional_match[1] };
	const required_match = required_parameter_pattern.exec(segment);
	if (required_match) return { kind: "required", name: required_match[1] };
	return { kind: "static", value: segment };
};

const resolve_path = (link, parameters) => {
	const expected_names = link.split("/").map(parse_segment).flatMap((segment) =>
		segment.kind === "static" ? [] : [segment.name],
	);
	const extra_names = Object.keys(parameters).filter((name) => !expected_names.includes(name));
	if (extra_names.length > 0) throw new Error(\`Unexpected route parameters: \${extra_names.join(", ")}.\`);

	const output_segments = [];
	for (const raw_segment of link.split("/")) {
		if (!raw_segment) continue;
		const segment = parse_segment(raw_segment);
		if (segment.kind === "static") {
			output_segments.push(segment.value);
			continue;
		}

		const value = parameters[segment.name];
		if ((segment.kind === "optional" || segment.kind === "rest") && value === undefined) continue;
		if (typeof value !== "string" || value.length === 0) {
			throw new Error(\`Missing route parameter "\${segment.name}" for "\${link}".\`);
		}
		if (segment.kind === "rest") {
			const parts = value.split("/");
			if (
				parts.some(
					(part) => !part || part === "." || part === ".." || part.includes("\\\\"),
				)
			) {
				throw new Error(\`Rest parameter "\${segment.name}" contains an unsafe path.\`);
			}
			output_segments.push(...parts.map(encodeURIComponent));
		} else {
			if (value === "." || value === ".." || value.includes("/") || value.includes("\\\\")) {
				throw new Error(\`Route parameter "\${segment.name}" contains an unsafe path segment.\`);
			}
			output_segments.push(encodeURIComponent(value));
		}
	}
	return \`/\${output_segments.join("/")}\`;
};

export const resolved = (name, parameters = {}) => {
	if (!Object.hasOwn(manifest.inputs, name)) {
		throw new Error(\`Unknown svelte-build-og input "\${name}".\`);
	}
	const input = manifest.inputs[name];
	return asset(\`\${resolve_path(input.link, parameters)}.\${manifest.extension}\`);
};
`;

const ConfigureDevelopmentServer = (
	server: ViteDevServer,
	options: NormalizedOptions,
	expanded: readonly ExpandedInput[],
	generator: ReturnType<typeof create_development_generator>,
) =>
	Effect.sync(() => {
		const cache = new Map<string, Promise<Buffer>>();
		const clear_cache = () => cache.clear();
		server.watcher.on("add", clear_cache);
		server.watcher.on("change", clear_cache);
		server.watcher.on("unlink", clear_cache);

		server.middlewares.use((request, response, next) => {
			const pathname = new URL(request.url ?? "/", "http://svelte-build-og.localhost")
				.pathname;

			void Promise.resolve(
				expanded.find(
					(input) =>
						pathname === input.output_path || pathname.endsWith(input.output_path),
				),
			)
				.then((input) => {
					if (!input) {
						next();
						return;
					}

					const origin = server.resolvedUrls?.local[0]?.replace(/\/$/, "");
					if (!origin) throw new Error("Vite did not expose a local capture URL.");
					const generated =
						cache.get(input.output_path) ?? generator.generate(origin, input);
					cache.set(input.output_path, generated);
					void generated.catch(() => {
						if (cache.get(input.output_path) === generated)
							cache.delete(input.output_path);
					});
					return generated;
				})
				.then((source) => {
					if (!source) return;
					response.statusCode = 200;
					response.setHeader("Content-Type", get_content_type(options.format.file));
					response.setHeader("Content-Length", source.byteLength.toString());
					response.end(source);
				})
				.catch(next);
		});
	});

/**
 * Creates the SvelteKit OG image Vite plugin.
 *
 * @since 0.1.0
 * @param options Named capture inputs, output encoding, dimensions, and SvelteKit output location.
 * @returns A Vite plugin that serves images in development and emits them during build.
 */
export const og = (options: OgOptions): Plugin => {
	let config: ResolvedConfig;
	let normalized: NormalizedOptions;
	let expanded: readonly ExpandedInput[];
	let close_development_generator: (() => Promise<void>) | undefined;
	const close_development = async () => {
		const close = close_development_generator;
		close_development_generator = undefined;
		if (close) await close();
	};

	return {
		name: "svelte-build-og",
		enforce: "pre",
		async configResolved(resolved_config) {
			config = resolved_config;
			normalized = await RunEffect(ResolveOptions(options));
			expanded = await RunEffect(ExpandInputs(normalized));
			await RunEffect(WriteGeneratedTypes(config.root, normalized));
		},
		resolveId(source, importer) {
			if (source === "svelte-build-og" && importer) return virtual_runtime_id;
		},
		load(id) {
			if (id === virtual_runtime_id) return create_virtual_runtime(normalized);
		},
		async configureServer(server) {
			await close_development();
			const generator = create_development_generator(normalized);
			close_development_generator = generator.close;
			server.httpServer?.once("close", () => void close_development());
			await RunEffect(ConfigureDevelopmentServer(server, normalized, expanded, generator));
		},
		closeBundle: close_development,
		async generateBundle() {
			if (config.command !== "build" || this.environment.config.consumer !== "client") return;
			const assets = await RunEffect(GenerateBuildAssets(config, expanded, normalized));

			for (const asset of assets) {
				this.emitFile({
					fileName: asset.output_path.replace(/^\//, ""),
					source: asset.source,
					type: "asset",
				});
			}
		},
	};
};
