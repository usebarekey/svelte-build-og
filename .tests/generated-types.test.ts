import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { WriteGeneratedTypes } from "../src/generated-types.ts";
import { ResolveOptions } from "../src/registry.ts";
import { include_og_types } from "../src/sveltekit-types.ts";

const TestDirectory = Effect.acquireRelease(
	Effect.tryPromise(() => mkdtemp(join(tmpdir(), "svelte-build-og-types-"))),
	(directory) => Effect.promise(() => rm(directory, { force: true, recursive: true })),
);

it.effect("keeps generated input types inside SvelteKit's output directory", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const root = yield* TestDirectory;
			const legacy_types_file = "src/generated/build-og.d.ts";
			const legacy_path = join(root, legacy_types_file);
			const sveltekit_out_dir = ".custom-svelte-kit";
			const sveltekit_directory = join(root, sveltekit_out_dir);
			yield* Effect.tryPromise(() => mkdir(dirname(legacy_path), { recursive: true }));
			yield* Effect.tryPromise(() => writeFile(legacy_path, "stale declaration", "utf8"));
			yield* Effect.tryPromise(() => mkdir(sveltekit_directory, { recursive: true }));

			const options = yield* ResolveOptions({
				input: { docs: "/og/docs" },
				sveltekit_out_dir,
				types_file: legacy_types_file,
			});
			const output_path = yield* WriteGeneratedTypes(root, options);

			expect(output_path).toBe(
				join(sveltekit_directory, "svelte-build-og", "generated.d.ts"),
			);
			expect(yield* Effect.tryPromise(() => readFile(output_path, "utf8"))).toContain(
				"readonly docs: never",
			);
			expect(
				yield* Effect.promise(() =>
					access(legacy_path).then(
						() => true,
						() => false,
					),
				),
			).toBe(false);

			const tsconfig = { compilerOptions: {}, include: ["ambient.d.ts"] };
			expect(include_og_types(tsconfig)).toBe(tsconfig);
			expect(include_og_types(tsconfig).include).toEqual([
				"ambient.d.ts",
				"./svelte-build-og/generated.d.ts",
			]);
		}),
	),
);
