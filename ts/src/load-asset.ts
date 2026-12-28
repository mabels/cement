import { pathOps } from "./path-ops.js";
import { Result, exception2Result } from "./result.js";
import { runtimeFn } from "./runtime.js";
import { TxtEnDecoderSingleton } from "./txt-en-decoder.js";
import { BuildURI, CoerceURI, URI } from "./uri.js";

interface MockLoadAsset {
  fetch: typeof globalThis.fetch;
  fsReadFile: (fname: string) => Promise<Uint8Array>;
}

function callFetch(mock?: Partial<MockLoadAsset>): typeof globalThis.fetch {
  return mock?.fetch ? mock.fetch : globalThis.fetch;
}

async function callFsReadFile(mock?: Partial<MockLoadAsset>): Promise<MockLoadAsset["fsReadFile"]> {
  if (mock?.fsReadFile) {
    return mock.fsReadFile;
  }
  const fsMod = "node:fs"; // make ts and esbuild happy
  const fs = (await import(fsMod /* @vite-ignore */)) as typeof import("node:fs");
  return (fname: string) => fs.promises.readFile(fname);
}

export interface LoadAssetOptionals {
  readonly fallBackUrl: CoerceURI;
  readonly pathCleaner: (base: string, localPath: string, mode: "fallback" | "normal") => string;
  readonly mock: Partial<MockLoadAsset>;
}

// basePath could fail throw
export type LoadAssetOpts = Partial<LoadAssetOptionals> & { readonly basePath: () => string };

function fallBackBaseUrl(opts: { fallBackUrl?: CoerceURI }): { url?: URL; src: "opts.fallBackUrl" } {
  return { url: opts.fallBackUrl ? URI.from(opts.fallBackUrl).asURL() : undefined, src: "opts.fallBackUrl" };
}

function baseUrlFromOpts(opts: LoadAssetOpts): URL | undefined {
  try {
    return urlDirname(opts.basePath()).asURL();
  } catch (e) {
    return;
  }
}

export function urlDirname(url: CoerceURI): URI {
  const uri = URI.from(url);
  const buri = uri.build();
  return buri.pathname(pathOps.dirname(uri.pathname)).URI();
}

// localPath must stay below the base and is a plain path, not URL text: "a.js?v=1" is a file name.
// A pathCleaner gets the localPath unchanged after that check and is responsible for its result.
export async function loadAsset(localPath: string, opts: LoadAssetOpts): Promise<Result<string>> {
  const baseURL = baseUrlFromOpts(opts);
  const base: {
    url?: URL;
    src: "import.meta.url" | "opts.fallBackUrl";
  } = baseURL ? { url: baseURL, src: "import.meta.url" } : fallBackBaseUrl(opts);
  return await loadAssetReal(base, localPath, opts);
}

async function loadAssetReal(
  baseUrl: { url?: URL; src: "import.meta.url" | "opts.fallBackUrl" },
  localPath: string,
  opts: Partial<LoadAssetOpts>,
): Promise<Result<string>> {
  if (!baseUrl.url) {
    return Result.Err(`base url not found from ${baseUrl.src}`);
  }
  // a pathCleaner gets the localPath as it is and is responsible for its own result
  const rTarget = pathOps.resolveFileWithin(baseUrl.url, localPath);
  if (rTarget.isErr()) {
    return Result.Err(rTarget);
  }
  const mode = baseUrl.src === "opts.fallBackUrl" ? "fallback" : "normal";
  if (baseUrl.url.protocol.startsWith("file")) {
    const rt = runtimeFn();
    // outside of the try, a throwing pathCleaner has to reach the caller
    const cleaned = opts.pathCleaner?.(baseUrl.url.pathname, localPath, mode);
    if (rt.isNodeIsh || rt.isDeno) {
      try {
        const rFname = cleaned === undefined ? await pathOps.toFsPath(rTarget.Ok()) : Result.Ok(cleaned);
        if (rFname.isErr()) {
          throw rFname.Err();
        }
        const fname = rFname.Ok();
        const out = await callFsReadFile(opts.mock).then((fn) => fn(fname));
        const txt = TxtEnDecoderSingleton().decode(out);
        return Result.Ok(txt);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn("fs direct access failed:", baseUrl.url.pathname, baseUrl.src, e);
      }
    }
    /*
      baseUrl.url.pathname = fname;
      const x = await fetch(baseUrl.url);
      console.log("fetched", baseUrl.url, x.ok, x.status);
      */

    if (baseUrl.src === "import.meta.url") {
      return await loadAssetReal(fallBackBaseUrl(opts), localPath, opts);
    }
    return Result.Err(`cannot load file: ${baseUrl.url.toString()} from ${baseUrl.src}`);
  }
  const urlToFetch = opts.pathCleaner
    ? BuildURI.from(baseUrl.url).pathname(opts.pathCleaner(baseUrl.url.pathname, localPath, mode))
    : rTarget.Ok().build();

  const rRes = await exception2Result(() => {
    return callFetch(opts.mock)(urlToFetch.asURL());
  });
  if (rRes.isErr()) {
    if (baseUrl.src === "import.meta.url") {
      // eslint-disable-next-line no-console
      console.warn(`fetch failed for: ${urlToFetch.toString()}`);
      return await loadAssetReal(fallBackBaseUrl(opts), localPath, opts);
    }
    return Result.Err(rRes);
  }
  if (!rRes.Ok().ok) {
    if (baseUrl.src === "import.meta.url") {
      // eslint-disable-next-line no-console
      console.warn(`fetch return !ok for: ${baseUrl.url}`);
      return await loadAssetReal(fallBackBaseUrl(opts), localPath, opts);
    }
    return Result.Err(`Fetch failed: ${baseUrl.url.toString()} ${rRes.Ok().status} ${rRes.Ok().statusText}`);
  }
  return Result.Ok(await rRes.Ok().text());
}
