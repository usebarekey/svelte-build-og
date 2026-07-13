const generated_types_include = "./svelte-build-og/generated.d.ts";

type SvelteKitTsconfig = Record<string, unknown> & {
	include?: unknown;
};

/**
 * Registers build-og's generated declaration with SvelteKit's generated TypeScript config.
 *
 * Pass this function to `kit.typescript.config`. The config is mutated in place, as recommended
 * by SvelteKit, and returned for compositors that expect a value.
 *
 * @since 0.3.0
 * @param config SvelteKit's generated TypeScript configuration.
 * @returns The same configuration with build-og's declaration included once.
 */
export const include_og_types = <Config extends SvelteKitTsconfig>(config: Config): Config => {
	if (
		!Array.isArray(config.include) ||
		!config.include.every((entry) => typeof entry === "string")
	) {
		throw new TypeError(
			"SvelteKit's generated TypeScript config must contain a string include array.",
		);
	}

	if (!config.include.includes(generated_types_include)) {
		config.include.push(generated_types_include);
	}

	return config;
};
