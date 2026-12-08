// One-off import: turns an Ignition service-library export (JSON from the Ignition MCP)
// into seed/library.json in this app's shape. Re-runnable; it never touches Ignition.
// Usage: node --experimental-strip-types scripts/import-ignition.ts <ignition.json> <library.json>
import { readFileSync, writeFileSync } from 'node:fs';
import type { Rule } from '../src/pricing.ts';

type IgnitionService = {
  slug: string; name: string; description: string | null; terms: string | null;
  billing_mode: string; category_slug: string | null; active: boolean;
  price: { type: string; amount_cents: number | null; unit_name: string | null; minimum_cents: number | null; maximum_cents: number | null } | null;
  tax_rate: { rate: number } | null;
};

export type LibraryService = {
  slug: string; name: string; category: string | null; billing: 'one_off' | 'monthly' | 'on_completion' | 'included';
  vat_rate: number; active: boolean; ignition_slug: string;
  text: { opening: string; intro: string; sections: { heading: string; html: string }[]; closing: string; terms: string };
  price_rule: Rule; review: string[];
};

const CATEGORIES: Record<string, { id: string; name: string; sort: number }> = {
  svccat_nlwz6m3njh7aaaiaugra: { id: 'bookkeeping', name: 'Bookkeeping', sort: 1 },
  svccat_nlwz6m3njh7aaaiaugrq: { id: 'payroll', name: 'Payroll', sort: 2 },
  svccat_nlwz6m3njh7aaaiaugsa: { id: 'reporting-advice', name: 'Reporting & advice', sort: 3 },
  svccat_nimfojjsrhnqalaapacq: { id: 'statutory-filings', name: 'Statutory filings', sort: 4 },
  svccat_nlwz6m3njh7aaaiaugna: { id: 'setup-projects', name: 'Setup & projects', sort: 5 },
  svccat_nlwz6m3njh7aaaiaugsq: { id: 'software', name: 'Software subscriptions', sort: 6 },
  svccat_nlwz6ndnjh7aaaiaugta: { id: 'training', name: 'Training', sort: 7 },
};

// Ignition's billing_mode says when a line is invoiced on a proposal, not whether the
// service is monthly, so billing is set here by service and listed for Sam to check.
const ONE_OFF = ['Accounts setup and training', 'Director and PSC identity verification', 'Pension scheme setup and declaration of compliance', 'Software training', 'Clean up and catch up'];
const ON_COMPLETION = ['Project work', 'HMRC inspections and enquiries', 'Self assessment tax return (additional income)', 'Cash flow forecast (price on application)'];
const RUNS_PER_YEAR: Record<string, number> = { 'Weekly payroll': 52, 'Fortnightly payroll': 26, 'Four-weekly payroll': 13, 'Monthly payroll': 12 };

const slugify = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function priceRule(s: IgnitionService, review: string[]): Rule {
  const p = s.price;
  if (s.name in RUNS_PER_YEAR) {
    review.push('Confirmed by Sam 8 Dec 2026: £15 per pay period covers up to three payslips, then £4.95 per extra payslip. Library wording still says two.');
    return { kind: 'base_plus_per_unit', base: 1500, included_units: 3, rate: 495, unit: 'payslip', runs_per_year: RUNS_PER_YEAR[s.name] };
  }
  if (!p || p.type === 'included' || s.billing_mode === 'included') return { kind: 'included' };
  if (p.type === 'range') {
    if (s.name.startsWith('Daily bookkeeping')) review.push('Still a £50 to £400 range. Becomes a drivers rule once Sam sets the base and each driver amount.');
    return { kind: 'range', min: p.minimum_cents ?? 0, max: p.maximum_cents ?? 0 };
  }
  if (p.type === 'minimum') return { kind: 'minimum', from: p.minimum_cents ?? 0 };
  if (p.type === 'unit') {
    if (!p.amount_cents) return { kind: 'on_application' };
    return { kind: 'per_unit', rate: p.amount_cents, unit: p.unit_name ?? 'unit' };
  }
  if (p.type === 'fixed' && !p.amount_cents) {
    review.push('£0 in Ignition, treated as price on application.');
    return { kind: 'on_application' };
  }
  return { kind: 'fixed', amount: p.amount_cents ?? 0 };
}

// Splits Ignition's description HTML into the house structure.
function splitText(html: string, review: string[]) {
  const blocks = html.match(/<(p|ul|ol|h3)>[\s\S]*?<\/\1>/g) ?? [];
  let opening = '';
  const intro: string[] = [];
  const sections: { heading: string; html: string[] }[] = [];
  blocks.forEach((b, i) => {
    if (i === 0) {
      const m = b.match(/^<p><strong>([\s\S]*?)<\/strong>([\s\S]*)<\/p>$/);
      if (m) {
        opening = m[1].trim();
        const rest = m[2].trim();
        if (rest) intro.push(`<p>${rest}</p>`);
        return;
      }
      review.push('No bold opening sentence.');
    }
    const h = b.match(/^<h3>([\s\S]*?)<\/h3>$/);
    if (h) { sections.push({ heading: h[1].trim(), html: [] }); return; }
    if (sections.length) sections[sections.length - 1].html.push(b);
    else intro.push(b);
  });
  // A final paragraph after a list is the closing line (what's excluded or separate).
  let closing = '';
  const last = sections[sections.length - 1];
  if (last && last.html.length > 1 && last.html[last.html.length - 1].startsWith('<p>') && last.html.some(x => x.startsWith('<ul>'))) {
    closing = last.html.pop()!;
  }
  if (!opening && intro.length) {
    // No bold opening: use the first sentence so the field is never empty, and flag it.
    const text = intro[0].replace(/<[^>]+>/g, '').trim();
    opening = text.split(/(?<=\.)\s/)[0];
  }
  return { opening, intro: intro.join(''), sections: sections.map(s => ({ heading: s.heading, html: s.html.join('') })), closing };
}

export function convert(services: IgnitionService[]): { categories: { id: string; name: string; sort: number }[]; services: LibraryService[] } {
  const out = services.map((s): LibraryService => {
    const review: string[] = [];
    const cat = s.category_slug ? CATEGORIES[s.category_slug] : undefined;
    if (!cat) review.push('No category in Ignition. Possibly a legacy duplicate.');
    const billing = ONE_OFF.includes(s.name) ? 'one_off' : ON_COMPLETION.includes(s.name) ? 'on_completion'
      : (s.billing_mode === 'included' ? 'included' : 'monthly');
    const rule = priceRule(s, review);
    return {
      slug: slugify(s.name), name: s.name, category: cat?.id ?? null, billing,
      vat_rate: s.tax_rate?.rate ?? 0.2, active: s.active, ignition_slug: s.slug,
      text: { ...splitText(s.description ?? '', review), terms: s.terms ?? '' },
      price_rule: rule, review,
    };
  });
  return { categories: Object.values(CATEGORIES).sort((a, b) => a.sort - b.sort), services: out };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , src, dest] = process.argv;
  const raw = JSON.parse(readFileSync(src, 'utf8'));
  const lib = convert(Array.isArray(raw) ? raw : raw.services);
  writeFileSync(dest, JSON.stringify(lib, null, 2) + '\n');
  console.log(`${lib.services.length} services written to ${dest}; ${lib.services.filter(s => s.review.length).length} flagged for review`);
}
