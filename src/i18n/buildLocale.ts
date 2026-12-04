/**
 * Merges a language's core strings with its per-feature files (README "i18n convention"), pure.
 * Each feature file's keys land under the namespace of its file name (`home.json` → `home.*`), and
 * may extend a namespace the core file already has. A key defined twice throws, so two screens can
 * never silently overwrite each other's text.
 */
export interface LocaleTree {
  [key: string]: string | LocaleTree;
}

const isTree = (value: unknown): value is LocaleTree =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function mergeInto(target: LocaleTree, source: LocaleTree, path: string): void {
  for (const [key, value] of Object.entries(source)) {
    const keyPath = path === '' ? key : `${path}.${key}`;
    const existing = target[key];
    if (existing === undefined && isTree(value)) {
      const copy: LocaleTree = {};
      mergeInto(copy, value, keyPath);
      target[key] = copy;
    } else if (existing === undefined) {
      target[key] = value;
    } else if (isTree(existing) && isTree(value)) {
      mergeInto(existing, value, keyPath);
    } else {
      throw new Error(`i18n: "${keyPath}" is defined more than once`);
    }
  }
}

/** A deep copy of `core` with every feature file merged under its namespace. */
export function buildLocale(
  core: LocaleTree,
  features: Readonly<Record<string, LocaleTree>>,
): LocaleTree {
  const out: LocaleTree = {};
  mergeInto(out, core, '');
  for (const [namespace, strings] of Object.entries(features)) {
    mergeInto(out, { [namespace]: strings }, '');
  }
  return out;
}

/** Every leaf key as a dotted path with its string value. */
export function flattenLocale(tree: LocaleTree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    if (isTree(value)) Object.assign(out, flattenLocale(value, path));
    else out[path] = value;
  }
  return out;
}
