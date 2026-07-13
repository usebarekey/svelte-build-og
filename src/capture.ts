import { Context, Effect, Layer, Pool } from "effect";
import type {
	Browser,
	BrowserContext,
	ConsoleMessage,
	Page,
	Request,
	Response,
} from "playwright-core";
import { CaptureError } from "./errors.ts";
import type { OgBrowserProvider } from "./types.ts";

export type CaptureRequest = {
	readonly url: string;
};

export type BrowserCaptureOptions = {
	readonly concurrency: number;
	readonly height: number;
	readonly provider: OgBrowserProvider;
	readonly width: number;
};

export class BrowserCapture extends Context.Tag("svelte-build-og/BrowserCapture")<
	BrowserCapture,
	{
		readonly Capture: (request: CaptureRequest) => Effect.Effect<Buffer, CaptureError>;
		readonly Warm: (request: CaptureRequest) => Effect.Effect<void, CaptureError>;
	}
>() {}

const diagnostic_limit = 20;
const diagnostic_length = 500;
const response_body_length = 2_000;

const describe_cause = (cause: unknown) => {
	if (cause instanceof Error) return cause.stack ?? `${cause.name}: ${cause.message}`;
	return String(cause);
};

const capture_error = (message: string, cause?: unknown) =>
	new CaptureError({
		...(cause === undefined ? {} : { cause }),
		message: cause === undefined ? message : `${message}\n${describe_cause(cause)}`,
	});

const append_diagnostics = (
	error: CaptureError,
	diagnostics: readonly string[],
	browser: Browser,
) => {
	const details = [...diagnostics];
	if (!browser.isConnected()) details.push("browser: disconnected");
	if (details.length === 0) return error;

	return new CaptureError({
		cause: error.cause ?? error,
		message: `${error.message}\nPage diagnostics:\n${details.map((entry) => `- ${entry}`).join("\n")}`,
	});
};

const truncate = (value: string, length = diagnostic_length) =>
	value.length <= length ? value : `${value.slice(0, length)}…`;

const start_diagnostics = (page: Page) => {
	const entries: string[] = [];
	const add = (entry: string) => {
		if (entries.length < diagnostic_limit) entries.push(truncate(entry));
	};
	const on_console = (message: ConsoleMessage) => {
		if (message.type() === "error" || message.type() === "warning") {
			add(`console.${message.type()}: ${message.text()}`);
		}
	};
	const on_crash = () => add("page: crashed");
	const on_page_error = (cause: Error) => add(`pageerror: ${describe_cause(cause)}`);
	const on_request_failed = (request: Request) =>
		add(
			`requestfailed: ${request.method()} ${request.url()} (${request.failure()?.errorText ?? "unknown error"})`,
		);
	const on_response = (response: Response) => {
		if (response.status() >= 400) {
			add(`response: ${response.status()} ${response.statusText()} ${response.url()}`);
		}
	};

	page.on("console", on_console);
	page.on("crash", on_crash);
	page.on("pageerror", on_page_error);
	page.on("requestfailed", on_request_failed);
	page.on("response", on_response);

	return {
		entries,
		stop: () => {
			page.off("console", on_console);
			page.off("crash", on_crash);
			page.off("pageerror", on_page_error);
			page.off("requestfailed", on_request_failed);
			page.off("response", on_response);
		},
	};
};

const LaunchBrowser = (provider: OgBrowserProvider) =>
	Effect.tryPromise({
		try: () => provider.launch(),
		catch: (cause) => capture_error("Could not launch Chromium.", cause),
	});

const AcquireBrowser = (provider: OgBrowserProvider) =>
	Effect.acquireRelease(LaunchBrowser(provider), (browser) =>
		Effect.promise(async () => {
			if (browser.isConnected()) await browser.close().catch(() => undefined);
		}),
	);

const AcquireContext = (browser: Browser, options: BrowserCaptureOptions) =>
	Effect.acquireRelease(
		Effect.tryPromise({
			try: () =>
				browser.newContext({
					deviceScaleFactor: 1,
					serviceWorkers: "block",
					viewport: { height: options.height, width: options.width },
				}),
			catch: (cause) => capture_error("Could not create a browser context.", cause),
		}),
		(context) => Effect.promise(() => context.close().catch(() => undefined)),
	);

const AcquirePage = (context: BrowserContext) =>
	Effect.acquireRelease(
		Effect.tryPromise({
			try: () => context.newPage(),
			catch: (cause) => capture_error("Could not open a page in the capture context.", cause),
		}),
		(page) =>
			Effect.promise(async () => {
				if (!page.isClosed()) await page.close().catch(() => undefined);
			}),
	);

const Navigate = (page: Page, request: CaptureRequest) =>
	Effect.gen(function* () {
		const response = yield* Effect.tryPromise({
			try: () => page.goto(request.url, { waitUntil: "load" }),
			catch: (cause) => capture_error(`Could not load "${request.url}".`, cause),
		});

		if (response?.ok()) return response;

		const body = response ? yield* Effect.promise(() => response.text().catch(() => "")) : "";
		const status = response
			? `${response.status()} ${response.statusText()}`.trim()
			: "no response";
		const excerpt = body.trim().replace(/\s+/g, " ");
		return yield* Effect.fail(
			capture_error(
				`Capture route "${request.url}" returned ${status}.${
					excerpt ? `\nResponse body: ${truncate(excerpt, response_body_length)}` : ""
				}`,
			),
		);
	});

const SettlePage = (page: Page, request: CaptureRequest) =>
	Effect.tryPromise({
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
		catch: (cause) => capture_error(`The page did not settle for "${request.url}".`, cause),
	});

const CapturePage = (page: Page, request: CaptureRequest) =>
	Effect.gen(function* () {
		yield* Navigate(page, request);
		yield* SettlePage(page, request);
		return yield* Effect.tryPromise({
			try: () => page.screenshot({ animations: "disabled", type: "png" }),
			catch: (cause) => capture_error(`Could not capture "${request.url}".`, cause),
		});
	});

const UsePage = <Value>(
	pool: Pool.Pool<Page, CaptureError>,
	browser: Browser,
	use: (page: Page) => Effect.Effect<Value, CaptureError>,
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const page = yield* pool.get;
			const diagnostics = start_diagnostics(page);
			return yield* use(page).pipe(
				Effect.mapError((error) => append_diagnostics(error, diagnostics.entries, browser)),
				Effect.onError(() => pool.invalidate(page)),
				Effect.ensuring(Effect.sync(diagnostics.stop)),
			);
		}),
	);

export const BrowserCaptureLive = (options: BrowserCaptureOptions) =>
	Layer.scoped(
		BrowserCapture,
		Effect.gen(function* () {
			const browser = yield* AcquireBrowser(options.provider);
			const context = yield* AcquireContext(browser, options);
			const pool = yield* Pool.make({
				acquire: AcquirePage(context),
				size: options.concurrency,
			});

			return {
				Capture: (request: CaptureRequest) =>
					UsePage(pool, browser, (page) => CapturePage(page, request)),
				Warm: (request: CaptureRequest) =>
					UsePage(pool, browser, (page) => Navigate(page, request).pipe(Effect.asVoid)),
			};
		}),
	);
