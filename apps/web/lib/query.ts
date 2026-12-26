// SPDX-License-Identifier: Apache-2.0

/** What Next hands a page for `?a=b`. */
export type Query = Record<string, string | string[] | undefined>;

/** One value out of the address bar, or nothing. */
export function read(query: Query, name: string): string {
  const value = query[name];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}
