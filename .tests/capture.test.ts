import { EventEmitter } from "node:events";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import type { Browser, BrowserContext, Page, Response } from "playwright-core";
import { BrowserCapture, BrowserCaptureLive } from "../src/capture.ts";
import type { OgBrowserProvider } from "../src/types.ts";

const create_fake_browser = (
	options: {
		readonly body?: string;
		readonly screenshot_delay?: number;
		readonly status?: number;
	} = {},
) => {
	const state = {
		browser_closes: 0,
		context_closes: 0,
		contexts: 0,
		launches: 0,
		max_screenshots: 0,
		page_closes: 0,
		pages: 0,
		screenshots: 0,
	};
	let connected = true;

	const create_page = () => {
		const events = new EventEmitter();
		let closed = false;
		const response = {
			ok: () => (options.status ?? 200) < 400,
			status: () => options.status ?? 200,
			statusText: () => ((options.status ?? 200) < 400 ? "OK" : "Internal Server Error"),
			text: () => Promise.resolve(options.body ?? ""),
			url: () => "http://capture.localhost/og/card",
		} as Response;
		const page = {
			close: async () => {
				if (closed) return;
				closed = true;
				state.page_closes += 1;
			},
			evaluate: () => Promise.resolve(),
			goto: () => {
				events.emit("response", response);
				return Promise.resolve(response);
			},
			isClosed: () => closed,
			off: (event: string, listener: (...arguments_: unknown[]) => void) => {
				events.off(event, listener);
				return page;
			},
			on: (event: string, listener: (...arguments_: unknown[]) => void) => {
				events.on(event, listener);
				return page;
			},
			screenshot: async () => {
				state.screenshots += 1;
				state.max_screenshots = Math.max(state.max_screenshots, state.screenshots);
				await new Promise((resolve) => setTimeout(resolve, options.screenshot_delay ?? 0));
				state.screenshots -= 1;
				return Buffer.from("png");
			},
		} as unknown as Page;
		return page;
	};

	const context = {
		close: async () => {
			state.context_closes += 1;
		},
		newPage: () => {
			state.pages += 1;
			return Promise.resolve(create_page());
		},
	} as BrowserContext;
	const browser = {
		close: async () => {
			connected = false;
			state.browser_closes += 1;
		},
		isConnected: () => connected,
		newContext: () => {
			state.contexts += 1;
			return Promise.resolve(context);
		},
	} as Browser;
	const provider: OgBrowserProvider = {
		launch: () => {
			state.launches += 1;
			return Promise.resolve(browser);
		},
	};

	return { provider, state };
};

it.effect("reuses one page in one browser context for sequential captures", () => {
	const { provider, state } = create_fake_browser();
	return Effect.scoped(
		Effect.gen(function* () {
			const capture = yield* BrowserCapture;
			for (let index = 0; index < 3; index += 1) {
				yield* capture.Capture({ url: `http://capture.localhost/og/${index}` });
			}
		}).pipe(
			Effect.provide(
				BrowserCaptureLive({ concurrency: 1, height: 630, provider, width: 1_200 }),
			),
		),
	).pipe(
		Effect.andThen(
			Effect.sync(() => {
				expect(state.launches).toBe(1);
				expect(state.contexts).toBe(1);
				expect(state.pages).toBe(1);
				expect(state.page_closes).toBe(1);
				expect(state.context_closes).toBe(1);
				expect(state.browser_closes).toBe(1);
			}),
		),
	);
});

it.effect("bounds concurrent captures to the configured page pool", () => {
	const { provider, state } = create_fake_browser({ screenshot_delay: 20 });
	return Effect.scoped(
		Effect.gen(function* () {
			const capture = yield* BrowserCapture;
			yield* Effect.all(
				[0, 1, 2, 3].map((index) =>
					capture.Capture({ url: `http://capture.localhost/og/${index}` }),
				),
				{ concurrency: "unbounded" },
			);
		}).pipe(
			Effect.provide(
				BrowserCaptureLive({ concurrency: 2, height: 630, provider, width: 1_200 }),
			),
		),
	).pipe(
		Effect.andThen(
			Effect.sync(() => {
				expect(state.pages).toBe(2);
				expect(state.max_screenshots).toBe(2);
			}),
		),
	);
});

it.effect("reports route responses and a bounded response body", () => {
	const { provider } = create_fake_browser({ body: "broken ".repeat(500), status: 500 });
	return Effect.scoped(
		Effect.gen(function* () {
			const capture = yield* BrowserCapture;
			const error = yield* capture
				.Capture({ url: "http://capture.localhost/og/card" })
				.pipe(Effect.flip);

			expect(error.message).toContain("500 Internal Server Error");
			expect(error.message).toContain("Response body: broken");
			expect(error.message).toContain("Page diagnostics:");
			expect(error.message.length).toBeLessThan(3_000);
		}).pipe(
			Effect.provide(
				BrowserCaptureLive({ concurrency: 1, height: 630, provider, width: 1_200 }),
			),
		),
	);
});
