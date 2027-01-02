import { describe, expect, it } from 'vitest';
import { compareWithTotal, projectYear, suggestBudget, usage, yearElapsed } from '../src/lib/budget';

describe('suggestBudget', () => {
	it('rounds last year up to the step', () => {
		expect(suggestBudget(1234.56, 10)).toBe(1240);
		expect(suggestBudget(1234.56, 100)).toBe(1300);
	});
	it('keeps an exact multiple', () => {
		expect(suggestBudget(1200, 100)).toBe(1200);
	});
	it('suggests nothing without spending', () => {
		expect(suggestBudget(0)).toBe(0);
		expect(suggestBudget(NaN)).toBe(0);
	});
});

describe('usage', () => {
	it('grades the share used', () => {
		expect(usage(50, 100)?.level).toBe('ok');
		expect(usage(85, 100)?.level).toBe('warning');
		expect(usage(100, 100)?.level).toBe('warning');
		expect(usage(101, 100)?.level).toBe('danger');
	});
	it('has nothing to say without a budget', () => {
		expect(usage(10, 0)).toBeNull();
	});
});

describe('compareWithTotal', () => {
	it('flags category budgets that add up to more than the annual total', () => {
		expect(compareWithTotal([6000, 3000, 2500.5], 10000)).toEqual({ sum: 11500.5, total: 10000, over: 1500.5, free: 0 });
	});
	it('shows what is left unassigned', () => {
		expect(compareWithTotal([4000, 0, 3000], 10000)).toEqual({ sum: 7000, total: 10000, over: 0, free: 3000 });
	});
	it('works without an annual total', () => {
		expect(compareWithTotal([100, 200], 0)).toEqual({ sum: 300, total: 0, over: 0, free: 0 });
	});
});

describe('year projection', () => {
	it('measures the part of the year gone', () => {
		expect(yearElapsed(2026, new Date(2025, 5, 1))).toBe(0);
		expect(yearElapsed(2026, new Date(2027, 0, 2))).toBe(1);
		expect(yearElapsed(2026, new Date(2026, 6, 2))).toBeCloseTo(0.5, 1);
	});
	it('projects the spending at the same pace, not too early', () => {
		expect(projectYear(5000, 0.5)).toBe(10000);
		expect(projectYear(100, 0.01)).toBeNull();
		expect(projectYear(9000, 1)).toBe(9000);
	});
});
