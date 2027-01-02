import { db } from '$lib/server/db';
import { budgets, categories, deadlines, recurringTransactions, rules, transactions } from '$lib/server/db/schema';
import { audit } from '$lib/server/audit';
import { and, eq, ne, or, sql } from 'drizzle-orm';
import { fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { getSetting, setSetting } from '$lib/server/settings';
import { TRANSFER_TAG } from '$lib/transfers';

// Fallback of every form (validateTransaction, imports): must always exist for both types
const FALLBACK = 'Altro';
const cleanName = (v: FormDataEntryValue | null) => (v?.toString() || '').trim().replace(/\s+/g, ' ').slice(0, 40);
/** Another category of the same type with this name (case-insensitive). */
async function sameName(name: string, type: string, exceptId = 0) {
    const found = await db.select({ id: categories.id }).from(categories)
        .where(and(eq(categories.type, type), sql`lower(${categories.name}) = lower(${name})`, ne(categories.id, exceptId))).limit(1);
    return found.length > 0;
}
/** Rules that can assign a category of this type ("any" rules apply to both). */
const ruleOfType = (type: 'income' | 'expense') => or(eq(rules.type, type), eq(rules.type, 'any'));

export const load: PageServerLoad = async () => {
    const list = await db.select().from(categories).orderBy(categories.type, categories.name);
    const accountTags = await getSetting<string[]>('account_tags', []);
    // How much each category is used, so the user sees what a rename or a deletion will touch
    const txCounts = await db.select({ category: transactions.category, type: transactions.type, n: sql<number>`count(*)` })
        .from(transactions).groupBy(transactions.category, transactions.type);
    const ruleRows = await db.select({ category: rules.category, type: rules.type }).from(rules);
    const usage = list.map((c) => ({
        id: c.id,
        movements: txCounts.find((t) => t.category === c.name && t.type === c.type)?.n || 0,
        rules: ruleRows.filter((r) => r.category === c.name && (r.type === c.type || r.type === 'any')).length
    }));
    return { categories: list, accountTags, usage, fallback: FALLBACK };
};

export const actions: Actions = {
    setAccounts: async ({ request, locals }) => {
        if (!locals.user) return fail(401, { error: 'Non autorizzato' });
        const data = await request.formData();
        // Comma-separated list of the tags that name an account (e.g. "BNL, Poste, Libretto")
        const tags = (data.get('accounts')?.toString() || '')
            .split(',')
            .map((t) => t.trim())
            .filter((t, i, all) => t && all.indexOf(t) === i && t.toLowerCase() !== TRANSFER_TAG.toLowerCase());
        await setSetting('account_tags', tags);
        return { accountsSaved: true };
    },
    addCategory: async ({ request, locals }) => {
        if (!locals.user) return fail(401, { error: 'Non autorizzato' });
        const data = await request.formData();
        const name = cleanName(data.get('name'));
        const type = data.get('type')?.toString();
        const color = data.get('color')?.toString();
        const icon = data.get('icon')?.toString() || 'fa-tag';

        if (!name || (type !== 'income' && type !== 'expense') || !color) return fail(400, { error: 'Dati mancanti' });
        if (await sameName(name, type)) return fail(400, { error: `Esiste già una categoria di ${type === 'income' ? 'entrata' : 'uscita'} chiamata «${name}»` });

        try {
            await db.insert(categories).values({ name, type, color, icon, createdBy: locals.user.id });
            return { success: true };
        } catch(e) {
            return fail(500, { error: 'Errore nel salvataggio' });
        }
    },
    // The movements, recurring movements and rules of the category move to "Altro" of the same type;
    // its budgets are removed (there is nothing left to measure)
    deleteCategory: async ({ request, locals }) => {
        if (!locals.user) return fail(401, { error: 'Non autorizzato' });
        const data = await request.formData();
        const id = parseInt(data.get('id')?.toString() || '0');
        if (!id) return fail(400, { error: 'ID mancante' });
        const [cat] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
        if (!cat) return fail(404, { error: 'Categoria non trovata' });
        if (cat.name === FALLBACK) return fail(400, { error: `«${FALLBACK}» è la categoria di riserva e non si può eliminare (puoi cambiarne colore e icona)` });
        try {
            let moved = 0;
            db.transaction((tx) => {
                moved = tx.update(transactions).set({ category: FALLBACK }).where(and(eq(transactions.category, cat.name), eq(transactions.type, cat.type))).run().changes;
                tx.update(recurringTransactions).set({ category: FALLBACK }).where(and(eq(recurringTransactions.category, cat.name), eq(recurringTransactions.type, cat.type as 'income' | 'expense'))).run();
                tx.update(rules).set({ category: null }).where(and(eq(rules.category, cat.name), ruleOfType(cat.type as 'income' | 'expense'))).run();
                if (cat.type === 'expense') {
                    tx.delete(budgets).where(eq(budgets.category, cat.name)).run();
                    tx.update(deadlines).set({ category: null }).where(eq(deadlines.category, cat.name)).run();
                }
                tx.delete(categories).where(eq(categories.id, id)).run();
            });
            await audit(locals.user, 'category.deleted', `${cat.name} (${moved} movimenti in ${FALLBACK})`);
            return { success: true, message: `Categoria «${cat.name}» eliminata${moved ? `: ${moved} movimenti spostati in «${FALLBACK}»` : ''}` };
        } catch(e) {
            return fail(500, { error: 'Errore nella cancellazione' });
        }
    },
    // Renaming carries the new name everywhere the old one was used: movements, recurring movements,
    // rules and budgets (of the same type only: "Altro" exists for both income and expense)
    editCategory: async ({ request, locals }) => {
        if (!locals.user) return fail(401, { error: 'Non autorizzato' });
        const data = await request.formData();
        const id = parseInt(data.get('id')?.toString() || '0');
        const name = cleanName(data.get('name'));
        const color = data.get('color')?.toString();
        const icon = data.get('icon')?.toString() || 'fa-tag';

        if (!id || !name || !color) return fail(400, { error: 'Dati mancanti' });

        const [cat] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
        if (!cat) return fail(404, { error: 'Categoria non trovata' });
        const oldName = cat.name;
        const renamed = oldName !== name;
        if (renamed && oldName === FALLBACK) return fail(400, { error: `«${FALLBACK}» è la categoria di riserva e non si può rinominare (puoi cambiarne colore e icona)` });
        if (renamed && (await sameName(name, cat.type, id))) return fail(400, { error: `Esiste già una categoria di ${cat.type === 'income' ? 'entrata' : 'uscita'} chiamata «${name}». Per unirle elimina questa: i suoi movimenti andranno in «${FALLBACK}».` });

        try {
            let moved = 0;
            db.transaction((tx) => {
                tx.update(categories).set({ name, color, icon }).where(eq(categories.id, id)).run();
                if (!renamed) return;
                moved = tx.update(transactions).set({ category: name }).where(and(eq(transactions.category, oldName), eq(transactions.type, cat.type))).run().changes;
                tx.update(recurringTransactions).set({ category: name }).where(and(eq(recurringTransactions.category, oldName), eq(recurringTransactions.type, cat.type as 'income' | 'expense'))).run();
                tx.update(rules).set({ category: name }).where(and(eq(rules.category, oldName), ruleOfType(cat.type as 'income' | 'expense'))).run();
                if (cat.type === 'expense') {
                    tx.update(budgets).set({ category: name }).where(eq(budgets.category, oldName)).run();
                    // Deadlines become an expense of this category when paid
                    tx.update(deadlines).set({ category: name }).where(eq(deadlines.category, oldName)).run();
                }
            });
            // Movements deleted in the last 30 days keep the new name too, so restoring them does not bring back the old one
            if (renamed) {
                const trash = await getSetting<{ rows: { category: string; type: string }[] }[]>('trash', []);
                let touched = false;
                for (const b of trash) for (const r of b.rows) if (r.category === oldName && r.type === cat.type) { r.category = name; touched = true; }
                if (touched) await setSetting('trash', trash);
            }
            if (renamed) await audit(locals.user, 'category.renamed', `${oldName} → ${name} (${moved} movimenti)`);
            return { success: true, message: renamed ? `«${oldName}» rinominata in «${name}»: aggiornati ${moved} movimenti, ricorrenti, regole, budget e scadenze` : 'Categoria aggiornata' };
        } catch(e) {
            return fail(500, { error: 'Errore nella modifica' });
        }
    }
};
