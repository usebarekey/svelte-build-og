import { resolve_capture_path } from "./registry.ts";
import type { OgEntry, RuntimeManifest } from "./types.ts";

export type AssetResolver = (path: string) => string;

/**
 * Creates the application-side resolver embedded by the Vite plugin.
 *
 * @since 0.1.0
 * @param manifest The normalized build-time input manifest.
 * @param resolve_asset Resolves an emitted path against SvelteKit's asset base.
 * @returns A resolver from named inputs and parameters to public image paths.
 */
export const create_resolver =
	(manifest: RuntimeManifest, resolve_asset: AssetResolver) =>
	(name: string, parameters: OgEntry = {}): string => {
		if (!Object.hasOwn(manifest.inputs, name)) {
			throw new Error(`Unknown svelte-build-og input "${name}".`);
		}
		const input = manifest.inputs[name];

		const capture_path = resolve_capture_path(input.link, parameters);
		return resolve_asset(`${capture_path}.${manifest.extension}`);
	};
