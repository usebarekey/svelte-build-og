import { Effect, Layer } from "effect";
import { createServer, type InlineConfig, type ResolvedConfig } from "vite";
import { BrowserCapture, BrowserCaptureLive } from "./capture.ts";
import { CaptureError } from "./errors.ts";
import { ImageEncoder, ImageEncoderLive } from "./encoder.ts";
import type { ExpandedInput, NormalizedOptions } from "./types.ts";

export type GeneratedAsset = ExpandedInput & {
	readonly source: Buffer;
};

const AcquireCaptureServer = (config: ResolvedConfig) =>
	Effect.acquireRelease(
		Effect.tryPromise({
			try: async () => {
				const inline_config: InlineConfig = {
					clearScreen: false,
					configFile: config.configFile ?? undefined,
					mode: config.mode,
					root: config.root,
					server: { host: "127.0.0.1", port: 0, strictPort: false },
				};
				const server = await createServer(inline_config);
				await server.listen();
				const origin = server.resolvedUrls?.local[0];
				if (!origin) throw new Error("Vite did not expose a local capture URL.");
				return { origin: origin.replace(/\/$/, ""), server };
			},
			catch: (cause) =>
				new CaptureError({
					cause,
					message: "Could not start the internal Vite capture server.",
				}),
		}),
		({ server }) => Effect.promise(() => server.close()),
	);

const GenerateFromOrigin = (
	origin: string,
	inputs: readonly ExpandedInput[],
	options: NormalizedOptions,
) =>
	Effect.gen(function* () {
		const browser = yield* BrowserCapture;
		const encoder = yield* ImageEncoder;

		return yield* Effect.forEach(
			inputs,
			(input) =>
				Effect.gen(function* () {
					const png = yield* browser.Capture({
						height: options.size.height,
						url: `${origin}${input.capture_path}`,
						width: options.size.width,
					});
					const source = yield* encoder.Encode(png, options.format);
					return { ...input, source } satisfies GeneratedAsset;
				}),
			{ concurrency: 4 },
		);
	});

const GenerationLayers = BrowserCaptureLive.pipe(Layer.merge(ImageEncoderLive));

export const GenerateBuildAssets = (
	config: ResolvedConfig,
	inputs: readonly ExpandedInput[],
	options: NormalizedOptions,
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const { origin } = yield* AcquireCaptureServer(config);
			return yield* GenerateFromOrigin(origin, inputs, options).pipe(
				Effect.provide(GenerationLayers),
			);
		}),
	);

export const GenerateDevelopmentAsset = (
	origin: string,
	input: ExpandedInput,
	options: NormalizedOptions,
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const browser = yield* BrowserCapture;
			const encoder = yield* ImageEncoder;
			const png = yield* browser.Capture({
				height: options.size.height,
				url: `${origin}${input.capture_path}`,
				width: options.size.width,
			});
			return yield* encoder.Encode(png, options.format);
		}).pipe(Effect.provide(GenerationLayers)),
	);
