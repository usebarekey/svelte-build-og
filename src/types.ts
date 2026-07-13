import type { AvifOptions, PngOptions, WebpOptions } from "sharp";
import type { Browser } from "playwright-core";

/**
 * Supplies the Playwright browser used for route capture.
 *
 * The plugin owns the returned browser and closes it when capture finishes.
 *
 * @since 0.2.0
 */
export type OgBrowserProvider = {
	readonly launch: () => Promise<Browser>;
};

/**
 * Controls how capture work is scheduled.
 *
 * @since 0.2.0
 */
export type OgCaptureOptions = {
	/** Number of pages kept in the shared browser context. Defaults to one. */
	readonly concurrency?: number;
};

/**
 * Route parameters supplied by an input's `entries` function.
 *
 * @since 0.1.0
 */
export type OgEntry = Readonly<Record<string, string>>;

/**
 * Produces the route parameters that should be captured for a dynamic input.
 *
 * @since 0.1.0
 */
export type OgEntries = () => Iterable<OgEntry> | Promise<Iterable<OgEntry>>;

/**
 * A static capture route or a dynamic route paired with its build entries.
 *
 * @since 0.1.0
 */
export type OgInput =
	| `/${string}`
	| {
			readonly entries: OgEntries;
			readonly link: `/${string}`;
	  };

/**
 * A Sharp-backed output format and its format-specific encoding options.
 *
 * @since 0.1.0
 */
export type OgFormat =
	| { readonly file: "png"; readonly opts?: Omit<PngOptions, "force"> }
	| { readonly file: "webp"; readonly opts?: Omit<WebpOptions, "force"> }
	| { readonly file: "avif"; readonly opts?: Omit<AvifOptions, "force"> };

/**
 * Configuration accepted by the `svelte-build-og` Vite plugin.
 *
 * @since 0.1.0
 */
export type OgOptions = {
	/** Browser launcher. Defaults to locally installed Playwright Chromium. */
	readonly browser?: OgBrowserProvider;
	/** Capture scheduling and resource limits. */
	readonly capture?: OgCaptureOptions;
	/** Output encoding. Defaults to PNG without an additional Sharp pass. */
	readonly format?: OgFormat;
	/** Named routes available to the application-side `resolved` function. */
	readonly input: Readonly<Record<string, OgInput>>;
	/** Capture dimensions in CSS pixels. Defaults to 1200 by 630. */
	readonly size?: {
		readonly x: number;
		readonly y: number;
	};
	/** SvelteKit's `kit.outDir` relative to the Vite root. Defaults to `.svelte-kit`. */
	readonly sveltekit_out_dir?: string;
	/**
	 * The 0.2 generated declaration, relative to the Vite root, to remove after writing its replacement.
	 *
	 * @deprecated Omit after the first successful 0.3 Vite start.
	 */
	readonly types_file?: string;
};

export type RuntimeInput = {
	readonly link: string;
};

export type RuntimeManifest = {
	readonly extension: "png" | "webp" | "avif";
	readonly inputs: Readonly<Record<string, RuntimeInput>>;
};

export type NormalizedInput = RuntimeInput & {
	readonly entries?: OgEntries;
	readonly parameters: readonly RouteParameter[];
};

export type RouteParameter = {
	readonly name: string;
	readonly optional: boolean;
};

export type NormalizedOptions = {
	readonly browser: OgBrowserProvider;
	readonly capture: {
		readonly concurrency: number;
	};
	readonly format: OgFormat;
	readonly input: Readonly<Record<string, NormalizedInput>>;
	readonly size: {
		readonly height: number;
		readonly width: number;
	};
	readonly legacy_types_file: string;
	readonly sveltekit_out_dir: string;
};

export type ExpandedInput = {
	readonly capture_path: string;
	readonly name: string;
	readonly output_path: string;
};
