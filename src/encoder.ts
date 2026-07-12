import { Context, Effect, Layer, Match } from "effect";
import sharp from "sharp";
import { CaptureError } from "./errors.ts";
import type { OgFormat } from "./types.ts";

export class ImageEncoder extends Context.Tag("svelte-build-og/ImageEncoder")<
	ImageEncoder,
	{
		readonly Encode: (png: Buffer, format: OgFormat) => Effect.Effect<Buffer, CaptureError>;
	}
>() {}

const Encode = (png: Buffer, format: OgFormat) =>
	Effect.tryPromise({
		try: () =>
			Match.value(format).pipe(
				Match.when({ file: "png" }, ({ opts }) =>
					opts
						? sharp(png)
								.png({ ...opts, force: true })
								.toBuffer()
						: Promise.resolve(png),
				),
				Match.when({ file: "webp" }, ({ opts }) =>
					sharp(png)
						.webp({ ...opts, force: true })
						.toBuffer(),
				),
				Match.when({ file: "avif" }, ({ opts }) =>
					sharp(png)
						.avif({ ...opts, force: true })
						.toBuffer(),
				),
				Match.exhaustive,
			),
		catch: (cause) =>
			new CaptureError({
				cause,
				message: `Could not encode ${format.file.toUpperCase()} image.`,
			}),
	});

export const ImageEncoderLive = Layer.succeed(ImageEncoder, { Encode });
