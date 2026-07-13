import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium, type LaunchOptions } from "playwright-core";
import type { OgBrowserProvider } from "./types.ts";

/**
 * Playwright launch options plus control over the local Chromium installer fallback.
 *
 * @since 0.2.0
 */
export type PlaywrightChromiumOptions = LaunchOptions & {
	/** Install Playwright Chromium when its executable is missing. Defaults to true. */
	readonly install?: boolean;
};

/**
 * The part of `@sparticuz/chromium` needed by the serverless adapter.
 *
 * @since 0.2.0
 */
export type ServerlessChromiumRuntime = {
	readonly args: readonly string[];
	readonly executablePath: string | (() => Promise<string>);
	readonly headless?: boolean;
};

const require = createRequire(import.meta.url);

const install_chromium = () =>
	new Promise<void>((resolve, reject) => {
		let install_script: string;

		try {
			const package_directory = dirname(require.resolve("playwright-core/package.json"));
			install_script = join(package_directory, "cli.js");
		} catch (cause) {
			reject(new Error("Could not locate Playwright's Chromium installer.", { cause }));
			return;
		}

		const child = spawn(process.execPath, [install_script, "install", "chromium"], {
			stdio: "inherit",
		});
		child.once("error", (cause) =>
			reject(new Error("Could not start the Chromium installer.", { cause })),
		);
		child.once("exit", (code) => {
			if (code === 0) {
				resolve();
				return;
			}
			reject(new Error(`The Chromium installer exited with code ${code ?? "unknown"}.`));
		});
	});

const is_missing_chromium = (cause: unknown) =>
	cause instanceof Error &&
	(cause.message.includes("Executable doesn't exist") ||
		cause.message.includes("playwright install"));

/**
 * Uses Playwright's Chromium distribution and optionally installs it when missing.
 *
 * @param options - Playwright launch options and installer behavior.
 * @returns A browser provider backed by Playwright Chromium.
 * @since 0.2.0
 */
export const playwright_chromium = (options: PlaywrightChromiumOptions = {}): OgBrowserProvider => {
	const { install = true, ...launch_options } = options;

	return {
		launch: async () => {
			try {
				return await chromium.launch(launch_options);
			} catch (cause) {
				if (!install || !is_missing_chromium(cause)) throw cause;
				await install_chromium();
				return chromium.launch(launch_options);
			}
		},
	};
};

/**
 * Adapts `@sparticuz/chromium` or another compatible serverless Chromium runtime.
 *
 * @param runtime - The serverless Chromium runtime to launch.
 * @param options - Additional Playwright launch options.
 * @returns A browser provider backed by the supplied serverless runtime.
 * @since 0.2.0
 */
export const serverless_chromium = (
	runtime: ServerlessChromiumRuntime,
	options: Omit<LaunchOptions, "executablePath"> = {},
): OgBrowserProvider => ({
	launch: async () => {
		const executable_path =
			typeof runtime.executablePath === "string"
				? runtime.executablePath
				: await runtime.executablePath();
		return chromium.launch({
			...options,
			args: [...runtime.args, ...(options.args ?? [])],
			executablePath: executable_path,
			headless: options.headless ?? runtime.headless ?? true,
		});
	},
});
