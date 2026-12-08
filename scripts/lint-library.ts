// Checks library wording against Sam's house style. Exit code 1 if anything breaks a rule.
// Usage: node --experimental-strip-types scripts/lint-library.ts <library.json>
import { readFileSync } from 'node:fs';
import type { LibraryService } from './import-ignition.ts';

const ALLOWED_HEADINGS = ['How we work', "What's included", 'What sets the price', 'Pricing'];

const plain = (html: string) => html
  .replace(/<[^>]+>/g, ' ')
  .replace(/&(amp|lt|gt|quot|#39|nbsp|pound);/g, ' ')
  .replace(/\s+/g, ' ').trim();

export function lintService(s: LibraryService): string[] {
  const problems: string[] = [];
  const t = s.text;
  const all = [t.opening, t.intro, ...t.sections.map(x => x.heading + ' ' + x.html), t.closing].map(plain).join(' ');
  if (!t.opening) problems.push('no opening sentence');
  if (all.includes('—')) problems.push('contains an em dash');
  if (all.includes(';')) problems.push('contains a semicolon');
  for (const sec of t.sections) {
    if (sec.heading === 'How it works') problems.push('"How it works" should be "How we work"');
    else if (!ALLOWED_HEADINGS.includes(sec.heading)) problems.push(`non-standard heading "${sec.heading}"`);
  }
  if (t.sections.length && !t.sections.some(x => x.heading === "What's included")) problems.push(`no "What's included" section`);
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const lib = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { services: LibraryService[] };
  let bad = 0;
  for (const s of lib.services) {
    const p = lintService(s);
    if (p.length) { bad++; console.log(`${s.name}\n  - ${p.join('\n  - ')}`); }
  }
  console.log(`\n${lib.services.length - bad} of ${lib.services.length} services meet the house style`);
  process.exit(bad ? 1 : 0);
}
