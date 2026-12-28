import { describe, it, expect, assert, vi } from "vitest";
import { loadAsset, urlDirname, runtimeFn, URI } from "@adviser/cement";

describe("loadAsset", () => {
  describe.each(["file:///srv/app.js", "file:///app.js", "http://h/a/app.js"])("with base %s", (base) => {
    it.each(["../etc/passwd", "a/../../etc/passwd", "..\\..\\etc\\passwd"])(
      "refuses %j without loading anything",
      async (localPath) => {
        const fetch = vi.fn();
        const fsReadFile = vi.fn();
        const pathCleaner = vi.fn();
        const result = await loadAsset(localPath, {
          basePath: () => base,
          fallBackUrl: "http://fallback/",
          pathCleaner,
          mock: { fetch, fsReadFile },
        });
        expect(result.isErr()).toBe(true);
        expect(result.Err().message).toContain("path leaves base");
        expect(fetch).not.toHaveBeenCalled();
        expect(fsReadFile).not.toHaveBeenCalled();
        expect(pathCleaner).not.toHaveBeenCalled();
      },
    );
  });

  it("keeps a leading slash below the base", async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response("content")));
    const result = await loadAsset("/etc/passwd", { basePath: () => "http://h/a/app.js", mock: { fetch } });
    expect(result.Ok()).toBe("content");
    expect(fetch).toHaveBeenCalledWith(URI.from("http://h/a/etc/passwd").asURL());
  });

  it("tells the pathCleaner that it works on the fallback", async () => {
    const pathCleaner = vi.fn(() => "/srv/x");
    const fsReadFile = vi.fn(() => Promise.resolve(new Uint8Array()));
    await loadAsset("x", {
      basePath: () => {
        throw new Error("no basePath");
      },
      fallBackUrl: "file:///srv/",
      pathCleaner,
      mock: { fsReadFile },
    });
    expect(pathCleaner).toHaveBeenCalledWith("/srv/", "x", "fallback");
  });

  it("rejects if the pathCleaner throws on a file base", async () => {
    const fetch = vi.fn();
    const result = loadAsset("x", {
      basePath: () => "file:///srv/app.js",
      fallBackUrl: "http://fallback/",
      pathCleaner: () => {
        throw new Error("veto");
      },
      mock: { fetch },
    });
    await expect(result).rejects.toThrow("veto");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads the decoded file path", async () => {
    const fsReadFile = vi.fn(() => Promise.resolve(new TextEncoder().encode("content")));
    const result = await loadAsset("a/../my file#1", { basePath: () => "file:///srv/my%20app/x.js", mock: { fsReadFile } });
    if (runtimeFn().isNodeIsh || runtimeFn().isDeno) {
      expect(result.Ok()).toBe("content");
      expect(fsReadFile).toHaveBeenCalledWith("/srv/my app/my file#1");
    }
  });

  if (!runtimeFn().isCFWorker) {
    it("returns file content using fetch", async () => {
      const result = await loadAsset("version.ts", {
        fallBackUrl: "not://working/x",
        pathCleaner: (base, localPath) => `${base}/./${localPath}`,
        basePath: () => import.meta.url,
      });
      expect(result.isOk()).toBe(true);
      expect(result.Ok()).toContain("VERSION");
    });
    it("returns file content from fallback", async () => {
      const result = await loadAsset("version.ts", {
        fallBackUrl: urlDirname(import.meta.url),
        pathCleaner: (base, localPath) => `${base}/${localPath}`,
        basePath: () => "kaput",
      });
      expect(result.isOk()).toBe(true);
      expect(result.Ok()).toContain("VERSION");
    });
    it("returns file content without a pathCleaner", async () => {
      const result = await loadAsset("version.ts", { basePath: () => import.meta.url });
      expect(result.Ok()).toContain("VERSION");
    });
    it("failed basePath", async () => {
      const result = await loadAsset("version.ts", {
        fallBackUrl: urlDirname(import.meta.url),
        pathCleaner: (base, localPath) => `${base}/${localPath}`,
        basePath: () => {
          throw new Error("failed basePath");
        },
      });
      expect(result.isOk()).toBe(true);
      expect(result.Ok()).toContain("VERSION");
    });
  } else {
    it("do nothing", () => {
      assert(true);
    });
  }
});
