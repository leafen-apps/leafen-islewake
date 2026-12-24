// Whether every language has every word, with the same places to fill, and the plural forms it takes.
// WORDS=ja,fr node --test tests/words.test.mjs looks at those alone.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

export const LANGUAGES = "en ko ja zh-Hans zh-Hant es fr de pt-BR pt-PT it nl sv da nb fi pl cs sk hu ro el hr sr sl bg uk ru ar he fa ur hi bn ta te mr gu kn pa ml ne si vi th id ms fil my km tr az kk uz sw am af ha".split(" ");
const read = (language) => JSON.parse(readFileSync(new URL(`../ui/locales/${language}.json`, import.meta.url), "utf8"));
const flat = (table, before = "") => Object.entries(table).flatMap(([key, value]) => (typeof value === "object" && !Array.isArray(value) ? flat(value, `${before}${key}.`) : [[before + key, value]]));
const forms = /_(zero|one|two|few|many|other)$/, places = (text) => [...new Set([...String(text).matchAll(/\{\{(\w+)\}\}/g)].map(([, name]) => name))].sort().join();
const english = new Map(flat(read("en"))), plain = [...english.keys()].filter((key) => !forms.test(key)), counted = [...new Set([...english.keys()].filter((key) => forms.test(key)).map((key) => key.replace(forms, "")))];

test("58 languages", () => assert.equal(LANGUAGES.length, 58));
for (const language of process.env.WORDS?.split(",") ?? LANGUAGES) test(language, () => {
  assert.ok(existsSync(new URL(`../ui/locales/${language}.json`, import.meta.url)), "the file is not there");
  const words = new Map(flat(read(language))), wrong = [], takes = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
  for (const key of plain) {
    if (!words.has(key)) { wrong.push(`${key}: missing`); continue; }
    const mine = words.get(key), theirs = english.get(key);
    if (Array.isArray(theirs)) { if (!Array.isArray(mine) || mine.length !== theirs.length || mine.some((each) => !each?.trim())) wrong.push(`${key}: ${theirs.length} names are needed`); if (new Set(mine).size !== mine.length) wrong.push(`${key}: two alike`); continue; }
    if (!String(mine).trim()) wrong.push(`${key}: empty`);
    if (places(mine) !== places(theirs)) wrong.push(`${key}: {{${places(mine)}}} for {{${places(theirs)}}}`);
  }
  for (const key of counted) for (const form of takes) {
    const mine = words.get(`${key}_${form}`);
    if (!mine) { wrong.push(`${key}_${form}: missing`); continue; }
    // A form for one number alone may leave the number out.
    const need = places(english.get(`${key}_other`)).split(","), have = places(mine).split(",").filter(Boolean);
    if (have.some((each) => !need.includes(each)) || need.some((each) => each !== "count" && !have.includes(each)) || (!["one", "two", "zero"].includes(form) && !have.includes("count"))) wrong.push(`${key}_${form}: {{${have}}} for {{${need}}}`);
  }
  for (const key of words.keys()) if (!english.has(key) && !(forms.test(key) && counted.includes(key.replace(forms, "")) && takes.includes(forms.exec(key)[1]))) wrong.push(`${key}: not a word of the original`);
  // Said on a phone in one line or two: much longer than English doesn't fit.
  for (const [key, most] of [["start", 18], ["go", 18], ["anew", 18], ["home", 18], ["end.again", 20], ["daily.go", 20], ["daily.normal", 24], ["records.today", 18], ["records.week", 18], ["records.me", 14], ["weather.swell", 14], ["weather.ebb", 14], ["weather.lane", 18], ["next.in", 24], ["next.left", 24], ["best", 28]]) if ([...String(words.get(key)).replace(/\{\{\w+\}\}/g, "00")].length > most) wrong.push(`${key}: longer than ${most} letters`);
  for (const [key, text] of words) if (key.startsWith("hint.") && [...text].length > 96) wrong.push(`${key}: longer than 96 letters`);
  if (language !== "en") { const same = plain.filter((key) => !Array.isArray(english.get(key)) && words.get(key) === english.get(key) && !["title", "next.of"].includes(key)); if (same.length > 6) wrong.push(`left in English: ${same.join(", ")}`); }
  assert.deepEqual(wrong, []);
});
