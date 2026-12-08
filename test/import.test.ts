import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { convert } from '../scripts/import-ignition.ts';
import { lintService } from '../scripts/lint-library.ts';

const lib = convert(JSON.parse(readFileSync(new URL('../seed/ignition-services-2026-12-08.json', import.meta.url), 'utf8')));
const get = (name: string) => lib.services.find(s => s.name === name)!;

test('imports all 31 Ignition services', () => assert.equal(lib.services.length, 31));

test('bookkeeping splits into the house structure', () => {
  const s = get('Daily bookkeeping with monthly close');
  assert.match(s.text.opening, /^The books are the raw material/);
  assert.deepEqual(s.text.sections.map(x => x.heading), ['How we work', "What's included", 'What sets the price']);
  assert.match(s.text.closing, /VAT returns, payroll and management reporting are each their own service/);
});

test('payroll becomes a computed rule, not a typed price', () => {
  assert.deepEqual(get('Monthly payroll').price_rule,
    { kind: 'base_plus_per_unit', base: 1500, included_units: 2, rate: 495, unit: 'payslip', runs_per_year: 12 });
  assert.equal((get('Weekly payroll').price_rule as any).runs_per_year, 52);
});

test('house-style lint catches semicolons and non-standard headings', () => {
  assert.ok(lintService(get('Quarterly VAT returns')).includes('contains a semicolon'));
  assert.ok(lintService(get('Monthly payroll')).some(p => p.includes('Included when you start')));
  assert.deepEqual(lintService(get('Daily bookkeeping with monthly close')), []);
});
