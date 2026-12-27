import seed from "./data/content-seed.json";
import { hash, type Locale, type Row, TransitDataError, TransitStore } from "./repository";

export interface CopyPair {
  en: string;
  hi: string;
  family: string;
  placeholders: string[];
}
export type CopyLibrary = Record<string, CopyPair>;
export const initialLibrary: CopyLibrary = seed;
export interface LibraryRevision {
  revision: string;
  payload: CopyLibrary;
  approved_at: string;
}

export function validateCopy(body: string, lang: Locale, placeholders: string[]) {
  if (!body.trim() || body.length > 12000 || /https?:\/\/|www\.|<\/?[a-z][^>]*>/i.test(body))
    throw new TransitDataError("invalid_copy", 400);
  if (lang === "hi" && !/[\u0900-\u097f]/.test(body))
    throw new TransitDataError("hindi_copy_required", 400);
  const actual = [
    ...new Set(Array.from(body.matchAll(/\{([a-z_]+)\}/g), (match) => match[1])),
  ].sort();
  if (JSON.stringify(actual) !== JSON.stringify([...placeholders].sort()))
    throw new TransitDataError("placeholder_mismatch", 400);
}

export async function seedLibrary(store: TransitStore) {
  const keys: Row[] = [];
  const rows: Row[] = [];
  for (const [key, pair] of Object.entries(initialLibrary)) {
    keys.push({ copy_key: key, family: pair.family, placeholders: pair.placeholders });
    for (const lang of ["en", "hi"] as const) {
      validateCopy(pair[lang], lang, pair.placeholders);
      rows.push({
        copy_key: key,
        lang,
        body: pair[lang],
        status: "approved",
        body_hash: await hash(pair[lang]),
        reviewed_at: new Date().toISOString(),
        reviewed_by: "initial-approved-editorial",
      });
    }
  }
  await store.insert("transit_copy_library", keys, true);
  await store.insert("transit_copy_translations", rows, true);
}

export interface Translation {
  copy_key: string;
  lang: Locale;
  body: string;
  status: string;
  body_hash: string | null;
  lock_version: number;
}
export interface CopyKey {
  copy_key: string;
  family: string;
  placeholders: string[];
}

export async function freezeLibrary(store: TransitStore, actor: string) {
  const keys = await store.all<CopyKey>("transit_copy_library?order=copy_key.asc");
  const translations = await store.all<Translation>(
    "transit_copy_translations?order=copy_key.asc,lang.asc",
  );
  const map = new Map(translations.map((item) => [item.copy_key + ":" + item.lang, item]));
  const library: CopyLibrary = {};
  if (
    keys.length < Object.keys(initialLibrary).length ||
    Object.keys(initialLibrary).some((key) => !keys.some((k) => k.copy_key === key))
  )
    throw new TransitDataError("copy_inventory_incomplete", 409);
  for (const key of keys) {
    const en = map.get(key.copy_key + ":en"),
      hi = map.get(key.copy_key + ":hi");
    if (!en || !hi || en.status !== "approved" || hi.status !== "approved")
      throw new TransitDataError("copy_review_incomplete", 409);
    for (const item of [en, hi]) {
      validateCopy(item.body, item.lang, key.placeholders);
      if (item.body_hash !== (await hash(item.body)))
        throw new TransitDataError("copy_hash_mismatch", 409);
    }
    library[key.copy_key] = {
      en: en.body,
      hi: hi.body,
      family: key.family,
      placeholders: key.placeholders,
    };
  }
  const revision = await hash(library);
  await store.insert(
    "transit_library_revisions",
    [
      {
        revision,
        payload: library,
        counts: { keys: keys.length, translations: keys.length * 2 },
        approved_by: actor,
      },
    ],
    true,
  );
  return { revision, payload: library };
}

export async function latestLibrary(store: TransitStore): Promise<LibraryRevision> {
  const row = (
    await store.select<LibraryRevision>("transit_library_revisions?order=approved_at.desc&limit=1")
  )[0];
  if (!row || row.revision !== (await hash(row.payload)))
    throw new TransitDataError("approved_library_unavailable", 409);
  return row;
}
