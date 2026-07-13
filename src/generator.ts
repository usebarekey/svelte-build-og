import { Effect, Either, Layer, ManagedRuntime } from "effect";
import { createServer, type InlineConfig, type ResolvedConfig, type ViteDevServer } from "vite";
import { BrowserCapture, BrowserCaptureLive } from "./capture.ts";
import { CaptureError } from "./errors.ts";
import { ImageEncoder, ImageEncoderLive } from "./encoder.ts";
import type { ExpandedInput, NormalizedOptions } from "./types.ts";

export type GeneratedAsset = ExpandedInput & {
	readonly source: Buffer;
};

const describe_cause = (cause: unknown) =>
	cause instanceof Error ? (cause.stack ?? `${cause.name}: ${cause.message}`) : String(cause);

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
					message: `Could not start the internal Vite capture server.\n${describe_cause(cause)}`,
				}),
		}),
		({ server }) => Effect.promise(() => server.close()),
	);

const WaitForRequestsIdle = (server: ViteDevServer) =>
	Effect.tryPromise({
		try: () =>
			Promise.all(
				Object.values(server.environments).map((environment) =>
					environment.waitForRequestsIdle(),
				),
			),
		catch: (cause) =>
			new CaptureError({
				cause,
				message: `Vite did not finish preparing capture routes.\n${describe_cause(cause)}`,
			}),
	}).pipe(Effect.asVoid);

const WarmCaptureRoutes = (
	server: ViteDevServer,
	origin: string,
	inputs: readonly ExpandedInput[],
) =>
	Effect.gen(function* () {
		const browser = yield* BrowserCapture;
		yield* Effect.forEach(
			inputs,
			(input) =>
				Effect.gen(function* () {
					const request = { url: `${origin}${input.capture_path}` };
					const first_attempt = yield* Effect.either(browser.Warm(request));
					yield* WaitForRequestsIdle(server);

					if (Either.isLeft(first_attempt)) {
						yield* browser.Warm(request);
						yield* WaitForRequestsIdle(server);
					}
				}),
			{ concurrency: 1, discard: true },
		);
	});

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
					const png = yield* browser.Capture({ url: `${origin}${input.capture_path}` });
					const source = yield* encoder.Encode(png, options.format);
					return { ...input, source } satisfies GeneratedAsset;
				}),
			{ concurrency: options.capture.concurrency },
		);
	});

const GenerationLayers = (options: NormalizedOptions) =>
	BrowserCaptureLive({
		concurrency: options.capture.concurrency,
		height: options.size.height,
		provider: options.browser,
		width: options.size.width,
	}).pipe(Layer.merge(ImageEncoderLive));

export const GenerateBuildAssets = (
	config: ResolvedConfig,
	inputs: readonly ExpandedInput[],
	options: NormalizedOptions,
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const { origin, server } = yield* AcquireCaptureServer(config);
			return yield* Effect.gen(function* () {
				yield* WarmCaptureRoutes(server, origin, inputs);
				return yield* GenerateFromOrigin(origin, inputs, options);
			}).pipe(Effect.provide(GenerationLayers(options)));
		}),
	);

const GenerateDevelopmentAsset = (
	origin: string,
	input: ExpandedInput,
	options: NormalizedOptions,
) =>
	Effect.gen(function* () {
		const browser = yield* BrowserCapture;
		const encoder = yield* ImageEncoder;
		const png = yield* browser.Capture({ url: `${origin}${input.capture_path}` });
		return yield* encoder.Encode(png, options.format);
	});

export const create_development_generator = (options: NormalizedOptions) => {
	const runtime = ManagedRuntime.make(GenerationLayers(options));

	return {
		close: () => runtime.dispose(),
		generate: (origin: string, input: ExpandedInput) =>
			runtime.runPromise(GenerateDevelopmentAsset(origin, input, options)),
	};
};
