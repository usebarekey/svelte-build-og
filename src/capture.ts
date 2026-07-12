import { Context, Effect, Layer } from "effect";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium, type Browser } from "playwright-core";
import { CaptureError } from "./errors.ts";

export type CaptureRequest = {
	readonly height: number;
	readonly url: string;
	readonly width: number;
};

export class BrowserCapture extends Context.Tag("svelte-build-og/BrowserCapture")<
	BrowserCapture,
	{
		readonly Capture: (request: CaptureRequest) => Effect.Effect<Buffer, CaptureError>;
	}
>() {}

const require = createRequire(import.meta.url);

const InstallChromium = Effect.async<void, CaptureError>((resume) => {
	let install_script: string;

	try {
		const package_directory = dirname(require.resolve("playwright-core/package.json"));
		install_script = join(package_directory, "cli.js");
	} catch (cause) {
		resume(
			Effect.fail(
				new CaptureError({
					cause,
					message: "Could not locate Playwright's Chromium installer.",
				}),
			),
		);
		return;
	}

	let settled = false;
	const settle = (result: Effect.Effect<void, CaptureError>) => {
		if (settled) return;
		settled = true;
		resume(result);
	};

	const child = spawn(process.execPath, [install_script, "install", "chromium"], {
		stdio: "inherit",
	});
	child.once("error", (cause) =>
		settle(
			Effect.fail(
				new CaptureError({ cause, message: "Could not start the Chromium installer." }),
			),
		),
	);
	child.once("exit", (code) =>
		settle(
			code === 0
				? Effect.void
				: Effect.fail(
						new CaptureError({
							message: `The Chromium installer exited with code ${code ?? "unknown"}.`,
						}),
					),
		),
	);

	return Effect.sync(() => child.kill());
});

const LaunchChromium = Effect.tryPromise({
	try: () => chromium.launch(),
	catch: (cause) => new CaptureError({ cause, message: "Could not launch Chromium." }),
});

const is_missing_chromium = (error: CaptureError) =>
	error.cause instanceof Error &&
	(error.cause.message.includes("Executable doesn't exist") ||
		error.cause.message.includes("playwright install"));

const LaunchChromiumWithInstall = LaunchChromium.pipe(
	Effect.catchIf(is_missing_chromium, () => InstallChromium.pipe(Effect.andThen(LaunchChromium))),
);

const CapturePage = (browser: Browser, request: CaptureRequest) =>
	Effect.acquireUseRelease(
		Effect.tryPromise({
			try: () =>
				browser.newPage({
					deviceScaleFactor: 1,
					viewport: { height: request.height, width: request.width },
				}),
			catch: (cause) =>
				new CaptureError({ cause, message: `Could not open a page for "${request.url}".` }),
		}),
		(page) =>
			Effect.gen(function* () {
				const response = yield* Effect.tryPromise({
					try: () => page.goto(request.url, { waitUntil: "load" }),
					catch: (cause) =>
						new CaptureError({ cause, message: `Could not load "${request.url}".` }),
				});

				if (!response?.ok()) {
					return yield* Effect.fail(
						new CaptureError({
							message: `Capture route "${request.url}" returned ${response?.status() ?? "no response"}.`,
						}),
					);
				}

				yield* Effect.tryPromise({
					try: () =>
						page.evaluate(async () => {
							await document.fonts.ready;
							await new Promise<void>((resolve_frame) =>
								requestAnimationFrame(() => resolve_frame()),
							);
							await new Promise<void>((resolve_frame) =>
								requestAnimationFrame(() => resolve_frame()),
							);
						}),
					catch: (cause) =>
						new CaptureError({
							cause,
							message: `Fonts did not settle for "${request.url}".`,
						}),
				});

				return yield* Effect.tryPromise({
					try: () => page.screenshot({ animations: "disabled", type: "png" }),
					catch: (cause) =>
						new CaptureError({ cause, message: `Could not capture "${request.url}".` }),
				});
			}),
		(page) => Effect.promise(() => page.close()),
	);

export const BrowserCaptureLive = Layer.scoped(
	BrowserCapture,
	Effect.acquireRelease(LaunchChromiumWithInstall, (browser) =>
		Effect.promise(() => browser.close()),
	).pipe(
		Effect.map((browser) => ({
			Capture: (request: CaptureRequest) => CapturePage(browser, request),
		})),
	),
);
