<script lang="ts">
	import { base } from '$app/paths';
    import { enhance } from '$app/forms';
    import { goto } from '$app/navigation';
    
    import { compareWithTotal, projectYear, usage, yearElapsed } from '$lib/budget';

    let { data, form } = $props();

    let selectedYear = $state(data.currentYear);
    let selectedMonth = $state(data.currentMonth);

    let formatEuro = (amount: number) => '€' + amount.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const italianMonths = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

    function changePeriod() {
        goto(`${base}/settings/budgets?year=${selectedYear}&month=${selectedMonth}`);
    }

    let globalMonthlyBudget = $derived(data.budgets.find((b: any) => b.category === 'Totale')?.amount || 0);

    // Annual picture: category budgets against the annual cap, and the real spending against both
    const budgetOf = (name: string) => data.annualCategoryBudgets.find((b: any) => b.category === name)?.amount || 0;
    const spendingOf = (name: string) => data.spending.perCategory.find((c) => c.name === name) || { spent: 0, previous: 0, suggested: 0 };
    let categoryBudgetList = $derived(data.categories.map((c) => budgetOf(c.name)));
    let check = $derived(compareWithTotal(categoryBudgetList, data.annualBudget));
    // Spending of the categories that have a budget: the part the category budgets are meant to cover
    let spentInBudgeted = $derived(Math.round(data.categories.filter((c) => budgetOf(c.name) > 0).reduce((a, c) => a + spendingOf(c.name).spent, 0) * 100) / 100);
    let elapsed = $derived(yearElapsed(data.currentYear, new Date()));
    let projection = $derived(projectYear(data.spending.spentYear, elapsed));
    let totalUsage = $derived(usage(data.spending.spentYear, data.annualBudget));
    let sumUsage = $derived(usage(spentInBudgeted, check.sum));
    let missingSuggestions = $derived(data.categories.filter((c) => !budgetOf(c.name) && spendingOf(c.name).suggested > 0).length);
    const barWidth = (u: { pct: number } | null) => Math.min(100, u?.pct || 0);
    // Worth pointing out when the budget is more than 10% below last year's spending, or more than 10% above
    // both last year and this year's pace (lowering it under what is already being spent makes no sense)
    const yearPace = (spent: number) => projectYear(spent, elapsed) ?? spent;
    function advice(budget: number, sp: { spent: number; previous: number; suggested: number }): 'set' | 'raise' | 'lower' | null {
        if (!(sp.suggested > 0)) return null;
        if (!budget) return 'set';
        if (budget < sp.suggested * 0.9) return 'raise';
        if (budget > sp.suggested * 1.1 && budget > yearPace(sp.spent) * 1.1) return 'lower';
        return null;
    }

    function prefill(id: string, amount: number) {
        const input = document.getElementById(id) as HTMLInputElement | null;
        if (input) { input.value = String(amount); input.focus(); }
    }

</script>

