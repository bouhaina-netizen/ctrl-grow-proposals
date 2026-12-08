// Works out a price from a pricing rule, so prices are computed rather than typed.
// All money is in pence. Rules mirror library.price_rules (see 0001_library.sql).

export type Rule =
  | { kind: 'fixed'; amount: number }
  | { kind: 'per_unit'; rate: number; unit: string }
  | { kind: 'base_plus_per_unit'; base: number; included_units: number; rate: number; unit: string; runs_per_year?: number }
  | { kind: 'minimum'; from: number }
  | { kind: 'range'; min: number; max: number }
  | { kind: 'drivers'; base: number | null; adders: Adder[] }
  | { kind: 'included' }
  | { kind: 'on_application' };

export type Adder = { key: string; label: string; amount: number | null; per?: string };

// What Sam (or the proposal) supplies for a given line.
export type Inputs = {
  quantity?: number;                  // units for per_unit / base_plus_per_unit (e.g. employees, directors, sessions)
  quoted?: number;                    // a price Sam sets, for minimum and range rules
  drivers?: Record<string, number>;   // driver key -> count, for drivers rules
};

export type Priced =
  | { status: 'priced'; amount: number; perRun?: number; explanation: string }
  | { status: 'included'; explanation: string }
  | { status: 'to_be_confirmed'; explanation: string };

export class PricingError extends Error {}

export const pounds = (pence: number): string => {
  const whole = pence % 100 === 0;
  return '£' + (pence / 100).toLocaleString('en-GB', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
};

const needInt = (n: unknown, what: string): number => {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) throw new PricingError(`${what} must be a whole number of 0 or more`);
  return n;
};

export function price(rule: Rule, inputs: Inputs = {}): Priced {
  switch (rule.kind) {
    case 'fixed':
      return { status: 'priced', amount: rule.amount, explanation: pounds(rule.amount) };

    case 'per_unit': {
      if (inputs.quantity === undefined) return { status: 'to_be_confirmed', explanation: `${pounds(rule.rate)} per ${rule.unit}` };
      const q = needInt(inputs.quantity, 'quantity');
      return { status: 'priced', amount: q * rule.rate, explanation: `${q} × ${pounds(rule.rate)} per ${rule.unit}` };
    }

    case 'base_plus_per_unit': {
      if (inputs.quantity === undefined) {
        return { status: 'to_be_confirmed', explanation: `${pounds(rule.base)} covers the first ${rule.included_units}, then ${pounds(rule.rate)} per ${rule.unit}` };
      }
      const q = needInt(inputs.quantity, 'quantity');
      const extra = Math.max(0, q - rule.included_units);
      const perRun = rule.base + extra * rule.rate;
      const explanation = `${pounds(rule.base)} for the first ${rule.included_units}` + (extra ? ` + ${extra} × ${pounds(rule.rate)}` : '');
      if (!rule.runs_per_year || rule.runs_per_year === 12) return { status: 'priced', amount: perRun, perRun, explanation };
      // Monthly equivalent for weekly, fortnightly and four-weekly runs, rounded to the penny.
      const monthly = Math.round((perRun * rule.runs_per_year) / 12);
      return { status: 'priced', amount: monthly, perRun, explanation: `${explanation} per run, × ${rule.runs_per_year} runs a year ÷ 12` };
    }

    case 'minimum': {
      if (inputs.quoted === undefined) return { status: 'to_be_confirmed', explanation: `from ${pounds(rule.from)}` };
      if (inputs.quoted < rule.from) throw new PricingError(`quoted ${pounds(inputs.quoted)} is below the minimum of ${pounds(rule.from)}`);
      return { status: 'priced', amount: inputs.quoted, explanation: pounds(inputs.quoted) };
    }

    case 'range': {
      if (inputs.quoted === undefined) return { status: 'to_be_confirmed', explanation: `${pounds(rule.min)} to ${pounds(rule.max)}` };
      if (inputs.quoted < rule.min || inputs.quoted > rule.max) {
        throw new PricingError(`quoted ${pounds(inputs.quoted)} is outside ${pounds(rule.min)} to ${pounds(rule.max)}`);
      }
      return { status: 'priced', amount: inputs.quoted, explanation: pounds(inputs.quoted) };
    }

    case 'drivers': {
      if (rule.base === null) throw new PricingError('this service has no base price yet');
      let total = rule.base;
      const parts = [`base ${pounds(rule.base)}`];
      for (const [key, count] of Object.entries(inputs.drivers ?? {})) {
        const adder = rule.adders.find(a => a.key === key);
        if (!adder) throw new PricingError(`unknown price driver "${key}"`);
        if (adder.amount === null) throw new PricingError(`no amount set yet for "${adder.label}"`);
        const n = needInt(count, adder.label);
        if (n === 0) continue;
        total += n * adder.amount;
        parts.push(`${adder.label}${n > 1 ? ` × ${n}` : ''} ${pounds(n * adder.amount)}`);
      }
      return { status: 'priced', amount: total, explanation: parts.join(' + ') };
    }

    case 'included':
      return { status: 'included', explanation: 'included' };

    case 'on_application':
      return { status: 'to_be_confirmed', explanation: 'price on application' };
  }
}
