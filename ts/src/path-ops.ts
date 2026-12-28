import { exception2Result, Result } from "./result.js";
import { CoerceURI, URI } from "./uri.js";

export interface PathOps {
  join(...args: string[]): string;
  /**
   * Appends localPath to baseDir and returns an Err if the result would leave baseDir.
   * Use it for file paths which you did not write yourself, it works for URLs too.
   *
   * localPath is a plain path and not URL text: %, ? and # are parts of names.
   * "/" and "\\" both separate, on every system. ".." is resolved, which join does not do.
   *
   * baseDir is URL text or a plain Unix path, in both %, ? and # have their URL meaning.
   * Pass an absolute Windows path as "file:///C:/dir". A host is read as a relative
   * directory: "file://assets/a" is "assets/a".
   *
   * WARNING, what it does not do:
   * - It only looks at the strings. Symlinks below baseDir can still point outside.
   * - It trusts baseDir. With baseDir "/" every file is within it.
   * - It does not check names which Windows treats specially, like "CON" or trailing dots.
   * - It does not check that the file exists or may be read.
   * - The pathname of the result is URL encoded, pass the result to toFsPath before using fs.
   */
  resolveFileWithin(baseDir: CoerceURI, localPath: string): Result<URI>;
  /**
   * The path for fs of a file URI. It does no containment check.
   * Returns an Err for other protocols and where node:url is needed but missing, like in browsers.
   */
  toFsPath(file: CoerceURI): Promise<Result<string>>;
  dirname(path: string): string;
  basename(path: string): string;
}

class pathOpsImpl implements PathOps {
  join(...paths: string[]): string {
    const parts = this.#parts(paths.filter((i) => i).join("/"));
    if (parts.dirname === "/") {
      return "/" + parts.basename;
    }
    if (parts.dirname === ".") {
      return parts.basename ? parts.basename : ".";
    }
    return parts.dirname + "/" + parts.basename;
  }
  resolveFileWithin(baseDir: CoerceURI, localPath: string): Result<URI> {
    return exception2Result(() => {
      const below: string[] = [];
      // empty segments are skipped like a filesystem does, "\\" separates as it does on Windows
      for (const name of localPath.split(/[/\\]+/)) {
        if (name === "..") {
          if (!below.pop()) {
            throw new Error(`path leaves base: ${JSON.stringify(localPath)}`);
          }
        } else if (name && name !== ".") {
          // localPath is a path and not a URL, so %, ? and # are parts of names
          below.push(encodeURI(name).replace(/[?#]/g, encodeURIComponent));
        }
      }
      const base = URI.from(baseDir);
      return base
        .build()
        .pathname(this.join(base.pathname, ...below))
        .URI();
    });
  }
  toFsPath(file: CoerceURI): Promise<Result<string>> {
    return exception2Result(async () => {
      const uri = URI.from(file);
      if (uri.protocol !== "file:") {
        throw new Error(`not a file URI: ${uri.toString()}`);
      }
      if (!uri.pathname.startsWith("/")) {
        const relative = decodeURIComponent(uri.pathname);
        // "c:" would be a drive on windows
        return /^[a-z]:/i.test(relative) ? `./${relative}` : relative;
      }
      const urlMod = "node:url"; // make ts and esbuild happy
      const { fileURLToPath } = (await import(urlMod /* @vite-ignore */)) as typeof import("node:url");
      const url = new URL("file:///");
      url.pathname = uri.pathname;
      return fileURLToPath(url);
    });
  }
  #parts(path: string): { dirname: string; basename: string } {
    // Keep the root even when trimming slashes leaves no directory segments.
    const root = path.startsWith("/") ? "/" : ".";
    path = path
      .replace(/\/+/g, "/")
      .replace(/\/(?:\.\/)+/g, "/")
      .replace(/\/+$/, "");
    const splitted = path.split("/");
    if (splitted.length === 1) {
      return {
        dirname: root,
        basename: splitted[0] === "." ? "" : splitted[0],
      };
    }
    const basename = splitted.pop();
    if (!basename) {
      throw new Error("basename is undefined");
    }
    return {
      dirname: splitted.join("/").replace(/^\.\//, "") || root,
      basename,
    };
  }
  dirname(path: string): string {
    return this.#parts(path).dirname;
  }
  basename(path: string): string {
    return this.#parts(path).basename;
  }
}

export const pathOps: PathOps = new pathOpsImpl();
