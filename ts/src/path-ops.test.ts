import { describe, it, expect } from "vitest";
import { pathOps, runtimeFn } from "@adviser/cement";

it("basename", () => {
  expect(pathOps.basename("a/b/c")).toBe("c");
  expect(pathOps.basename("a/b/c/")).toBe("c");
  expect(pathOps.basename("c")).toBe("c");
  expect(pathOps.basename("c/")).toBe("c");
  expect(pathOps.basename("/a/b/c")).toBe("c");
  expect(pathOps.basename("/a/b/c/")).toBe("c");
  expect(pathOps.basename("/c")).toBe("c");
  expect(pathOps.basename("/c/")).toBe("c");
  expect(pathOps.basename("")).toBe("");
});

it("dirname", () => {
  expect(pathOps.dirname("a/b/c")).toBe("a/b");
  expect(pathOps.dirname("/a/b/c")).toBe("/a/b");
  expect(pathOps.dirname("a/b/c/")).toBe("a/b");
  expect(pathOps.dirname("/a/b/c/")).toBe("/a/b");
  expect(pathOps.dirname("///a///b/./c/")).toBe("/a/b");
  expect(pathOps.dirname("c")).toBe(".");
  expect(pathOps.dirname("./c/d")).toBe("c");
  expect(pathOps.dirname("c/")).toBe(".");
  expect(pathOps.dirname("")).toBe(".");
  expect(pathOps.dirname("./yyy/./a")).toBe("yyy");
});

it("join", () => {
  expect(pathOps.join("a", "b", "c")).toBe("a/b/c");
  expect(pathOps.join("a", "b", "c/")).toBe("a/b/c");
  expect(pathOps.join("", "a", "", "b", "", "c/")).toBe("a/b/c");
  expect(pathOps.join("c")).toBe("c");
  expect(pathOps.join("c/")).toBe("c");
  expect(pathOps.join("")).toBe(".");
  expect(pathOps.join(".", "yyy")).toBe("yyy");
  expect(pathOps.join(".", "yyy", ".", "a")).toBe("yyy/a");
  expect(pathOps.join("./")).toBe(".");
  expect(pathOps.join(".")).toBe(".");
  expect(pathOps.join(".", ".")).toBe(".");
  expect(pathOps.join(".", ".", ".", "c")).toBe("c");
});

it("keeps the root directory for absolute paths", () => {
  expect(pathOps.dirname("/a")).toBe("/");
  expect(pathOps.dirname("/")).toBe("/");
  expect(pathOps.dirname("///a///")).toBe("/");
  expect(pathOps.basename("/")).toBe("");
  expect(pathOps.basename("/a")).toBe("a");
});

it("preserves a leading slash when joining at the root", () => {
  expect(pathOps.join("/", "a")).toBe("/a");
  expect(pathOps.join("/a")).toBe("/a");
  expect(pathOps.join("/")).toBe("/");
  expect(pathOps.join("/", "a", "b")).toBe("/a/b");
});

it("removes consecutive dot segments without changing other names", () => {
  expect(pathOps.join("a", ".", ".", "b")).toBe("a/b");
  expect(pathOps.dirname("a/././b")).toBe("a");
  expect(pathOps.join("/././a")).toBe("/a");
  expect(pathOps.join("a", "..", ".hidden")).toBe("a/../.hidden");
});

describe("resolveFileWithin", () => {
  it.each([
    ["/srv/app", "img/a.png", "file:///srv/app/img/a.png"],
    ["file:///srv/app/", "./img//a.png", "file:///srv/app/img/a.png"],
    ["/srv/app", "a/../b", "file:///srv/app/b"],
    ["/srv/app", "a//../x", "file:///srv/app/x"],
    ["/srv/app", "/etc/passwd", "file:///srv/app/etc/passwd"],
    ["/srv/app", "", "file:///srv/app"],
    ["file:///", "etc/passwd", "file:///etc/passwd"],
    ["./assets", "a", "file://assets/a"],
    ["file://.", "/etc/passwd", "file://etc/passwd"],
    ["/srv/app", "my file?#", "file:///srv/app/my%20file%3F%23"],
    ["/srv/app", "%2e%2e/a", "file:///srv/app/%252e%252e/a"],
    ["/srv/app", "http://other/x", "file:///srv/app/http:/other/x"],
    ["/srv/app", "\\\\server\\share", "file:///srv/app/server/share"],
    ["/srv/app", " ..", "file:///srv/app/%20.."],
    ["/srv/app", "a\tb\nc\rd ", "file:///srv/app/a%09b%0Ac%0Dd%20"],
    ["/srv/app", ".\t./a", "file:///srv/app/.%09./a"],
    ["http://h/a", "b/c", "http://h/a/b/c"],
    ["http://h/a?token=1", "b", "http://h/a/b?token=1"],
    ["my://h/a", "b", "my://h/a/b"],
  ])("resolves %j and %j", (baseDir, localPath, expected) => {
    expect(pathOps.resolveFileWithin(baseDir, localPath).Ok().toString()).toBe(expected);
  });

  it.each([
    "..",
    "../etc/passwd",
    "a/../../etc/passwd",
    "a//../../x",
    "../base/x",
    "/..",
    "./..",
    "..\\etc\\passwd",
    "a\\..\\../b",
  ])("refuses %j", (localPath) => {
    for (const baseDir of ["/srv/app", "file:///", "./assets", "http://h/a"]) {
      expect(pathOps.resolveFileWithin(baseDir, localPath).isErr()).toBe(true);
    }
  });
});

describe("toFsPath", () => {
  it("decodes a relative path", async () => {
    expect((await pathOps.toFsPath(pathOps.resolveFileWithin("./assets", "my file#1").Ok())).Ok()).toBe("assets/my file#1");
    expect((await pathOps.toFsPath(pathOps.resolveFileWithin(".", "c:x").Ok())).Ok()).toBe("./c:x");
  });

  it("keeps tabs, newlines and spaces in names", async () => {
    const file = pathOps.resolveFileWithin("./assets", "a\tb\nc\rd ").Ok();
    expect((await pathOps.toFsPath(file)).Ok()).toBe("assets/a\tb\nc\rd ");
  });

  it("decodes an absolute path", async () => {
    if (runtimeFn().isNodeIsh || runtimeFn().isDeno) {
      const file = pathOps.resolveFileWithin("file:///srv/my%20app", "100% done?").Ok();
      expect((await pathOps.toFsPath(file)).Ok()).toBe("/srv/my app/100% done?");
    }
  });

  it.each(["http://h/a", "./a%", "filesystem:///etc/passwd", "filex:///a"])("returns an Err for %j", async (file) => {
    expect((await pathOps.toFsPath(file)).isErr()).toBe(true);
  });
});

it("pathops is empty", () => {
  expect(() => pathOps.dirname(undefined as unknown as string)).toThrow();
  expect(() => pathOps.dirname(null as unknown as string)).toThrow();
  expect(() => pathOps.dirname(123 as unknown as string)).toThrow();
});
