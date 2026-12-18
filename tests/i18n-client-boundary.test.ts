import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * No browser code may import lib/i18n/index.ts.
 *
 * That module holds BOTH dictionaries for the server's synchronous t(). One
 * value import of it from anything a "use client" file reaches put both
 * languages (~53 KB gzipped) into the JS every page loads. Client code uses
 * lib/i18n/client (one dictionary chunk per locale) and lib/i18n/core.
 *
 * The check walks the import graph from every "use client" file, through plain
 * modules, stopping at "use server" files (their code never ships), and fails
 * on any reached file with a non-type import of the index. Type-only imports
 * are erased and allowed.
 */

const ROOT = process.cwd();
const TARGET = "lib/i18n/index.ts";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${name.name}`;
    if (name.isDirectory()) walk(rel, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(name.name)) out.push(rel);
  }
  return out;
}

const IMPORT = /^\s*(?:import|export)\s+(type\s+)?([^'";]*?)\s*from\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;

function directive(src: string, d: string): boolean {
  return new RegExp(String.raw`^\s*(?:(?://[^\n]*\n|/\*[\s\S]*?\*/)\s*)*["']${d}["']`).test(src);
}

describe("i18n client boundary", () => {
  it("keeps lib/i18n/index.ts (both dictionaries) out of browser code", () => {
    const files = ["app", "components", "lib"].flatMap((d) => walk(d));
    const known = new Set(files);
    const source = new Map(files.map((f) => [f, readFileSync(join(ROOT, f), "utf8")]));

    const resolve = (from: string, spec: string): string | null => {
      let base: string;
      if (spec.startsWith("@/")) base = spec.slice(2);
      else if (spec.startsWith(".")) base = normalize(join(dirname(from), spec)).replaceAll("\\", "/");
      else return null;
      for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}/index.ts`, `${base}/index.tsx`]) {
        if (known.has(c)) return c;
      }
      return null;
    };

    const edges = new Map<string, string[]>();
    for (const [f, src] of source) {
      const out: string[] = [];
      for (const m of src.matchAll(IMPORT)) {
        if (m[1]) continue; // import type …
        const names = (m[2] ?? "").trim();
        if (names.startsWith("{") && names.slice(1, -1).split(",").every((p) => !p.trim() || p.trim().startsWith("type "))) continue;
        const r = resolve(f, m[3] ?? m[4]);
        if (r) out.push(r);
      }
      edges.set(f, out);
    }

    const roots = files.filter((f) => directive(source.get(f)!, "use client"));
    const seen = new Set(roots);
    const stack = [...roots];
    while (stack.length) {
      const f = stack.pop()!;
      for (const g of edges.get(f) ?? []) {
        if (seen.has(g) || directive(source.get(g)!, "use server")) continue;
        seen.add(g);
        stack.push(g);
      }
    }

    const offenders = [...seen].filter((f) => (edges.get(f) ?? []).includes(TARGET)).sort();
    expect(offenders).toEqual([]);
  });
});
