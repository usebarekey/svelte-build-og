import { Effect } from "effect";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { NormalizedOptions, RouteParameter } from "./types.ts";

const render_parameters = (parameters: readonly RouteParameter[]) =>
	parameters.length === 0
		? "never"
		: `{ ${parameters
				.map(
					(parameter) =>
						`readonly ${parameter.name}${parameter.optional ? "?" : ""}: string`,
				)
				.join("; ")} }`;

const render_property = (name: string) =>
	/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);

export const render_generated_types = (options: NormalizedOptions) =>
	`${[
		'declare module "svelte-build-og" {',
		"\tinterface SvelteBuildOgInputs {",
		...Object.entries(options.input).map(
			([name, input]) =>
				`\t\treadonly ${render_property(name)}: ${render_parameters(input.parameters)};`,
		),
		"\t}",
		"",
		"\ttype SvelteBuildOgInputName = Extract<keyof SvelteBuildOgInputs, string>;",
		"\ttype SvelteBuildOgInputParameters<Name extends SvelteBuildOgInputName> =",
		"\t\tSvelteBuildOgInputs[Name];",
		"\ttype SvelteBuildOgResolveArguments<Name extends SvelteBuildOgInputName> = [",
		"\t\tSvelteBuildOgInputParameters<Name>,",
		"\t] extends [never]",
		"\t\t? [name: Name]",
		"\t\t: {} extends SvelteBuildOgInputParameters<Name>",
		"\t\t\t? [name: Name, parameters?: SvelteBuildOgInputParameters<Name>]",
		"\t\t\t: [name: Name, parameters: SvelteBuildOgInputParameters<Name>];",
		"",
		"\t/** Resolves a named input to its generated public image path. */",
		"\texport function resolved<Name extends SvelteBuildOgInputName>(",
		"\t\t...arguments_: SvelteBuildOgResolveArguments<Name>",
		"\t): string;",
		"}",
		"",
	].join("\n")}`;

export const WriteGeneratedTypes = (root: string, options: NormalizedOptions) =>
	Effect.gen(function* () {
		const output_path = resolve(root, options.types_file);
		const content = render_generated_types(options);
		const current = yield* Effect.tryPromise(() => readFile(output_path, "utf8")).pipe(
			Effect.catchAll(() => Effect.succeed("")),
		);
		if (current === content) return output_path;

		yield* Effect.tryPromise(() => mkdir(dirname(output_path), { recursive: true }));
		yield* Effect.tryPromise(() => writeFile(output_path, content, "utf8"));
		return output_path;
	});
