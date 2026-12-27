import { it, expect } from "vitest";
import { pathOps } from "@adviser/cement";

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

it("pathops is empty", () => {
  expect(() => pathOps.dirname(undefined as unknown as string)).toThrow();
  expect(() => pathOps.dirname(null as unknown as string)).toThrow();
  expect(() => pathOps.dirname(123 as unknown as string)).toThrow();
});
