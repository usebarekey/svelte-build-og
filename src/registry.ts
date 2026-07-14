import { Effect } from "effect";
import { posix, win32 } from "node:path";
import { playwright_chromium } from "./browser.ts";
import { ConfigurationError } from "./errors.ts";
import type {
	ExpandedInput,
	NormalizedInput,
	NormalizedOptions,
	OgEntry,
	OgOptions,
	RuntimeManifest,
} from "./types.ts";

const required_parameter_pattern = /^\[([A-Za-z_][A-Za-z0-9_]*)(?:=[^\]]+)?\]$/;
const optional_parameter_pattern = /^\[\[([A-Za-z_][A-Za-z0-9_]*)(?:=[^\]]+)?\]\]$/;
const rest_parameter_pattern = /^\[\.\.\.([A-Za-z_][A-Za-z0-9_]*)(?:=[^\]]+)?\]$/;

const fail_configuration = (message: string) => Effect.fail(new ConfigurationError({ message }));

const windows_drive_path_pattern = /^[A-Za-z]:/;
const is_project_relative_path = (path: string) =>
	!posix.isAbsolute(path) &&
	!win32.isAbsolute(path) &&
	!windows_drive_path_pattern.test(path) &&
	!path.split(/[/\\]/).includes("..");

const is_unsafe_path_segment = (segment: string) =>
	segment === "." || segment === ".." || segment.includes("/") || segment.includes("\\");

const parse_segment = (segment: string) => {
	const rest_match = rest_parameter_pattern.exec(segment);
	if (rest_match) return { kind: "rest" as const, name: rest_match[1] };

	const optional_match = optional_parameter_pattern.exec(segment);
	if (optional_match) return { kind: "optional" as const, name: optional_match[1] };

	const required_match = required_parameter_pattern.exec(segment);
	if (required_match) return { kind: "required" as const, name: required_match[1] };

	return { kind: "static" as const, value: segment };
};

export const get_parameter_names = (link: string): readonly string[] =>
	get_parameters(link).map((parameter) => parameter.name);

const get_parameters = (link: string) =>
	link
		.split("/")
		.map(parse_segment)
		.flatMap((segment) =>
			segment.kind === "static"
				? []
				: [{ name: segment.name, optional: segment.kind !== "required" }],
		);

export const ResolveOptions = (options: OgOptions) =>
	Effect.gen(function* () {
		if (!options || typeof options !== "object") {
			return yield* fail_configuration("og() requires an options object.");
		}

		if (!options.input || Object.keys(options.input).length === 0) {
			return yield* fail_configuration("og() requires at least one named input.");
		}

		const format = options.format ?? { file: "png" };
		if (!format || !["png", "webp", "avif"].includes(format.file)) {
			return yield* fail_configuration('format.file must be "png", "webp", or "avif".');
		}

		const size = options.size ?? { x: 1200, y: 630 };
		if (!Number.isInteger(size.x) || size.x <= 0) {
			return yield* fail_configuration("size.x must be a positive integer.");
		}
		if (!Number.isInteger(size.y) || size.y <= 0) {
			return yield* fail_configuration("size.y must be a positive integer.");
		}

		const browser = options.browser ?? playwright_chromium();
		if (!browser || typeof browser !== "object" || typeof browser.launch !== "function") {
			return yield* fail_configuration("browser must provide a launch function.");
		}

		const concurrency = options.capture?.concurrency ?? 1;
		if (!Number.isInteger(concurrency) || concurrency <= 0) {
			return yield* fail_configuration("capture.concurrency must be a positive integer.");
		}

		const sveltekit_out_dir = options.sveltekit_out_dir ?? ".svelte-kit";
		if (
			typeof sveltekit_out_dir !== "string" ||
			sveltekit_out_dir.length === 0 ||
			!is_project_relative_path(sveltekit_out_dir)
		) {
			return yield* fail_configuration(
				"sveltekit_out_dir must be a non-empty path inside the Vite root.",
			);
		}

		const legacy_types_file = options.types_file ?? "src/.svelte-build-og/generated.d.ts";
		if (
			typeof legacy_types_file !== "string" ||
			legacy_types_file.length === 0 ||
			!is_project_relative_path(legacy_types_file)
		) {
			return yield* fail_configuration(
				"types_file must identify a 0.2 generated declaration inside the Vite root.",
			);
		}

		const normalized_input: Record<string, NormalizedInput> = Object.create(null);

		for (const [name, input] of Object.entries(options.input)) {
			if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(name)) {
				return yield* fail_configuration(`Input name "${name}" is not a valid identifier.`);
			}

			if (
				typeof input !== "string" &&
				(!input || typeof input !== "object" || typeof input.entries !== "function")
			) {
				return yield* fail_configuration(
					`Input "${name}" must be a route string or an object with link and entries.`,
				);
			}

			const link = typeof input === "string" ? input : input.link;
			if (typeof link !== "string") {
				return yield* fail_configuration(`Input "${name}" must provide a string link.`);
			}
			if (
				!link.startsWith("/") ||
				link.includes("?") ||
				link.includes("#") ||
				link.includes("\\")
			) {
				return yield* fail_configuration(
					`Input "${name}" must use an absolute pathname without a query, hash, or backslash.`,
				);
			}
			const decoded_segments: string[] = [];
			for (const segment of link.split("/")) {
				try {
					decoded_segments.push(decodeURIComponent(segment));
				} catch {
					return yield* fail_configuration(
						`Input "${name}" contains a route segment that is not valid URL text.`,
					);
				}
			}
			if (decoded_segments.some(is_unsafe_path_segment)) {
				return yield* fail_configuration(
					`Input "${name}" contains an unsafe path segment.`,
				);
			}
			if (
				link
					.split("/")
					.some(
						(segment) =>
							parse_segment(segment).kind === "static" &&
							(segment.includes("[") || segment.includes("]")),
					)
			) {
				return yield* fail_configuration(
					`Input "${name}" uses an unsupported embedded or malformed route parameter.`,
				);
			}

			const parameters = get_parameters(link);
			const parameter_names = parameters.map((parameter) => parameter.name);
			if (new Set(parameter_names).size !== parameter_names.length) {
				return yield* fail_configuration(
					`Input "${name}" declares the same route parameter more than once.`,
				);
			}
			if (typeof input === "string" && parameter_names.length > 0) {
				return yield* fail_configuration(
					`Dynamic input "${name}" requires an entries function.`,
				);
			}

			normalized_input[name] = {
				...(typeof input === "string" ? {} : { entries: input.entries }),
				link: link === "/" ? link : link.replace(/\/$/, ""),
				parameters,
			};
		}

		return {
			browser,
			capture: { concurrency },
			format,
			input: normalized_input,
			legacy_types_file,
			size: { height: size.y, width: size.x },
			sveltekit_out_dir,
		} satisfies NormalizedOptions;
	});

