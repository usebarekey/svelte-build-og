import { spawn } from "node:child_process";
import { access, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import sharp from "sharp";

const fixture_directory = fileURLToPath(new URL("fixtures/app", import.meta.url));
const tsgo_path = fileURLToPath(
	new URL("../node_modules/@typescript/native-preview/bin/tsgo", import.meta.url),
);
const command = process.platform === "win32" ? (process.env.ComSpec ?? "cmd.exe") : "vp";
const arguments_ = process.platform === "win32" ? ["/d", "/s", "/c", "vp build"] : ["build"];

const CleanFixture = Effect.tryPromise({
	try: () =>
		Promise.all(
			[".generated", "build", "node_modules/.vite"].map((path) =>
				rm(`${fixture_directory}/${path}`, { force: true, recursive: true }),
			),
		),
	catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
});

const BuildFixture = Effect.async<void, Error>((resume) => {
	const child = spawn(command, arguments_, {
		cwd: fixture_directory,
		stdio: "inherit",
	});

	child.once("error", (cause) => resume(Effect.fail(cause)));
	child.once("exit", (code) => {
		if (code === 0) {
			resume(Effect.void);
			return;
		}
		resume(Effect.fail(new Error(`Fixture build exited with code ${code ?? "unknown"}.`)));
	});
});

const CheckFixture = Effect.async<void, Error>((resume) => {
	const child = spawn(
		process.execPath,
		[
			tsgo_path,
			"--project",
			".generated/svelte-kit/tsconfig.json",
			"--allowImportingTsExtensions",
			"--noEmit",
			"--skipLibCheck",
		],
		{
			cwd: fixture_directory,
			stdio: "inherit",
		},
	);

	child.once("error", (cause) => resume(Effect.fail(cause)));
	child.once("exit", (code) => {
		if (code === 0) {
			resume(Effect.void);
			return;
		}
		resume(Effect.fail(new Error(`Fixture typecheck exited with code ${code ?? "unknown"}.`)));
	});
});

const VerifyPublicExports = Effect.async<void, Error>((resume) => {
	const child = spawn(
		process.execPath,
		[
			"--input-type=module",
			"--eval",
			'import { include_og_types, og, serverless_chromium } from "svelte-build-og/vite"; if (!include_og_types || !og || !serverless_chromium) process.exit(1);',
		],
		{ cwd: fixture_directory, stdio: "inherit" },
	);

	child.once("error", (cause) => resume(Effect.fail(cause)));
	child.once("exit", (code) => {
		if (code === 0) {
			resume(Effect.void);
			return;
		}
		resume(
			Effect.fail(new Error(`Public export check exited with code ${code ?? "unknown"}.`)),
		);
	});
});

const VerifyImage = (relative_path: string) =>
	Effect.tryPromise({
		try: async () => {
			const metadata = await sharp(`${fixture_directory}/${relative_path}`).metadata();
			if (metadata.format !== "png" || metadata.width !== 600 || metadata.height !== 315) {
				throw new Error(`${relative_path} was not emitted as a 600x315 PNG.`);
			}
		},
		catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
	});

const VerifyHtml = Effect.tryPromise({
	try: async () => {
		const html = await readFile(`${fixture_directory}/build/index.html`, "utf8");
		if (!html.includes("./og/docs/ser/intro.png") || !html.includes("./og/home.png")) {
			throw new Error(
				"The fixture did not resolve its named OG inputs into public image paths.",
			);
		}
	},
	catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
});

const VerifyGeneratedTypes = Effect.tryPromise({
	try: async () => {
		const declaration = await readFile(
			`${fixture_directory}/.generated/svelte-kit/svelte-build-og/generated.d.ts`,
			"utf8",
		);
		if (!declaration.includes("interface SvelteBuildOgInputs")) {
			throw new Error("The fixture did not generate its named input declaration.");
		}

		const tsconfig = JSON.parse(
			await readFile(`${fixture_directory}/.generated/svelte-kit/tsconfig.json`, "utf8"),
		) as { include?: unknown };
		if (
			!Array.isArray(tsconfig.include) ||
			!tsconfig.include.includes("./svelte-build-og/generated.d.ts")
		) {
			throw new Error("The fixture did not register generated input types with SvelteKit.");
		}
	},
	catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
});

const Main = Effect.gen(function* () {
	yield* CleanFixture;
	yield* VerifyPublicExports;
	yield* BuildFixture;
	yield* CheckFixture;
	yield* Effect.all([
		VerifyGeneratedTypes,
		VerifyImage("build/og/home.png"),
		VerifyImage("build/og/retry.png"),
		VerifyImage("build/og/docs/ser/installation.png"),
		VerifyImage("build/og/docs/ser/intro.png"),
		VerifyHtml,
	]);

	if (process.env.BUILD_OG_BROWSER === "serverless" && process.env.PLAYWRIGHT_BROWSERS_PATH) {
		const playwright_cache = process.env.PLAYWRIGHT_BROWSERS_PATH;
		const cache_exists = yield* Effect.promise(() =>
			access(playwright_cache).then(
				() => true,
				() => false,
			),
		);
		if (cache_exists) {
			return yield* Effect.fail(
				new Error(`Serverless capture unexpectedly populated ${playwright_cache}.`),
			);
		}
	}
});

await Effect.runPromise(Main);
