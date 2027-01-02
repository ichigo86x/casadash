import { db } from '$lib/server/db';
import { budgets, categories } from '$lib/server/db/schema';
import { eq, and } from 'drizzle-orm';
import { fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { yearExpensesByCategory } from '$lib/server/stats';
import { suggestBudget } from '$lib/budget';

/** This year's and last year's spending per expense category, with the budget suggested from last year. */
async function categorySpending(year: number, names: string[]) {
    const current = await yearExpensesByCategory(year);
    const previous = await yearExpensesByCategory(year - 1);
    const sum = (m: Map<string, number>) => Math.round([...m.values()].reduce((a, b) => a + b, 0) * 100) / 100;
    return {
        perCategory: names.map((name) => ({
            name,
            spent: current.get(name) || 0,
            previous: previous.get(name) || 0,
            suggested: suggestBudget(previous.get(name) || 0, 10)
        })),
        spentYear: sum(current),
        previousYear: sum(previous),
        suggestedTotal: suggestBudget(sum(previous), 100)
    };
}

export const load: PageServerLoad = async ({ url, locals }) => {
    if (!locals.user) return { budgets: [], annualCategoryBudgets: [], categories: [], annualBudget: 0, spending: { perCategory: [], spentYear: 0, previousYear: 0, suggestedTotal: 0 }, currentYear: new Date().getFullYear(), currentMonth: new Date().getMonth() + 1 };

    let year = parseInt(url.searchParams.get('year') || new Date().getFullYear().toString());
    if (!Number.isInteger(year) || year < 1990 || year > 2200) year = new Date().getFullYear();
    let monthRaw = url.searchParams.get('month');
    let month = monthRaw ? parseInt(monthRaw) : (new Date().getMonth() + 1);

    // Monthly TOTAL budget (category='Totale')
    const monthBudgets = await db.select().from(budgets).where(
        and(
            eq(budgets.periodType, 'monthly'),
            eq(budgets.year, year),
            eq(budgets.month, month)
        )
    );

    // Annual TOTAL budget (category='Totale')
    const annualBudgets = await db.select().from(budgets).where(
        and(
            eq(budgets.periodType, 'annual'),
            eq(budgets.year, year),
            eq(budgets.category, 'Totale')
        )
    ).limit(1);

    // Annual PER-CATEGORY budgets (periodType = 'annual-category')
    const annualCategoryBudgets = await db.select().from(budgets).where(
        and(
            eq(budgets.periodType, 'annual-category'),
            eq(budgets.year, year)
        )
    );

    const dbCategories = await db.select().from(categories).where(eq(categories.type, 'expense'));
    return {
        spending: await categorySpending(year, dbCategories.map((c) => c.name)),
        budgets: monthBudgets,
        annualCategoryBudgets,
        annualBudget: annualBudgets[0]?.amount || 0,
        categories: dbCategories,
        currentYear: year,
        currentMonth: month
    };
};

export const actions: Actions = {
    setCategoryBudget: async ({ request, locals }) => {
        if (!locals.user) return fail(401, { error: 'Non autorizzato' });
        const data = await request.formData();
        const year = parseInt(data.get('year')?.toString() || '0');
        const month = parseInt(data.get('month')?.toString() || '0');
        const category = data.get('category')?.toString() || 'Totale';
        const amount = parseFloat(data.get('amount')?.toString() || '0');

        if (!year || !month) return fail(400, { error: 'Dati mancanti' });

        try {
            const existing = await db.select().from(budgets).where(
                and(
                    eq(budgets.periodType, 'monthly'),
                    eq(budgets.year, year),
                    eq(budgets.month, month),
                    eq(budgets.category, category)
                )
            ).limit(1);

            if (amount <= 0) {
                if (existing.length > 0) await db.delete(budgets).where(eq(budgets.id, existing[0].id));
            } else {
                if (existing.length > 0) {
                    await db.update(budgets).set({ amount, updatedAt: new Date().toISOString() }).where(eq(budgets.id, existing[0].id));
                } else {
                    await db.insert(budgets).values({ periodType: 'monthly', year, month, category, amount, createdBy: locals.user.id, updatedAt: new Date().toISOString() });
                }
            }
            return { success: true };
        } catch(e) {
            return fail(500, { error: 'Errore salvataggio' });
        }
    },
    setAnnualBudget: async ({ request, locals }) => {
        if (!locals.user) return fail(401, { error: 'Non autorizzato' });
        const data = await request.formData();
        const year = parseInt(data.get('year')?.toString() || '0');
        const amount = parseFloat(data.get('amount')?.toString() || '0');

        if (!year) return fail(400, { error: 'Dati mancanti' });

        try {
            const existing = await db.select().from(budgets).where(
                and(eq(budgets.periodType, 'annual'), eq(budgets.year, year), eq(budgets.category, 'Totale'))
            ).limit(1);

            if (amount <= 0) {
                if (existing.length > 0) await db.delete(budgets).where(eq(budgets.id, existing[0].id));
            } else {
                if (existing.length > 0) {
                    await db.update(budgets).set({ amount, updatedAt: new Date().toISOString() }).where(eq(budgets.id, existing[0].id));
                } else {
                    await db.insert(budgets).values({ periodType: 'annual', year, month: 0, category: 'Totale', amount, createdBy: locals.user.id, updatedAt: new Date().toISOString() });
                }
            }
            return { success: true };
        } catch(e) {
            return fail(500, { error: 'Errore salvataggio' });
        }
    },
    setAnnualCategoryBudget: async ({ request, locals }) => {
        if (!locals.user) return fail(401, { error: 'Non autorizzato' });
        const data = await request.formData();
        const year = parseInt(data.get('year')?.toString() || '0');
        const category = data.get('category')?.toString() || '';
        const amount = parseFloat(data.get('amount')?.toString() || '0');

        if (!year || !category) return fail(400, { error: 'Dati mancanti' });

        try {
            const existing = await db.select().from(budgets).where(
                and(eq(budgets.periodType, 'annual-category'), eq(budgets.year, year), eq(budgets.category, category))
            ).limit(1);

            if (amount <= 0) {
                if (existing.length > 0) await db.delete(budgets).where(eq(budgets.id, existing[0].id));
            } else {
                if (existing.length > 0) {
                    await db.update(budgets).set({ amount, updatedAt: new Date().toISOString() }).where(eq(budgets.id, existing[0].id));
                } else {
                    await db.insert(budgets).values({ periodType: 'annual-category', year, month: 0, category, amount, createdBy: locals.user.id, updatedAt: new Date().toISOString() });
                }
            }
            return { success: true };
        } catch(e) {
            return fail(500, { error: 'Errore salvataggio' });
        }
    },
    // Sets, for every expense category still without an annual budget, the amount suggested from last year
    applySuggestions: async ({ request, locals }) => {
        if (!locals.user) return fail(401, { error: 'Non autorizzato' });
        const data = await request.formData();
        const year = parseInt(data.get('year')?.toString() || '0');
        if (!year) return fail(400, { error: 'Dati mancanti' });
        const names = (await db.select({ name: categories.name }).from(categories).where(eq(categories.type, 'expense'))).map((c) => c.name);
        const existing = new Set((await db.select({ category: budgets.category }).from(budgets)
            .where(and(eq(budgets.periodType, 'annual-category'), eq(budgets.year, year)))).map((b) => b.category));
        const { perCategory } = await categorySpending(year, names);
        const toSet = perCategory.filter((c) => c.suggested > 0 && !existing.has(c.name));
        const now = new Date().toISOString();
        if (toSet.length) await db.insert(budgets).values(toSet.map((c) => ({ periodType: 'annual-category', year, month: 0, category: c.name, amount: c.suggested, createdBy: locals.user!.id, updatedAt: now })));
        return { success: true, message: toSet.length ? `Budget suggeriti impostati per ${toSet.length} categorie` : 'Nessuna categoria senza budget con spese nell\'anno precedente' };
    }
};
