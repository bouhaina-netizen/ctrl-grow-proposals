import { test } from 'node:test';
import assert from 'node:assert/strict';
import { price, pounds, PricingError, type Rule } from '../src/pricing.ts';

const payroll = (rate: number, runs_per_year?: number): Rule =>
  ({ kind: 'base_plus_per_unit', base: 1500, included_units: 3, rate, unit: 'payslip', runs_per_year });

test('pounds formats British money', () => {
  assert.equal(pounds(14500), '£145');
  assert.equal(pounds(6260), '£62.60');
  assert.equal(pounds(98760), '£987.60');
  assert.equal(pounds(500000), '£5,000');
});

test('payroll: £15 per pay period covers up to three payslips, then £4.95 each (Sam, 8 Dec 2026)', () => {
  assert.equal((price(payroll(495), { quantity: 1 }) as any).amount, 1500);
  assert.equal((price(payroll(495), { quantity: 3 }) as any).amount, 1500);
  assert.equal((price(payroll(495), { quantity: 4 }) as any).amount, 1995);
  assert.equal((price(payroll(495), { quantity: 10 }) as any).amount, 1500 + 7 * 495);
});

test('payroll: weekly runs are turned into a monthly figure', () => {
  // 4 employees weekly: £19.95 a run × 52 ÷ 12 = £86.45
  const p = price(payroll(495, 52), { quantity: 4 }) as any;
  assert.equal(p.perRun, 1995);
  assert.equal(p.amount, 8645);
});

test('payroll with no headcount shows to be confirmed, like Ignition', () => {
  assert.equal(price(payroll(495)).status, 'to_be_confirmed');
});

test('fixed: statutory accounts £145 per company per month', () => {
  assert.equal((price({ kind: 'fixed', amount: 14500 }) as any).amount, 14500);
});

test('per unit: identity verification for two directors', () => {
  assert.equal((price({ kind: 'per_unit', rate: 2500, unit: 'director' }, { quantity: 2 }) as any).amount, 5000);
});

test('minimum: management accounts from £125', () => {
  const rule: Rule = { kind: 'minimum', from: 12500 };
  assert.equal(price(rule).status, 'to_be_confirmed');
  assert.equal((price(rule, { quoted: 15000 }) as any).amount, 15000);
  assert.throws(() => price(rule, { quoted: 10000 }), PricingError);
});

test('range: bookkeeping must sit within £50 to £400', () => {
  const rule: Rule = { kind: 'range', min: 5000, max: 40000 };
  assert.equal((price(rule, { quoted: 41000 - 1000 }) as any).amount, 40000);
  assert.throws(() => price(rule, { quoted: 41000 }), PricingError);
});

test('drivers: refuses to guess an amount Sam has not set', () => {
  const rule: Rule = { kind: 'drivers', base: 20000, adders: [
    { key: 'delivery_platform', label: 'Delivery platform', amount: null },
    { key: 'extra_bank_account', label: 'Extra bank account', amount: 2500 },
  ] };
  assert.equal((price(rule, { drivers: { extra_bank_account: 2 } }) as any).amount, 25000);
  assert.throws(() => price(rule, { drivers: { delivery_platform: 1 } }), /no amount set yet/);
  assert.throws(() => price(rule, { drivers: { pleo: 1 } }), /unknown price driver/);
});

test('included and price on application', () => {
  assert.equal(price({ kind: 'included' }).status, 'included');
  assert.equal(price({ kind: 'on_application' }).status, 'to_be_confirmed');
});