<div class="container">
    <div class="page-header">
        <h1><i class="fas fa-bullseye"></i> Gestione Budget</h1>
        <p class="page-subtitle">Imposta limiti di spesa annuali e mensili</p>
    </div>

    <div class="year-bar">
        <button type="button" class="chip" onclick={() => { selectedYear = data.currentYear - 1; changePeriod(); }} aria-label="Anno precedente"><i class="fas fa-chevron-left"></i></button>
        <strong>Anno {data.currentYear}</strong>
        <button type="button" class="chip" onclick={() => { selectedYear = data.currentYear + 1; changePeriod(); }} aria-label="Anno successivo"><i class="fas fa-chevron-right"></i></button>
    </div>

    {#if form?.message}<div class="budget-msg"><i class="fas fa-check-circle"></i> {form.message}</div>{/if}

    <!-- Summary: category budgets vs annual total, and spending vs both -->
    <div class="form-section summary" style="margin-bottom:20px;">
        <h2><i class="fas fa-balance-scale"></i> Riepilogo {data.currentYear}</h2>
        <div class="summary-grid">
            <div class="figure">
                <span class="label">Budget annuale totale</span>
                <strong>{data.annualBudget > 0 ? formatEuro(data.annualBudget) : '—'}</strong>
            </div>
            <div class="figure">
                <span class="label">Somma budget per categoria</span>
                <strong>{formatEuro(check.sum)}</strong>
                <small>{categoryBudgetList.filter((b) => b > 0).length} categorie su {data.categories.length}</small>
            </div>
            <div class="figure">
                <span class="label">Speso nel {data.currentYear}</span>
                <strong class:over={totalUsage?.level === 'danger'}>{formatEuro(data.spending.spentYear)}</strong>
                {#if projection !== null && elapsed < 1}<small>a questo ritmo {formatEuro(projection)} a fine anno</small>{/if}
            </div>
            <div class="figure">
                <span class="label">Speso nel {data.currentYear - 1}</span>
                <strong>{formatEuro(data.spending.previousYear)}</strong>
                {#if data.spending.suggestedTotal > 0}<small>suggerito come totale: {formatEuro(data.spending.suggestedTotal)}</small>{/if}
            </div>
        </div>

        {#if data.annualBudget > 0 && check.sum > 0}
            {#if check.over > 0}
                <p class="note danger"><i class="fas fa-exclamation-triangle"></i> La somma dei budget per categoria supera il budget annuale totale di <strong>{formatEuro(check.over)}</strong>: rispettando ogni categoria sforeresti comunque il totale.</p>
            {:else if check.free > 0}
                <p class="note ok"><i class="fas fa-check-circle"></i> I budget per categoria stanno nel totale: restano <strong>{formatEuro(check.free)}</strong> non assegnati (per le categorie senza budget o come margine).</p>
            {:else}
                <p class="note ok"><i class="fas fa-check-circle"></i> La somma dei budget per categoria è esattamente il budget annuale totale.</p>
            {/if}
        {:else if check.sum > 0}
            <p class="note"><i class="fas fa-info-circle"></i> Nessun budget annuale totale: la somma dei budget per categoria ({formatEuro(check.sum)}) fa da tetto. Puoi impostarla come totale qui sotto.</p>
        {/if}

        {#if totalUsage}
            <div class="bar-label"><span>Speso / budget annuale totale</span><span>{totalUsage.pct.toFixed(0)}%</span></div>
            <div class="budget-bar"><div class="budget-bar-fill {totalUsage.level}" style="width:{barWidth(totalUsage)}%"></div></div>
            {#if totalUsage.level === 'danger'}<p class="note danger" style="margin-top:0;"><i class="fas fa-exclamation-circle"></i> Budget annuale totale superato di {formatEuro(data.spending.spentYear - data.annualBudget)}.</p>
            {:else if projection !== null && elapsed < 1 && projection > data.annualBudget}<p class="note warning" style="margin-top:0;"><i class="fas fa-chart-line"></i> A questo ritmo a fine anno supereresti il totale di {formatEuro(projection - data.annualBudget)}.</p>{/if}
        {/if}
        {#if sumUsage}
            <div class="bar-label"><span>Speso nelle categorie con budget / somma dei loro budget</span><span>{formatEuro(spentInBudgeted)} · {sumUsage.pct.toFixed(0)}%</span></div>
            <div class="budget-bar"><div class="budget-bar-fill {sumUsage.level}" style="width:{barWidth(sumUsage)}%"></div></div>
        {/if}
    </div>

    <!-- 1. Annual TOTAL Budget -->
    <div class="form-section" style="margin-bottom:20px; border-left:4px solid var(--accent-purple);">
        <h2 style="display:flex; justify-content:space-between; align-items:center;">
            <span><i class="fas fa-calendar"></i> Budget Annuale Totale</span>
            <span style="color:var(--accent-purple);">{formatEuro(data.annualBudget)}</span>
        </h2>
        <form method="POST" action="?/setAnnualBudget" use:enhance style="display:flex; gap:10px; align-items:flex-end; flex-wrap:wrap;">
            <input type="hidden" name="year" value={selectedYear}>
            <div class="form-group" style="margin:0; flex:1; min-width:200px;">
                <label for="annual_total_amount">Tetto massimo per l'intero anno {selectedYear} (€)</label>
                <input id="annual_total_amount" type="number" name="amount" min="0" step="1" value={data.annualBudget > 0 ? data.annualBudget : ''} placeholder="Inserisci 0 per rimuovere">
            </div>
            <button type="submit" class="btn-submit btn-auto btn-primary-action"><i class="fas fa-save"></i> Salva</button>
        </form>
        <div class="hints">
            {#if data.spending.suggestedTotal > 0}
                <span class="hint"><i class="fas fa-lightbulb"></i> Nel {data.currentYear - 1} hai speso {formatEuro(data.spending.previousYear)}: suggerito {formatEuro(data.spending.suggestedTotal)}
                    <button type="button" class="chip" onclick={() => prefill('annual_total_amount', data.spending.suggestedTotal)}>Usa</button></span>
            {:else}
                <span class="hint muted"><i class="fas fa-lightbulb"></i> Nessuna spesa registrata nel {data.currentYear - 1}: nessun suggerimento.</span>
            {/if}
            {#if check.sum > 0 && check.sum !== data.annualBudget}
                <span class="hint"><i class="fas fa-calculator"></i> Somma delle categorie: {formatEuro(check.sum)}
                    <button type="button" class="chip" onclick={() => prefill('annual_total_amount', Math.ceil(check.sum))}>Usa</button></span>
            {/if}
        </div>
    </div>

    <!-- 2. Annual PER-CATEGORY Budgets -->
    <div class="form-section" style="margin-bottom:20px; border-left:4px solid var(--accent-green);">
        <h2 style="margin-bottom:5px;"><i class="fas fa-tags"></i> Budget Annuale per Categoria</h2>
        <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:12px;">Limiti di spesa per categoria sull'intero anno {data.currentYear}. Il suggerimento è la spesa del {data.currentYear - 1} arrotondata per eccesso ai 10 €.</p>
        {#if missingSuggestions > 0}
            <form method="POST" action="?/applySuggestions" use:enhance={({ cancel }) => { if (!confirm(`Impostare il budget suggerito per le ${missingSuggestions} categorie che non ne hanno uno?`)) cancel(); }} style="margin:0 0 16px;">
                <input type="hidden" name="year" value={data.currentYear}>
                <button class="chip"><i class="fas fa-magic"></i> Usa i suggerimenti per le {missingSuggestions} categorie senza budget</button>
            </form>
        {/if}

        <div class="categories-grid">
            {#each data.categories as cat}
                {@const catBudget = budgetOf(cat.name)}
                {@const sp = spendingOf(cat.name)}
                {@const u = usage(sp.spent, catBudget)}
                {@const tip = advice(catBudget, sp)}
                <div class="category-budget-row" style="background:var(--bg-input); padding:15px; border-radius:var(--radius-md); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:15px; border-left:3px solid {cat.color}">
                    <div style="display:flex; align-items:center; gap:10px; min-width:150px;">
                        <div class="cat-icon" style="background:{cat.color}; width:36px; height:36px; border-radius:50%; display:flex; justify-content:center; align-items:center; color:white;">
                            <i class="fas {cat.icon}"></i>
                        </div>
                        <div>
                            <span style="font-weight:600;">{cat.name}</span>
                            {#if catBudget > 0}
                                <div style="font-size:0.78rem; color:var(--text-muted);">{formatEuro(catBudget)} / anno</div>
                            {/if}
                            <div class="cat-figures">
                                Speso {formatEuro(sp.spent)}{#if u} · <span class="lvl-{u.level}">{u.pct.toFixed(0)}%</span>{/if}
                                · {data.currentYear - 1}: {formatEuro(sp.previous)}
                            </div>
                        </div>
                    </div>
                    
                    <form method="POST" action="?/setAnnualCategoryBudget" use:enhance style="display:flex; gap:10px; align-items:center; margin:0;">
                        <input type="hidden" name="year" value={selectedYear}>
                        <input type="hidden" name="category" value={cat.name}>
                        <input id="cat_budget_{cat.id}" type="number" name="amount" min="0" step="1" value={catBudget > 0 ? catBudget : ''} placeholder={sp.suggested > 0 ? `sugg. ${sp.suggested}` : 'Nessun limite'} style="width:120px;" aria-label="Budget annuale {cat.name}">
                        <button type="submit" title="Salva Budget {cat.name}" style="background:var(--bg-secondary); border:1px solid var(--border-color); color:var(--text-primary); padding:10px; border-radius:8px; cursor:pointer; min-width:38px;"><i class="fas fa-check"></i></button>
                    </form>
                    {#if u}
                        <div class="budget-bar row-bar"><div class="budget-bar-fill {u.level}" style="width:{barWidth(u)}%"></div></div>
                    {/if}
                    {#if tip}
                        {@const target = tip === 'lower' ? Math.max(sp.suggested, Math.ceil(yearPace(sp.spent) / 10) * 10) : sp.suggested}
                        <div class="hint row-hint">
                            <i class="fas fa-lightbulb"></i>
                            {#if tip === 'set'}Suggerito {formatEuro(sp.suggested)} (spesa {data.currentYear - 1}: {formatEuro(sp.previous)})
                            {:else if tip === 'raise'}Budget più basso della spesa {data.currentYear - 1} ({formatEuro(sp.previous)}): suggerito {formatEuro(sp.suggested)}
                            {:else}Budget ben sopra la spesa {data.currentYear - 1} ({formatEuro(sp.previous)}) e di quest'anno: potresti scendere a {formatEuro(target)}{/if}
                            <button type="button" class="chip" onclick={() => prefill(`cat_budget_${cat.id}`, target)}>Usa</button>
                        </div>
                    {/if}
                </div>
            {/each}
        </div>
    </div>

    <!-- 3. Monthly TOTAL Budget -->
    <div class="form-section" style="border-left:4px solid var(--accent-blue);">
        <h2 style="display:flex; justify-content:space-between; align-items:center;">
            <span><i class="fas fa-globe"></i> Budget Mensile Totale</span>
            <span style="color:var(--accent-blue);">{formatEuro(globalMonthlyBudget)}</span>
        </h2>

        <div style="display:flex; gap:15px; align-items:flex-end; flex-wrap:wrap; margin-bottom:20px; padding-bottom:20px; border-bottom:1px solid var(--border-color);">
            <div class="form-group" style="margin:0;">
                <label for="sel_month">Seleziona Mese</label>
                <select id="sel_month" bind:value={selectedMonth} onchange={changePeriod}>
                    {#each italianMonths as m, i}
                        <option value={i+1}>{m}</option>
                    {/each}
                </select>
            </div>
            <div class="form-group" style="margin:0;">
                <label for="sel_year">Anno</label>
                <input id="sel_year" type="number" bind:value={selectedYear} onchange={changePeriod} style="width:100px;">
            </div>
            <div style="flex:1;"></div>
            <div style="text-align:right;">
                <div style="font-size:0.85rem; color:var(--text-muted);">Periodo Visualizzato</div>
                <div style="font-weight:700; font-size:1.2rem; color:var(--text-primary);">{italianMonths[selectedMonth-1]} {selectedYear}</div>
            </div>
        </div>

        <form method="POST" action="?/setCategoryBudget" use:enhance style="display:flex; gap:10px; align-items:flex-end; flex-wrap:wrap;">
            <input type="hidden" name="year" value={selectedYear}>
            <input type="hidden" name="month" value={selectedMonth}>
            <input type="hidden" name="category" value="Totale">
            <div class="form-group" style="margin:0; flex:1; min-width:200px;">
                <label for="monthly_total_amount">Tetto massimo totale per {italianMonths[selectedMonth-1]} (€)</label>
                <input id="monthly_total_amount" type="number" name="amount" min="0" step="1" value={globalMonthlyBudget > 0 ? globalMonthlyBudget : ''} placeholder="Inserisci 0 per rimuovere">
            </div>
            <button type="submit" class="btn-submit btn-auto btn-primary-action"><i class="fas fa-save"></i> Salva</button>
        </form>
    </div>
</div>

<style>
.categories-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 15px; }
.year-bar { display:flex; align-items:center; gap:10px; margin-bottom:16px; }
.chip { font-size:0.8rem; padding:4px 10px; border-radius:14px; border:1px solid var(--border-color); background:none; color:var(--text-primary); cursor:pointer; }
.budget-msg { background:rgba(46, 204, 113, 0.12); color:var(--accent-green); padding:10px 14px; border-radius:8px; margin-bottom:16px; font-weight:500; }
.summary-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:12px; margin-bottom:12px; }
.figure { background:var(--bg-input); border-radius:var(--radius-md); padding:12px 14px; display:flex; flex-direction:column; gap:2px; }
.figure .label { font-size:0.78rem; color:var(--text-muted); }
.figure strong { font-size:1.2rem; }
.figure strong.over { color:var(--accent-red); }
.figure small { font-size:0.75rem; color:var(--text-muted); }
.note { font-size:0.88rem; padding:8px 12px; border-radius:8px; background:var(--bg-input); margin:10px 0; }
.note.ok { color:var(--accent-green); }
.note.warning { color:var(--accent-orange); }
.note.danger { color:var(--accent-red); background:var(--accent-red-glow); }
.bar-label { display:flex; justify-content:space-between; font-size:0.8rem; color:var(--text-muted); margin:12px 0 4px; gap:10px; }
.hints { display:flex; flex-wrap:wrap; gap:8px 16px; margin-top:12px; }
.hint { font-size:0.8rem; color:var(--text-secondary); display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap; }
.hint i.fa-lightbulb { color:var(--accent-orange); }
.hint.muted { color:var(--text-muted); }
.cat-figures { font-size:0.75rem; color:var(--text-muted); margin-top:2px; }
.lvl-ok { color:var(--accent-green); }
.lvl-warning { color:var(--accent-orange); }
.lvl-danger { color:var(--accent-red); font-weight:600; }
.row-bar { width:100%; height:6px; margin:0; }
.row-hint { width:100%; }
</style>