export const resolve_capture_path = (link: string, entry: OgEntry): string => {
	const provided_names = Object.keys(entry).sort();
	const expected_names = [...get_parameter_names(link)].sort();
	const extra_names = provided_names.filter((name) => !expected_names.includes(name));
	if (extra_names.length > 0) {
		throw new ConfigurationError({
			message: `Unexpected route parameter${extra_names.length === 1 ? "" : "s"}: ${extra_names.join(", ")}.`,
		});
	}

	const output_segments: string[] = [];
	for (const raw_segment of link.split("/")) {
		if (!raw_segment) continue;
		const segment = parse_segment(raw_segment);
		if (segment.kind === "static") {
			output_segments.push(segment.value);
			continue;
		}

		const value = entry[segment.name];
		if ((segment.kind === "optional" || segment.kind === "rest") && value === undefined) {
			continue;
		}
		if (typeof value !== "string" || value.length === 0) {
			throw new ConfigurationError({
				message: `Missing route parameter "${segment.name}" for "${link}".`,
			});
		}

		if (segment.kind === "rest") {
			const parts = value.split("/");
			if (parts.some((part) => !part || is_unsafe_path_segment(part))) {
				throw new ConfigurationError({
					message: `Rest parameter "${segment.name}" contains an unsafe path.`,
				});
			}
			output_segments.push(...parts.map(encodeURIComponent));
			continue;
		}

		if (is_unsafe_path_segment(value)) {
			throw new ConfigurationError({
				message: `Route parameter "${segment.name}" contains an unsafe path segment.`,
			});
		}
		output_segments.push(encodeURIComponent(value));
	}

	return `/${output_segments.join("/")}`;
};

const ResolveCapturePath = (link: string, entry: OgEntry) =>
	Effect.try({
		try: () => resolve_capture_path(link, entry),
		catch: (cause) =>
			cause instanceof ConfigurationError
				? cause
				: new ConfigurationError({
						message: `Could not resolve "${link}": ${String(cause)}`,
					}),
	});

export const ExpandInputs = (options: NormalizedOptions) =>
	Effect.gen(function* () {
		const expanded: ExpandedInput[] = [];
		const output_paths = new Set<string>();

		for (const [name, input] of Object.entries(options.input)) {
			const entries = input.entries
				? Array.from(
						yield* Effect.tryPromise({
							try: () => Promise.resolve(input.entries!()),
							catch: (cause) =>
								new ConfigurationError({
									message: `Could not load entries for input "${name}": ${String(cause)}`,
								}),
						}),
					)
				: [{}];

			for (const entry of entries) {
				const capture_path = yield* ResolveCapturePath(input.link, entry);
				const output_path = `${capture_path}.${options.format.file}`;
				if (output_paths.has(output_path)) {
					return yield* fail_configuration(
						`Multiple entries resolve to "${output_path}".`,
					);
				}
				output_paths.add(output_path);
				expanded.push({ capture_path, name, output_path });
			}
		}

		return expanded;
	});

export const to_runtime_manifest = (options: NormalizedOptions): RuntimeManifest => ({
	extension: options.format.file,
	inputs: Object.fromEntries(
		Object.entries(options.input).map(([name, input]) => [name, { link: input.link }]),
	),
});
