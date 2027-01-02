// Budget helpers shared by the budget page and its tests. Pure functions.

/**
 * Budget suggested from what was spent the year before: rounded up to `step` euro, so a normal year
 * stays within it. Nothing spent -> no suggestion (0).
 */
export function suggestBudget(previousSpent: number, step = 10): number {
	if (!Number.isFinite(previousSpent) || previousSpent <= 0) return 0;
	return Math.ceil(previousSpent / step - 1e-9) * step;
}

export type BudgetLevel = 'ok' | 'warning' | 'danger';

/** Share used (0..∞) and its level: from 80% a warning, over 100% exceeded. No budget -> null. */
export function usage(spent: number, budget: number): { pct: number; level: BudgetLevel } | null {
	if (!(budget > 0)) return null;
	const pct = (spent / budget) * 100;
	return { pct, level: pct > 100 ? 'danger' : pct >= 80 ? 'warning' : 'ok' };
}

/** Fraction of `year` already gone at `today` (0 for a future year, 1 for a past one). */
export function yearElapsed(year: number, today: Date): number {
	const start = new Date(year, 0, 1).getTime();
	const end = new Date(year + 1, 0, 1).getTime();
	const now = today.getTime();
	if (now <= start) return 0;
	if (now >= end) return 1;
	return (now - start) / (end - start);
}

/** Spending at the end of the year if it goes on at the same pace. Null early in the year (too little data). */
export function projectYear(spent: number, elapsed: number): number | null {
	if (elapsed <= 0 || elapsed >= 1) return elapsed >= 1 ? spent : null;
	if (elapsed < 1 / 24) return null;
	return Math.round((spent / elapsed) * 100) / 100;
}

/**
 * How the category budgets fit in the annual total: the sum of the category budgets against the annual
 * cap. `over` > 0 means the categories together allow more than the total.
 */
export function compareWithTotal(categoryBudgets: number[], total: number) {
	const sum = Math.round(categoryBudgets.filter((b) => b > 0).reduce((a, b) => a + b, 0) * 100) / 100;
	if (!(total > 0)) return { sum, total: 0, over: 0, free: 0 };
	const diff = Math.round((sum - total) * 100) / 100;
	return { sum, total, over: Math.max(0, diff), free: Math.max(0, -diff) };
}
