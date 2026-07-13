import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const playwright_cache = join(tmpdir(), "svelte-build-og-empty-playwright-cache");
await rm(playwright_cache, { force: true, recursive: true });
process.env.BUILD_OG_BROWSER = "serverless";
process.env.PLAYWRIGHT_BROWSERS_PATH = playwright_cache;

await import("./build-fixture.ts");
