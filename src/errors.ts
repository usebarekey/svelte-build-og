import { Data } from "effect";

export class ConfigurationError extends Data.TaggedError("ConfigurationError")<{
	readonly message: string;
}> {}

export class CaptureError extends Data.TaggedError("CaptureError")<{
	readonly cause?: unknown;
	readonly message: string;
}> {}
