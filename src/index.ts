/**
 * Registry augmented by `svelte-build-og/vite` from configured named inputs.
 *
 * @since 0.1.0
 */
export interface SvelteBuildOgInputs {}

type InputName = Extract<keyof SvelteBuildOgInputs, string>;
type InputParameters<Name extends InputName> = SvelteBuildOgInputs[Name];
type ResolveArguments<Name extends InputName> = [InputParameters<Name>] extends [never]
	? [name: Name]
	: {} extends InputParameters<Name>
		? [name: Name, parameters?: InputParameters<Name>]
		: [name: Name, parameters: InputParameters<Name>];

/**
 * Resolves a configured named input to its generated public image path.
 *
 * @since 0.1.0
 * @param arguments_ The configured input name and its inferred route parameters.
 * @returns The public image path generated for the input.
 */
export const resolved = <Name extends InputName>(...arguments_: ResolveArguments<Name>): string => {
	void arguments_;
	throw new Error("resolved() must be transformed by the svelte-build-og Vite plugin.");
};
