<script lang="ts">
	import { base } from '$app/paths';
	import { localDateString } from '$lib/dates';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { isTransferTags, TRANSFER_TAG } from '$lib/transfers';
	import { matchRule, ruleTags } from '$lib/rules';
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';
	import Chart from 'chart.js/auto';
	
	let { data, form } = $props();

	// Computed map for constant O(1) lookups
	let allCategoriesMap: Record<string, any> = $derived(
		data.allCategories.reduce((acc, c) => ({ ...acc, [c.name]: c }), {})
	);

	let formatEuro = (amount: number) => '€' + amount.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	let formatDate = (dateStr: string) => {
		const [y, m, d] = dateStr.split('-');
		return `${d}/${m}/${y}`;
	};
	// Popups: while one is open the page behind must not scroll, only the popup does
	let showInsights = $state(false);
	$effect(() => {
		document.body.style.overflow = editingTransaction || showInsights ? 'hidden' : '';
		return () => { document.body.style.overflow = ''; };
	});
	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') { showInsights = false; }
	}

	// Transaction form state
	let formType: 'income' | 'expense' | 'transfer' = $state('expense');
	let newPaymentMethod: string = $state('bancomat');

	// Transfer between two own accounts: two linked movements (out of one, into the other)
	let accountNames = $derived(data.accounts.map((a) => a.tag));
	let transferFrom = $state('');
	let transferTo = $state('');
	let transferAmount = $state('');
	let transferDescription = $state('');
	let transferMessage = $state('');
	let transferTags: string[] = $state([]);
	let transferError = $derived(form && 'transferError' in form && form.transferError ? String(form.error) : '');
	function openTransfer() {
		// What was already typed in the movement form is carried over
		const desc = (document.getElementById('description') as HTMLInputElement | null)?.value.trim() || '';
		const amount = (document.getElementById('amount') as HTMLInputElement | null)?.value || '';
		if (desc && !transferDescription) transferDescription = desc;
		if (amount && !transferAmount) transferAmount = amount;
		// The account already tagged is the most likely source
		const tagged = currentTags.find((t) => accountNames.includes(t));
		if (!accountNames.includes(transferFrom)) transferFrom = tagged || accountNames[0] || '';
		if (!accountNames.includes(transferTo) || transferTo === transferFrom) transferTo = accountNames.find((a) => a !== transferFrom) || '';
		transferTags = currentTags.filter((t) => t !== TRANSFER_TAG && !accountNames.includes(t));
		transferMessage = '';
		formType = 'transfer';
	}
	function swapTransfer() {
		[transferFrom, transferTo] = [transferTo, transferFrom];
	}

    // Editing State
    let editingTransaction: any = $state(null);
	let currentTags: string[] = $state([]);
	let editTags: string[] = $state([]);

	// Bulk selection on the current page of the list
	let selectedIds: number[] = $state([]);
	let bulkCategory = $state('');
	let bulkTag = $state('');
	let bulkMessage = $state('');
	// Batch id of the last deletion: lets the user undo it
	let undoBatch = $state('');
	let pageIds = $derived(data.transactions.map((t) => t.id));
	let allOnPageSelected = $derived(pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id)));
	function toggleSelected(id: number) {
		selectedIds = selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id];
	}
	function toggleAllOnPage() {
		selectedIds = allOnPageSelected ? selectedIds.filter((id) => !pageIds.includes(id)) : [...new Set([...selectedIds, ...pageIds])];
	}
	const bulkEnhance = ({ formData, cancel }: { formData: FormData; cancel: () => void }) => {
		if (formData.get('op') === 'delete' && !confirm(`Eliminare ${selectedIds.length} movimenti? Potrai annullare per 30 giorni.`)) return cancel();
		formData.set('ids', JSON.stringify(selectedIds));
		return async ({ result, update }: { result: any; update: () => Promise<void> }) => {
			await update();
			if (result.type === 'success') {
				bulkMessage = result.data?.bulk || '';
				undoBatch = result.data?.deleted || '';
				selectedIds = [];
				bulkTag = '';
			}
		};
	};

	const deleteEnhance = ({ cancel }: { cancel: () => void }) => {
		if (!confirm('Eliminare questo movimento? Potrai annullare per 30 giorni.')) return cancel();
		return async ({ result, update }: { result: any; update: () => Promise<void> }) => {
			await update();
			if (result.type === 'success') {
				bulkMessage = result.data?.bulk || '';
				undoBatch = result.data?.deleted || '';
			}
		};
	};
	const undoEnhance = () => async ({ result, update }: { result: any; update: () => Promise<void> }) => {
		await update();
		bulkMessage = result.data?.bulk || result.data?.error || '';
		undoBatch = '';
	};

	// Automatic rules: fill category and tags from the description, unless the category was picked by hand
	let categoryTouched = false;
	let appliedRule: string | null = $state(null);
	function applyRules(description: string) {
		if (formType === 'transfer') return;
		const rule = matchRule(data.rules, description, formType);
		appliedRule = rule ? rule.pattern : null;
		if (!rule) return;
		const select = document.getElementById('category') as HTMLSelectElement | null;
		if (rule.category && select && !categoryTouched && [...select.options].some((o) => o.value === rule.category)) {
			select.value = rule.category;
		}
		for (const t of ruleTags(rule)) if (!currentTags.includes(t)) currentTags.push(t);
		if (rule.markTransfer && !currentTags.includes(TRANSFER_TAG)) currentTags.push(TRANSFER_TAG);
	}

	// Adds or removes a tag in place (the arrays are $state proxies)
	function toggleTag(tags: string[], tag: string) {
		const i = tags.indexOf(tag);
		if (i >= 0) tags.splice(i, 1);
		else tags.push(tag);
	}

	function handleTagInput(e: KeyboardEvent, isEdit = false, list?: string[]) {
		if (e.key === 'Enter' || e.key === ',') {
			e.preventDefault();
			const val = (e.target as HTMLInputElement).value.trim();
			const target = list ?? (isEdit ? editTags : currentTags);
			if (val && !target.includes(val)) target.push(val);
			(e.target as HTMLInputElement).value = '';
		}
	}

    // Search & pagination run on the server: state mirrors the URL query (?q=&cat=&page=...)
    const lf = data.list;
    let itemsPerPage = $state(lf.size);
    let showSearch = $state(!!(lf.q || lf.category || lf.type || lf.paymentMethod || lf.account || lf.tag || lf.min !== null || lf.max !== null || lf.from || lf.to || lf.attachment));
    let searchTerm = $state(lf.q);
    let searchCategory = $state(lf.category);
    let searchType = $state(lf.type);
    let searchPayment = $state(lf.paymentMethod);
    let searchAccount = $state(lf.account);
    let searchTag = $state(lf.tag);
    let searchMinAmount = $state<number | null>(lf.min);
    let searchMaxAmount = $state<number | null>(lf.max);
    let searchFromDate = $state(lf.from);
    let searchToDate = $state(lf.to);
    let searchAttachment = $state(lf.attachment);
    // Only the movements of one import (link from the import page)
    let searchBatch = $state(lf.batch);

    function listUrl(page: number) {
        const params = new URLSearchParams();
        const set = (k: string, v: string | number | null | undefined) => { if (v !== null && v !== undefined && v !== '') params.set(k, String(v)); };
        set('q', searchTerm.trim()); set('cat', searchCategory); set('type', searchType);
        set('pay', searchPayment); set('account', searchAccount); set('tag', searchTag.trim());
        set('min', searchMinAmount); set('max', searchMaxAmount);
        set('from', searchFromDate); set('to', searchToDate); set('att', searchAttachment); set('batch', searchBatch);
        if (data.period !== 'month') set('p', data.period);
        if (itemsPerPage !== 15) set('size', itemsPerPage);
        if (page > 1) set('page', page);
        const qs = params.toString();
        return qs ? `?${qs}` : `${base}/`;
    }

    function goToPage(page: number) {
        goto(listUrl(page), { keepFocus: true, noScroll: true, replaceState: true });
    }

    // Any filter change reloads page 1 (debounced, so typing does not fire a request per key)
    let filterTimer: ReturnType<typeof setTimeout> | undefined;
    let filtersReady = false;
    $effect(() => {
        searchTerm; searchCategory; searchType; searchPayment; searchAccount; searchTag; searchMinAmount; searchMaxAmount;
        searchFromDate; searchToDate; searchAttachment; searchBatch; itemsPerPage;
        if (!filtersReady) { filtersReady = true; return; }
        clearTimeout(filterTimer);
        filterTimer = setTimeout(() => goToPage(1), 350);
    });

    function editTransaction(t: any) {
        editingTransaction = { ...t, date: t.date.split('T')[0] };
		try { editTags = JSON.parse(t.tags || '[]'); } catch(e) { editTags = []; }
    }
    
    function closeEdit() {
        editingTransaction = null;
    }

	function setType(type: 'income' | 'expense' | 'transfer') {
		if (type === 'transfer') return openTransfer();
		formType = type;
	}

	// Clears the foreign-currency and receipt-scan state once a movement has been saved
	function resetExtras() {
		fxOpen = false; fxAmount = ''; fxRate = ''; fxMessage = '';
		receiptSource = null; ocrMessage = '';
	}

	let compressedReceiptBlob: Blob | null = $state(null);
    let receiptFileName: string = $state('');
	// Original photo, kept at full size for the text recognition (the attachment itself is compressed)
	let receiptSource: File | null = $state(null);
	let ocrBusy = $state(false);
	let ocrProgress = $state(0);
	let ocrMessage = $state('');

	// Fills description, amount and date from the receipt photo
	async function readReceipt() {
		if (!receiptSource) return;
		ocrBusy = true;
		ocrProgress = 0;
		ocrMessage = '';
		try {
			const { scanReceipt } = await import('$lib/ocr');
			const { guess } = await scanReceipt(receiptSource, (p) => (ocrProgress = p));
			const set = (id: string, value: string) => {
				const el = document.getElementById(id) as HTMLInputElement | null;
				if (el) { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }
			};
			const desc = document.getElementById('description') as HTMLInputElement | null;
			if (guess.merchant && desc && !desc.value) { set('description', guess.merchant); applyRules(guess.merchant); }
			if (guess.amount !== null) set('amount', guess.amount.toFixed(2));
			if (guess.date) set('date', guess.date);
			ocrMessage = guess.amount !== null || guess.date ? 'Letto: controlla i dati prima di salvare.' : 'Non sono riuscito a leggere lo scontrino: prova con una foto più nitida.';
		} catch (e) {
			ocrMessage = 'Lettura non riuscita: ' + (e as Error).message;
		} finally {
			ocrBusy = false;
		}
	}

	// Foreign currency: amount in euro = foreign amount / rate (1 EUR = rate units)
	let fxOpen = $state(false);
	let fxCurrency = $state('USD');
	let fxAmount = $state('');
	let fxRate = $state('');
	let fxMessage = $state('');
	const fxCurrencies = ['USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'TRY', 'CNY', 'INR', 'BRL', 'MXN', 'AED'];
	function applyFx() {
		const a = parseFloat(fxAmount.replace(',', '.')), r = parseFloat(fxRate.replace(',', '.'));
		const el = document.getElementById('amount') as HTMLInputElement | null;
		if (el && a > 0 && r > 0) el.value = (Math.round((a / r) * 100) / 100).toFixed(2);
	}
	async function fetchRate() {
		fxMessage = '';
		const date = (document.getElementById('date') as HTMLInputElement | null)?.value || localDateString();
		try {
			const res = await fetch(`${base}/api/fx?currency=${fxCurrency}&date=${date}`);
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'errore');
			const body = await res.json();
			fxRate = String(body.rate);
			fxMessage = `Cambio BCE del ${formatDate(body.date)}`;
			applyFx();
		} catch (e) {
			fxMessage = (e as Error).message;
		}
	}

	async function handleFileSelect(e: any) {
		const file = e.target.files[0];
		if (!file) {
            compressedReceiptBlob = null;
            receiptFileName = '';
            return;
        }

        receiptFileName = file.name;
		receiptSource = file.type.startsWith('image/') ? file : null;
		ocrMessage = '';

		if (file.type.startsWith('image/')) {
			const img = new Image();
			img.src = URL.createObjectURL(file);
			await new Promise(r => img.onload = r);

			let width = img.width;
			let height = img.height;
			const maxDim = 1200;

			if (width > height && width > maxDim) {
				height *= maxDim / width;
				width = maxDim;
			} else if (height > maxDim) {
				width *= maxDim / height;
				height = maxDim;
			}

			const canvas = document.createElement('canvas');
			canvas.width = width;
			canvas.height = height;
			const ctx = canvas.getContext('2d');
			ctx?.drawImage(img, 0, 0, width, height);

			canvas.toBlob((blob) => {
				compressedReceiptBlob = blob;
			}, 'image/webp', 0.6);
		} else {
			// PDFs or other formats
			compressedReceiptBlob = file; 
		}
	}

    // CC Widget State & Logic
    let showCcWidget = $state(false);
    // List of the card expenses still to settle, with selection to settle only some of them
    let showCcList = $state(false);
    let ccSelected: number[] = $state([]);
    let ccSelectedTotal = $derived(data.ccUnsettled.filter((t) => ccSelected.includes(t.id)).reduce((a, t) => a + t.amount, 0));
    function toggleCc(id: number) {
        ccSelected = ccSelected.includes(id) ? ccSelected.filter((x) => x !== id) : [...ccSelected, id];
    }
    // Pre-fill bulk-settle from date: last settled CC date, or first of last month
    let ccSettleFromDate = $state(data.lastSettledDate || '');
    // Pre-fill bulk-settle to date: today
    let ccSettleToDate = $state(localDateString());
    $effect(() => {
        if (!ccSettleFromDate) {
            const today = new Date();
            let y = today.getFullYear();
            let m = today.getMonth(); // 0-indexed
            if (m === 0) { m = 11; y -= 1; } else { m -= 1; }
            ccSettleFromDate = `${y}-${String(m + 1).padStart(2, '0')}-01`;
        }
    });

	const italianMonths = [
		'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 
		'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'
	];

	// Charts
	let chartCanvas: HTMLCanvasElement;
	let chartInstance: any = null;
	let currentChartType = $state('doughnut');

	onMount(() => {
		renderChart('expense'); // Default filter show expenses pie
	});

	function renderChart(filter: 'expense'|'income'|'all') {
		if (chartInstance) chartInstance.destroy();
		if (!chartCanvas) return;

		const ctx = chartCanvas.getContext('2d');
		if (!ctx) return;
		
        Chart.defaults.color = getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#e2e8f0';
        Chart.defaults.borderColor = getComputedStyle(document.documentElement).getPropertyValue('--border-color').trim() || 'rgba(255, 255, 255, 0.1)';
		
		if (currentChartType === 'doughnut') {
			let labels = [];
			let d = [];
			let bg = [];
			
			for (let i = 0; i < data.chartData.category.labels.length; i++) {
				const cat = data.chartData.category.labels[i];
				const val = filter === 'expense' ? data.chartData.category.expenses[i] 
						 : filter === 'income' ? data.chartData.category.incomes[i] 
						 : data.chartData.category.expenses[i] + data.chartData.category.incomes[i];
				
				if (val > 0) {
					labels.push(cat);
					d.push(val);
					bg.push(allCategoriesMap[cat]?.color || '#999');
				}
			}

			chartInstance = new Chart(ctx, {
				type: 'doughnut',
				data: { labels, datasets: [{ data: d, backgroundColor: bg, borderWidth: 0 }] },
				options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, cutout: '75%' }
			});
		} else if (currentChartType === 'line') {
			chartInstance = new Chart(ctx, {
				type: 'line',
				data: {
					labels: data.chartData.trend.labels.map(l => l.substring(8,10) + '/' + l.substring(5,7)),
					datasets: [
						{ label: 'Entrate', data: data.chartData.trend.income, borderColor: '#2ecc71', backgroundColor: 'rgba(46, 204, 113, 0.1)', fill: true, tension: 0.4 },
						{ label: 'Uscite', data: data.chartData.trend.expense, borderColor: '#e74c3c', backgroundColor: 'rgba(231, 76, 60, 0.1)', fill: true, tension: 0.4 }
					]
				},
				options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
			});
		} else if (currentChartType === 'bar') {
			chartInstance = new Chart(ctx, {
				type: 'bar',
				data: {
					labels: italianMonths.map(m => m.substring(0,3)),
					datasets: [
						{ label: 'Entrate', data: data.chartData.monthly.income, backgroundColor: '#2ecc71', borderRadius: 4 },
						{ label: 'Uscite', data: data.chartData.monthly.expense, backgroundColor: '#e74c3c', borderRadius: 4 }
					]
				},
				options: { responsive: true, maintainAspectRatio: false }
			});
		}
	}

	$effect(() => {
		// Re-render when chart type changes
		renderChart('expense'); // using default filter for simplicity
	});
</script>

<svelte:window onkeydown={onKey} />

<div class="container">
	<!-- Dashboard Cards -->
	<div class="period-tabs">
		{#each [['month', 'Questo mese'], ['year', 'Quest\'anno'], ['all', 'Tutto']] as [key, label]}
			<a href="?p={key}" data-sveltekit-noscroll class="period-tab {data.period === key ? 'on' : ''}">{label}</a>
		{/each}
	</div>
	<div class="dashboard">
		<div class="summary-card card-income">
			<div class="card-icon"><i class="fas fa-arrow-down"></i></div>
			<div class="card-content">
				<h3>Entrate{data.period === 'all' ? ' totali' : data.period === 'year' ? ' dell\'anno' : ' del mese'}</h3>
				<p class="amount income-amount">{formatEuro(data.summary.totalIncome)}</p>
			</div>
		</div>

		<div class="summary-card card-expense">
			<div class="card-icon"><i class="fas fa-arrow-up"></i></div>
			<div class="card-content">
				<h3>Uscite{data.period === 'all' ? ' totali' : data.period === 'year' ? ' dell\'anno' : ' del mese'}</h3>
				<p class="amount expense-amount">{formatEuro(data.summary.totalExpenses)}</p>
			</div>
		</div>

		<div class="summary-card card-balance {data.summary.balance >= 0 ? 'positive' : 'negative'}">
			<div class="card-icon"><i class="fas fa-balance-scale"></i></div>
			<div class="card-content">
				<h3>Bilancio</h3>
				<p class="amount balance-amount">{data.summary.balance >= 0 ? '+' : ''}{formatEuro(data.summary.balance)}</p>
			</div>
		</div>

		<div role="button" tabindex="0" class="summary-card card-cc" style="cursor:pointer; border:1px solid {showCcWidget ? 'var(--accent-blue-light)' : 'transparent'}; transition:var(--transition);" onclick={() => showCcWidget = !showCcWidget} onkeydown={(e) => { if(e.key==='Enter') showCcWidget = !showCcWidget; }}>
			<div class="card-icon" style="background:rgba(52, 152, 219, 0.15); color:{data.ccUnsettledTotal > 0 ? 'var(--accent-orange, #e67e22)' : 'var(--accent-green)'};"><i class="fas fa-credit-card"></i></div>
			<div class="card-content">
				<h3>Carta di Credito</h3>
				<p class="amount" style="color:{data.ccUnsettledTotal > 0 ? 'var(--accent-orange, #e67e22)' : 'var(--accent-green)'}">{formatEuro(data.ccUnsettledTotal)}</p>
				<p style="font-size:0.75rem; color:var(--text-muted); margin-top:6px; display:flex; align-items:center; gap:6px;">
					<i class="fas fa-hourglass-half"></i> {data.ccUnsettledCount} {data.ccUnsettledCount === 1 ? 'spesa' : 'spese'} da saldare
					<i class="fas fa-chevron-{showCcWidget ? 'up' : 'down'}" style="margin-left:auto;"></i>
				</p>
			</div>
		</div>
	</div>

	{#if showCcWidget}
	<div style="margin-top:-15px; margin-bottom:30px; background: linear-gradient(135deg, var(--bg-secondary) 0%, rgba(52, 152, 219, 0.05) 100%); border: 1px solid var(--border-color); border-left: 4px solid var(--accent-blue); padding:20px; border-radius:var(--radius-md); animation: fadeIn 0.2s ease;">
		{#if data.ccUnsettledTotal > 0}
		<div style="margin-bottom:16px; padding-bottom:16px; border-bottom:1px solid var(--border-color);">
			<p style="color:var(--text-muted); font-size:0.875rem;"><i class="fas fa-info-circle"></i> Totale CC in sospeso (non ancora saldato): <strong style="color:var(--accent-orange, #e67e22);">{formatEuro(data.ccUnsettledTotal)}</strong> — {data.ccUnsettledCount} {data.ccUnsettledCount === 1 ? 'transazione' : 'transazioni'}</p>
		</div>
		{:else}
		<div style="margin-bottom:16px; padding-bottom:16px; border-bottom:1px solid var(--border-color);">
			<p style="color:var(--accent-green); font-size:0.875rem;"><i class="fas fa-check-circle"></i> Nessuna spesa CC in sospeso. Tutto saldato!</p>
		</div>
		{/if}

		{#if data.ccUnsettled.length > 0}
		<div class="cc-list-block">
			<button type="button" class="btn-submit btn-auto btn-secondary" onclick={() => (showCcList = !showCcList)}>
				<i class="fas fa-list"></i> {showCcList ? 'Nascondi' : 'Vedi'} le {data.ccUnsettled.length} spese da saldare
				<i class="fas fa-chevron-{showCcList ? 'up' : 'down'}"></i>
			</button>
			{#if showCcList}
				<div class="table-responsive cc-list" transition:slide={{ duration: 200 }}>
					<table>
						<thead>
							<tr>
								<th style="width:30px;"><input type="checkbox" aria-label="Seleziona tutte"
									checked={ccSelected.length === data.ccUnsettled.length}
									onchange={() => (ccSelected = ccSelected.length === data.ccUnsettled.length ? [] : data.ccUnsettled.map((t) => t.id))}></th>
								<th>Data</th><th>Descrizione</th><th>Categoria</th><th style="text-align:right;">Importo</th>
							</tr>
						</thead>
						<tbody>
							{#each data.ccUnsettled as t (t.id)}
								<tr>
									<td><input type="checkbox" checked={ccSelected.includes(t.id)} onchange={() => toggleCc(t.id)} aria-label="Seleziona spesa"></td>
									<td>{formatDate(t.date)}</td>
									<td class="cc-desc">{t.description}</td>
									<td><span class="category-tag" style="background-color: {allCategoriesMap[t.category]?.color || '#999'}">{t.category}</span></td>
									<td class="expense-amount" style="text-align:right;">{formatEuro(t.amount)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<form method="POST" action="?/settleSelected" class="cc-list-actions" use:enhance={({ formData, cancel }) => {
					if (!confirm(`Segnare come saldate ${ccSelected.length} spese (${formatEuro(ccSelectedTotal)})?`)) return cancel();
					formData.set('ids', JSON.stringify(ccSelected));
					return async ({ update }) => { await update(); ccSelected = []; };
				}}>
					<span>{ccSelected.length ? `${ccSelected.length} selezionate · ${formatEuro(ccSelectedTotal)}` : 'Seleziona le spese addebitate per segnarle come saldate'}</span>
					<button type="submit" class="btn-submit btn-auto btn-primary-action" disabled={ccSelected.length === 0}>
						<i class="fas fa-check"></i> Segna come saldate
					</button>
				</form>
			{/if}
		</div>
		{/if}
		<form method="POST" action="?/settleCC" use:enhance={({ cancel, formData }) => {
			if (!confirm(`Segna come saldati tutti gli acquisti CC dal ${ccSettleFromDate} al ${ccSettleToDate}?`)) { cancel(); }
			return async ({ update }) => { await update(); };
		}}>
			<div style="color: var(--accent-blue); font-weight:600; margin-bottom:12px; font-size:0.9rem;"><i class="fas fa-check-double"></i> Salda in blocco</div>
			<div style="display:flex; gap:16px; flex-wrap:wrap; align-items:flex-end;">
				<div style="display:flex; flex-direction:column; gap:6px;">
					<label style="font-size:0.8rem; color:var(--text-muted); font-weight:600;">Dal:</label>
					<input type="date" name="from_date" bind:value={ccSettleFromDate} class="input-sm" style="width:auto;">
				</div>
				<div style="display:flex; flex-direction:column; gap:6px;">
					<label style="font-size:0.8rem; color:var(--text-muted); font-weight:600;">Al:</label>
					<input type="date" name="to_date" bind:value={ccSettleToDate} class="input-sm" style="width:auto;">
				</div>
				<button type="submit" style="padding:8px 20px; background:var(--accent-blue); color:white; border:none; border-radius:6px; font-weight:600; cursor:pointer; display:flex; align-items:center; gap:8px; transition:opacity 0.2s;" disabled={data.ccUnsettledTotal === 0}>
					<i class="fas fa-check-double"></i> Segna come Saldate
				</button>
			</div>
			{#if data.lastSettledDate}
			<p style="font-size:0.75rem; color:var(--text-muted); margin-top:8px;"><i class="fas fa-history"></i> Ultima CC saldata: {formatDate(data.lastSettledDate)}</p>
			{/if}
		</form>
	</div>
	{/if}


	<!-- Where the money is: accounts and what is really available -->
	<div class="finance-row">
		{#if data.accounts.length > 0}
		<section class="month-card">
			<h3><i class="fas fa-university"></i> Saldi per conto</h3>
			<div class="accounts">
				{#each data.accounts as a}
					<button type="button" class="account" onclick={() => { searchAccount = a.tag; showSearch = true; }} title="Mostra i movimenti di {a.tag}">
						<span class="label">{a.tag}</span>
						<strong class={a.balance < 0 ? 'expense-amount' : ''}>{formatEuro(a.balance)}</strong>
					</button>
				{/each}
			</div>
			<p class="month-note">Entrate e uscite con il tag del conto, trasferimenti inclusi.</p>
		</section>
		{/if}

		{#each [data.position] as p}
		<section class="month-card">
			<h3><i class="fas fa-wallet"></i> Finanze attuali</h3>
			<div class="position-main">
				<div>
					<span class="label">Disponibile oggi</span>
					<strong class="position-total {p.available < 0 ? 'expense-amount' : 'income-amount'}">{formatEuro(p.available)}</strong>
				</div>
				<div>
					<span class="label">Stima a fine mese</span>
					<strong class="position-total {p.endOfMonth < 0 ? 'expense-amount' : ''}">{formatEuro(p.endOfMonth)}</strong>
				</div>
			</div>
			<details class="position-details">
				<summary><span class="when-closed">Mostra il dettaglio</span><span class="when-open">Nascondi il dettaglio</span></summary>
				<ul class="position-rows">
					<li><span>{p.hasAccounts ? 'Liquidità sui conti' : 'Saldo complessivo'}</span><strong>{formatEuro(p.bank)}</strong></li>
					<li><span>− Carta di credito da saldare</span><strong class={p.cardTotal > 0 ? 'expense-amount' : ''}>{formatEuro(p.cardTotal)}</strong></li>
					<li class="sum"><span>= Disponibile</span><strong>{formatEuro(p.available)}</strong></li>
					{#if p.goalsSaved > 0}
						<li><span>− Accantonato negli <a href="{base}/goals">obiettivi</a></span><strong>{formatEuro(p.goalsSaved)}</strong></li>
						<li class="sum"><span>= Libero da obiettivi</span><strong>{formatEuro(p.free)}</strong></li>
					{/if}
					{#if p.hasAssets}
						<li><span>+ Beni e investimenti <small>({formatEuro(p.liabilities)} di debiti)</small></span><strong>{formatEuro(p.assets - p.liabilities)}</strong></li>
						<li class="sum"><span>= <a href="{base}/wealth">Patrimonio netto</a></span><strong>{formatEuro(p.netWorth)}</strong></li>
					{/if}
					{#if p.pendingIncome > 0 || p.pendingExpense > 0}
						<li><span>Ricorrenti fino a fine mese</span><strong>{#if p.pendingIncome > 0}<span class="income-amount">+{formatEuro(p.pendingIncome)}</span> {/if}{#if p.pendingExpense > 0}<span class="expense-amount">−{formatEuro(p.pendingExpense)}</span>{/if}</strong></li>
					{/if}
				</ul>
				<p class="month-note">
					{#if p.hasAccounts}Saldi dei conti definiti in Categorie → Conti. Le spese con carta non ancora addebitate sono ancora in banca fino al saldo.{:else}Nessun conto definito: uso il saldo di tutti i movimenti. Definisci i conti in Categorie → Conti per un dato più preciso.{/if}
				</p>
			</details>
		</section>
		{/each}
	</div>

	{#if data.conflictCount > 0}
		<a class="insights-bar has-warn" href="{base}/conflicts" style="text-decoration:none;">
			<i class="fas fa-code-compare"></i>
			<span>Possibili doppioni dalla banca da verificare</span>
			<span class="insights-badge">{data.conflictCount}</span>
			<i class="fas fa-chevron-right" style="margin-left:auto;"></i>
		</a>
	{/if}

	{#if data.insights.items.length > 0}
		{@const warnCount = data.insights.items.filter((i) => i.level === 'warn').length}
		<button type="button" class="insights-bar {warnCount > 0 ? 'has-warn' : ''}" onclick={() => (showInsights = true)}>
			<i class="fas fa-lightbulb"></i>
			<span>Consigli e anomalie</span>
			<span class="insights-badge">{warnCount > 0 ? `${warnCount} da vedere` : `${data.insights.items.length}`}</span>
			<i class="fas fa-chevron-right" style="margin-left:auto;"></i>
		</button>
	{/if}

	<!-- This month, deadlines and what is coming -->
	<div class="month-panel">
		<div class="month-card">
			<h3><i class="fas fa-calendar-check"></i> {italianMonths[data.currentMonth - 1]} {data.currentYear}</h3>
			<div class="month-figures">
				<div><span class="label">Spese finora</span><strong class="expense-amount">{formatEuro(data.summary.monthExpenses)}</strong></div>
				<div><span class="label">Entrate</span><strong class="income-amount">{formatEuro(data.summary.monthIncome)}</strong></div>
				<div title="Spese finora + stesso ritmo giornaliero per i giorni rimanenti + ricorrenti ancora da addebitare">
					<span class="label">Previsione fine mese</span>
					<strong class={data.budget.monthly > 0 && data.forecast.expense > data.budget.monthly ? 'expense-amount' : ''}>{formatEuro(data.forecast.expense)}</strong>
				</div>
			</div>
			{#if data.budget.monthly > 0}
				{@const pct = (data.summary.monthExpenses / data.budget.monthly) * 100}
				{@const forecastPct = Math.min((data.forecast.expense / data.budget.monthly) * 100, 100)}
				<div class="budget-bar" style="position:relative; margin-top:12px;">
					<div class="budget-bar-fill {pct > 90 ? 'danger' : pct > 70 ? 'warning' : 'ok'}" style="width:{Math.min(pct, 100)}%"></div>
					<div class="forecast-marker" style="left:{forecastPct}%" title="Previsione fine mese"></div>
				</div>
				<p class="month-note">
					{pct.toFixed(0)}% del budget di {formatEuro(data.budget.monthly)} · giorno {data.forecast.dayOfMonth} di {data.forecast.daysInMonth}
					{#if data.forecast.expense > data.budget.monthly}
						· <span class="expense-amount">a questo ritmo sfori di {formatEuro(data.forecast.expense - data.budget.monthly)}</span>
					{/if}
				</p>
			{:else}
				<p class="month-note">Imposta un budget mensile in <a href="{base}/settings/budgets">Budget</a> per confrontare la previsione.</p>
			{/if}
			{#if data.forecast.pendingRecurring > 0}
				<p class="month-note"><i class="fas fa-sync-alt"></i> Ricorrenti ancora da addebitare questo mese: {formatEuro(data.forecast.pendingRecurring)}</p>
			{/if}
			{#each data.budget.warnings as w}
				<p class="month-note" style="color:{w.pct >= 100 ? 'var(--accent-red)' : 'var(--accent-orange, #e67e22)'}">
					<i class="fas fa-exclamation-triangle"></i> {w.category}: {formatEuro(w.spent)} su {formatEuro(w.limit)} ({w.pct.toFixed(0)}%)
				</p>
			{/each}
		</div>

		{#if data.deadlines.length > 0}
		<div class="month-card">
			<h3><i class="fas fa-bell"></i> Scadenze</h3>
			<ul class="upcoming">
				{#each data.deadlines.slice(0, 6) as d}
					<li>
						<span class="when {d.daysLeft < 0 ? 'expense-amount' : ''}">{d.daysLeft < 0 ? 'scaduta' : d.daysLeft === 0 ? 'oggi' : d.daysLeft + ' gg'}</span>
						<span class="what">{d.title}<small> · {formatDate(d.dueDate).slice(0, 5)}</small></span>
						<span>{d.amount > 0 ? formatEuro(d.amount) : ''}</span>
					</li>
				{/each}
			</ul>
			<p class="month-note"><a href="{base}/deadlines">Gestisci le scadenze</a></p>
		</div>
		{/if}

		{#if data.upcoming.length > 0}
		{@const out = data.upcoming.filter((u) => u.type === 'expense').reduce((a, u) => a + u.amount, 0)}
		{@const inn = data.upcoming.filter((u) => u.type === 'income').reduce((a, u) => a + u.amount, 0)}
		<div class="month-card">
			<h3><i class="fas fa-calendar-alt"></i> Prossimi 30 giorni</h3>
			<ul class="upcoming">
				{#each data.upcoming.slice(0, 6) as u}
					<li>
						<span class="when">{formatDate(u.date).slice(0, 5)}</span>
						<span class="what">{u.description}{#if u.account}<small> · {u.account}</small>{/if}</span>
						<span class={u.type === 'expense' ? 'expense-amount' : 'income-amount'}>{u.type === 'expense' ? '-' : '+'}{formatEuro(u.amount)}</span>
					</li>
				{/each}
			</ul>
			<p class="month-note">
				Uscite previste {formatEuro(out)}{#if inn > 0} · entrate {formatEuro(inn)}{/if}
				· <a href="{base}/settings/recurring">{data.upcoming.length > 6 ? `tutte le ${data.upcoming.length} scadenze` : 'gestisci ricorrenti'}</a>
			</p>
		</div>
		{/if}

	</div>

	<!-- Main Content -->
	<div class="main-content">
		<!-- Form Section -->
		<div class="form-section">
            <h2 style="display:flex; justify-content:space-between; align-items:center;">
                <span><i class="fas fa-plus-circle"></i> Nuova Transazione</span>
            </h2>

            {#if form?.error && !transferError}
                <div class="error-msg" style="background:var(--accent-red-glow); color:var(--accent-red); padding:12px; border-radius:8px; margin-bottom:15px; font-weight:500;">
                    <i class="fas fa-exclamation-circle"></i> {form.error}
                </div>
            {/if}

			<!-- Type Toggle -->
			<div class="type-toggle">
				<button type="button" class="type-btn {formType === 'expense' ? 'active' : ''}" data-type="expense" onclick={() => setType('expense')}>
					<i class="fas fa-arrow-up"></i> Uscita
				</button>
				<button type="button" class="type-btn {formType === 'income' ? 'active' : ''}" data-type="income" onclick={() => setType('income')}>
					<i class="fas fa-arrow-down"></i> Entrata
				</button>
				<button type="button" class="type-btn {formType === 'transfer' ? 'active' : ''}" data-type="transfer" onclick={() => setType('transfer')} title="Spostamento tra due tuoi conti: crea l'uscita da uno e l'entrata nell'altro">
					<i class="fas fa-exchange-alt"></i> Trasferimento
				</button>
			</div>

			{#if formType === 'transfer'}
			{#if transferMessage}
				<div class="transfer-ok"><i class="fas fa-check-circle"></i> {transferMessage}</div>
			{/if}
			{#if accountNames.length < 2}
				<p class="month-note">
					Per un trasferimento servono almeno due conti. Elencali in <a href="{base}/settings/categories">Categorie → Conti</a>
					(ad esempio <em>BancoPosta</em> e <em>Libretto</em>).
				</p>
			{:else}
			<form method="POST" action="?/addTransfer" use:enhance={() => async ({ result, update }) => {
				await update({ reset: false });
				if (result.type !== 'success') return;
				transferMessage = String(result.data?.transfer || 'Trasferimento registrato');
				transferAmount = '';
				transferDescription = '';
				transferTags = [];
			}}>
				<div class="transfer-accounts">
					<div class="form-group">
						<label for="transfer_from">Da conto</label>
						<select id="transfer_from" name="from" bind:value={transferFrom} required>
							{#each accountNames as a}<option value={a}>{a}</option>{/each}
						</select>
					</div>
					<button type="button" class="swap-btn" onclick={swapTransfer} title="Inverti i conti" aria-label="Inverti i conti"><i class="fas fa-arrow-right"></i></button>
					<div class="form-group">
						<label for="transfer_to">A conto</label>
						<select id="transfer_to" name="to" bind:value={transferTo} required>
							{#each accountNames as a}<option value={a} disabled={a === transferFrom}>{a}</option>{/each}
						</select>
					</div>
				</div>
				<div class="form-row">
					<div class="form-group">
						<label for="transfer_amount">Importo (€)</label>
						<input type="number" id="transfer_amount" name="amount" min="0.01" step="0.01" required placeholder="0,00" bind:value={transferAmount}>
					</div>
					<div class="form-group">
						<label for="transfer_date">Data</label>
						<input type="date" id="transfer_date" name="date" required value={localDateString()}>
					</div>
				</div>
				<div class="form-group">
					<label for="transfer_description">Descrizione <small class="muted-note">(facoltativa)</small></label>
					<input type="text" id="transfer_description" name="description" maxlength="200" bind:value={transferDescription} placeholder="{TRANSFER_TAG} {transferFrom || 'A'} → {transferTo || 'B'}">
				</div>
				<div class="form-group">
					<label for="transfer_tag_input">Altri tag <small class="muted-note">(facoltativi, premi Invio)</small></label>
					<div class="tags-input-container">
						{#each transferTags as t, i}
							<span class="tag-pill">{t} <button type="button" onclick={() => transferTags.splice(i, 1)} aria-label="Togli il tag {t}"><i class="fas fa-times"></i></button></span>
						{/each}
						<input type="text" id="transfer_tag_input" placeholder="Aggiungi tag..." list="tags_list" onkeydown={(e) => handleTagInput(e, false, transferTags)}>
						<input type="hidden" name="tags" value={JSON.stringify(transferTags)}>
					</div>
				</div>
				{#if transferError}
					<div class="error-msg" style="background:var(--accent-red-glow); color:var(--accent-red); padding:10px; border-radius:8px; margin-bottom:12px;"><i class="fas fa-exclamation-circle"></i> {transferError}</div>
				{/if}
				<div class="transfer-preview">
					<div><span class="type-badge type-transfer">out</span> <strong>{transferFrom || '—'}</strong> <span class="expense-amount">−{formatEuro(+transferAmount || 0)}</span></div>
					<div><span class="type-badge type-transfer">in</span> <strong>{transferTo || '—'}</strong> <span class="income-amount">+{formatEuro(+transferAmount || 0)}</span></div>
					<small>Due movimenti collegati con il tag <code>{TRANSFER_TAG}</code>: cambiano i saldi dei conti ma non contano come entrate o uscite. Modificando o eliminando uno dei due si aggiorna anche l'altro.</small>
				</div>
				<button type="submit" class="btn-submit transfer-mode" disabled={!transferFrom || !transferTo || transferFrom === transferTo}>
					<i class="fas fa-exchange-alt"></i> Registra trasferimento
				</button>
			</form>
			{/if}
			{:else}

			<form method="POST" action="?/addTransaction" enctype="multipart/form-data" use:enhance={({ formData }) => {
				if (compressedReceiptBlob) {
					formData.set('receipt', compressedReceiptBlob, compressedReceiptBlob.type === 'image/webp' ? 'receipt.webp' : receiptFileName);
				}
				return async ({ result, update }) => {
					// A conflict or an error keeps what was typed: only a saved movement clears the form
					await update({ reset: result.type === 'success' });
					if (result.type !== 'success') return;
					currentTags = [];
					formType = 'expense';
					categoryTouched = false;
					appliedRule = null;
                    compressedReceiptBlob = null;
                    receiptFileName = '';
                    resetExtras();
                    const fInput = document.getElementById('receipt_file') as HTMLInputElement;
                    if (fInput) fInput.value = '';
				};
			}}>
				<input type="hidden" name="type" value={formType}>

				<div class="form-group">
					<label for="description">Descrizione</label>
					<input type="text" id="description" name="description" required placeholder="Per cosa è questa transazione?" list="desc_list" onchange={(e) => applyRules(e.currentTarget.value)}>
					{#if appliedRule}<small class="rule-hint"><i class="fas fa-magic"></i> Regola applicata: «{appliedRule}»</small>{/if}
				</div>

				<div class="form-group">
					<label>Tags (premi Invio o Virgola)</label>
					<div class="tags-input-container">
						{#each currentTags as t, i}
							<span class="tag-pill">
								{t} <button type="button" onclick={() => currentTags.splice(i, 1)}><i class="fas fa-times"></i></button>
							</span>
						{/each}
						<input type="text" placeholder="Aggiungi tag..." list="tags_list" onkeydown={(e) => handleTagInput(e, false)}>
						<input type="hidden" name="tags" value={JSON.stringify(currentTags)}>
					</div>
					<div class="quick-tags">
						<button type="button" class="quick-tag {currentTags.includes(TRANSFER_TAG) ? 'on' : ''}" onclick={() => (currentTags.includes(TRANSFER_TAG) || accountNames.length < 2 ? toggleTag(currentTags, TRANSFER_TAG) : openTransfer())} title={accountNames.length < 2 ? 'Spostamento tra conti: non conta come entrata o uscita' : 'Spostamento tra due tuoi conti: chiede da dove a dove e crea i due movimenti'}>
							<i class="fas fa-exchange-alt"></i> {TRANSFER_TAG}
						</button>
						{#each data.accounts as a}
							<button type="button" class="quick-tag {currentTags.includes(a.tag) ? 'on' : ''}" onclick={() => toggleTag(currentTags, a.tag)}>{a.tag}</button>
						{/each}
					</div>
				</div>

				<div class="form-row">
					<div class="form-group">
						<label for="amount">Importo (€)</label>
						<input type="number" id="amount" name="amount" min="0.01" step="0.01" required placeholder="0,00" readonly={fxOpen && !!fxRate && !!fxAmount}>
						<button type="button" class="quick-tag" style="margin-top:6px;" onclick={() => { fxOpen = !fxOpen; if (!fxOpen) { fxAmount = ''; fxRate = ''; fxMessage = ''; } }}>
							<i class="fas fa-globe"></i> {fxOpen ? 'Solo euro' : 'Valuta estera'}
						</button>
					</div>
					<div class="form-group">
						<label for="date">Data</label>
						<input type="date" id="date" name="date" required value={localDateString()}>
					</div>
				</div>

				{#if fxOpen}
					<div class="form-row fx-box">
						<div class="form-group">
							<label for="orig_currency">Valuta</label>
							<select id="orig_currency" name="orig_currency" bind:value={fxCurrency} onchange={() => { fxRate = ''; }}>
								{#each fxCurrencies as c}<option value={c}>{c}</option>{/each}
							</select>
						</div>
						<div class="form-group">
							<label for="orig_amount">Importo in valuta</label>
							<input type="number" id="orig_amount" name="orig_amount" min="0.01" step="0.01" bind:value={fxAmount} oninput={applyFx}>
						</div>
						<div class="form-group">
							<label for="fx_rate">Cambio (1 € = …)</label>
							<input type="number" id="fx_rate" name="fx_rate" min="0.000001" step="any" bind:value={fxRate} oninput={applyFx}>
							<button type="button" class="quick-tag" style="margin-top:6px;" onclick={fetchRate}><i class="fas fa-download"></i> Cambio BCE</button>
						</div>
					</div>
					{#if fxMessage}<p class="month-note" style="margin-top:-6px;">{fxMessage}</p>{/if}
				{/if}

				<div class="form-group">
					<label for="category">Categoria</label>
					<select id="category" name="category" required onchange={() => (categoryTouched = true)}>
						{#if formType === 'expense'}
							<optgroup label="— Categorie Uscite —">
								{#each data.expenseCategories as cat}
									<option value={cat.name}>{cat.name}</option>
								{/each}
							</optgroup>
						{:else}
							<optgroup label="— Categorie Entrate —">
								{#each data.incomeCategories as cat}
									<option value={cat.name}>{cat.name}</option>
								{/each}
							</optgroup>
						{/if}
					</select>
				</div>

				<div class="form-group" style="margin-top:15px; margin-bottom:20px;">
					<label for="receipt_file"><i class="fas fa-paperclip"></i> Allega Scontrino / Ricevuta (Opzionale)</label>
					<input type="file" id="receipt_file" accept="image/*,application/pdf" onchange={handleFileSelect}>
                    {#if compressedReceiptBlob && receiptFileName}
                        <div style="font-size:0.8rem; color:var(--accent-green); margin-top:5px; font-weight:600;"><i class="fas fa-check-circle"></i> {receiptFileName} pronto ({Math.round(compressedReceiptBlob.size / 1024)} KB)</div>
                    {/if}
					{#if receiptSource}
						<button type="button" class="quick-tag" style="margin-top:8px;" onclick={readReceipt} disabled={ocrBusy}>
							<i class="fas fa-magic"></i> {ocrBusy ? `Lettura in corso… ${ocrProgress}%` : 'Leggi lo scontrino e compila'}
						</button>
					{/if}
					{#if ocrMessage}<p class="month-note">{ocrMessage}</p>{/if}
				</div>

                {#if formType === 'expense'}
				<div class="form-group" style="margin-bottom:20px;">
					<label for="payment_method"><i class="fas fa-credit-card"></i> Metodo Pagamento</label>
					<select id="payment_method" name="payment_method" required bind:value={newPaymentMethod}>
						<option value="bancomat">Conto / Bancomat</option>
						<option value="credit_card">Carta di Credito</option>
						<option value="cash">Contanti</option>
					</select>
				</div>
				{#if newPaymentMethod === 'credit_card'}
				<div class="form-group" style="margin-bottom:20px;">
					<label style="display:flex; align-items:center; gap:10px; cursor:pointer; font-size:0.9rem;">
						<input type="checkbox" name="settled" value="1" style="width:18px; height:18px; accent-color:var(--accent-green); cursor:pointer;">
						<span><i class="fas fa-check-circle" style="color:var(--accent-green);"></i> Già saldato (la spesa non risulterà in sospeso)</span>
					</label>
				</div>
				{/if}
                {/if}

				{#if form?.conflict}
					<div class="conflict-box" role="alert">
						<strong><i class="fas fa-exclamation-triangle"></i> Esiste già qualcosa di simile</strong>
						<p class="month-note" style="margin:4px 0 8px;">Potrebbe essere lo stesso pagamento. Scegli cosa fare:</p>
						{#each form.conflict as c (c.id)}
							<div class="conflict-row">
								<div>
									<span>{c.description}</span>
									<small>{formatDate(c.date)} · {formatEuro(c.amount)} · {c.category}{c.tags.length ? ' · ' + c.tags.join(', ') : ''}<br><em>{c.level === 'exact' ? 'identico' : c.level === 'strong' ? 'molto simile' : 'possibile'}: {c.reason}</em></small>
								</div>
								<button type="submit" name="dup" value="replace:{c.id}" class="btn-submit btn-auto btn-secondary" title="Aggiorna quel movimento con i dati che hai inserito"><i class="fas fa-exchange-alt"></i> Sostituisci</button>
							</div>
						{/each}
						<div class="conflict-actions">
							<button type="submit" name="dup" value="keep" class="btn-submit btn-auto btn-primary-action"><i class="fas fa-copy"></i> Tieni entrambi</button>
							<button type="button" class="btn-submit btn-auto btn-secondary" onclick={() => { const f = document.getElementById('description')?.closest('form') as HTMLFormElement | null; f?.reset(); currentTags = []; resetExtras(); form = null; }}><i class="fas fa-times"></i> Non salvare</button>
						</div>
					</div>
				{/if}

				<button type="submit" class="btn-submit {formType === 'income' ? 'income-mode' : ''}">
					<i class="fas fa-save"></i> Aggiungi {formType === 'income' ? 'Entrata' : 'Uscita'}
				</button>
			</form>
			{/if}

		</div>

		<!-- Chart Section -->
		<div class="chart-section">
			<h2><i class="fas fa-chart-pie"></i> Panoramica</h2>
			<div class="chart-container">
				<canvas bind:this={chartCanvas}></canvas>
			</div>
			<div class="chart-toggles">
				<button class="chart-btn {currentChartType === 'doughnut' ? 'active' : ''}" onclick={() => currentChartType = 'doughnut'}>
					<i class="fas fa-chart-pie"></i> Ciambella
				</button>
				<button class="chart-btn {currentChartType === 'bar' ? 'active' : ''}" onclick={() => currentChartType = 'bar'}>
					<i class="fas fa-chart-bar"></i> Mensile
				</button>
				<button class="chart-btn {currentChartType === 'line' ? 'active' : ''}" onclick={() => currentChartType = 'line'}>
					<i class="fas fa-chart-line"></i> Trend
				</button>
			</div>
		</div>
	</div>

	<!-- Recent Transactions -->
	<div class="recent-transactions">
		<h2 style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
			<span><i class="fas fa-list"></i> Storico Transazioni</span>
			<div style="font-size:0.85rem; display:flex; gap:15px; align-items:center; font-weight:normal;">
				<button 
					type="button" 
					onclick={() => showSearch = !showSearch}
					style="background:none; border:none; color: {showSearch ? 'var(--accent-blue)' : 'var(--text-muted)'}; cursor:pointer; font-size:1.1rem; padding:5px; transition:all 0.2s;"
					class="search-toggle-btn"
					title="Cerca transazioni"
				>
					<i class="fas fa-search"></i>
				</button>
				<div style="display:flex; gap:8px; align-items:center;">
					<span>Mostra:</span>
					<select class="input-sm" bind:value={itemsPerPage} style="width:auto;">
						<option value={10}>10</option>
						<option value={15}>15</option>
						<option value={25}>25</option>
						<option value={50}>50</option>
						<option value={100}>100</option>
					</select>
				</div>
			</div>
		</h2>

		{#if searchBatch}
			<div class="batch-chip">
				<i class="fas fa-file-import"></i> Solo i movimenti di un'importazione
				<button type="button" onclick={() => (searchBatch = '')} aria-label="Mostra tutti i movimenti"><i class="fas fa-times"></i></button>
			</div>
		{/if}

		{#if showSearch}
		<div class="search-panel" transition:slide={{ duration: 300 }}>
			<div class="search-grid">
				<div class="search-field">
					<label for="search_term">Descrizione</label>
					<input id="search_term" type="text" bind:value={searchTerm} placeholder="Cerca descrizione...">
				</div>
				<div class="search-field">
					<label for="search_cat">Categoria</label>
					<select id="search_cat" bind:value={searchCategory}>
						<option value="">Tutte le categorie</option>
						{#each data.expenseCategories as cat}
							<option value={cat.name}>{cat.name}</option>
						{/each}
						{#each data.incomeCategories as cat}
							<option value={cat.name}>{cat.name}</option>
						{/each}
					</select>
				</div>
				<div class="search-field">
					<label for="search_type">Tipo</label>
					<select id="search_type" bind:value={searchType}>
						<option value="">Tutti</option>
						<option value="income">Solo Entrate</option>
						<option value="expense">Solo Uscite</option>
						<option value="transfer">Solo Trasferimenti</option>
					</select>
				</div>
				<div class="search-field">
					<label for="search_pay">Metodo di pagamento</label>
					<select id="search_pay" bind:value={searchPayment}>
						<option value="">Tutti</option>
						<option value="bancomat">Conto / Bancomat</option>
						<option value="credit_card">Carta di Credito</option>
						<option value="cash">Contanti</option>
					</select>
				</div>
				<div class="search-field">
					<label for="search_tag">Tag</label>
					<input id="search_tag" type="text" list="tags_list" placeholder="Es. Banca, PayPal…" bind:value={searchTag}>
				</div>
				{#if data.accounts.length > 0}
				<div class="search-field">
					<label for="search_account">Conto</label>
					<select id="search_account" bind:value={searchAccount}>
						<option value="">Tutti</option>
						{#each data.accounts as a}
							<option value={a.tag}>{a.tag}</option>
						{/each}
					</select>
				</div>
				{/if}
				<div class="search-field">
					<label for="search_min">Importo Min</label>
					<input id="search_min" type="number" step="0.01" bind:value={searchMinAmount} placeholder="€">
				</div>
				<div class="search-field">
					<label for="search_max">Importo Max</label>
					<input id="search_max" type="number" step="0.01" bind:value={searchMaxAmount} placeholder="€">
				</div>
				<div class="search-field">
					<label for="search_from">Da data</label>
					<input id="search_from" type="date" bind:value={searchFromDate}>
				</div>
				<div class="search-field">
					<label for="search_to">A data</label>
					<input id="search_to" type="date" bind:value={searchToDate}>
				</div>
				<div class="search-field">
					<label for="search_attachment">Allegato</label>
					<select id="search_attachment" bind:value={searchAttachment}>
						<option value="">Tutti</option>
						<option value="with">Con allegato</option>
						<option value="without">Senza allegato</option>
					</select>
				</div>
				<div class="search-actions">
					<button type="button" class="btn-clear-filters" onclick={() => {
						searchTerm = ''; searchCategory = ''; searchType = ''; searchPayment = ''; searchAccount = ''; searchTag = '';
						searchMinAmount = null; searchMaxAmount = null;
						searchFromDate = ''; searchToDate = ''; searchAttachment = '';
					}}>
						<i class="fas fa-filter-circle-xmark"></i> Pulisci Filtri
					</button>
				</div>
			</div>
		</div>
		{/if}
		{#if bulkMessage}
			<div class="bulk-message"><i class="fas fa-check-circle"></i> {bulkMessage}
				{#if undoBatch}
					<form method="POST" action="?/restoreDeleted" use:enhance={undoEnhance} style="display:inline; margin:0 0 0 8px;">
						<input type="hidden" name="batch" value={undoBatch}>
						<button type="submit" style="text-decoration:underline; font-weight:700;"><i class="fas fa-undo"></i> Annulla</button>
					</form>
				{/if}
				<button type="button" onclick={() => { bulkMessage = ''; undoBatch = ''; }} aria-label="Chiudi"><i class="fas fa-times"></i></button></div>
		{/if}
		{#if selectedIds.length > 0}
			<div class="bulk-bar">
				<strong>{selectedIds.length} selezionati</strong>
				<form method="POST" action="?/bulkEdit" use:enhance={bulkEnhance}>
					<input type="hidden" name="op" value="category">
					<select class="input-sm" name="value" bind:value={bulkCategory} required aria-label="Nuova categoria" style="width:auto;">
						<option value="" disabled>Categoria…</option>
						<optgroup label="Uscite">{#each data.expenseCategories as c}<option value={c.name}>{c.name}</option>{/each}</optgroup>
						<optgroup label="Entrate">{#each data.incomeCategories as c}<option value={c.name}>{c.name}</option>{/each}</optgroup>
					</select>
					<button type="submit" disabled={!bulkCategory}>Assegna</button>
				</form>
				<form method="POST" action="?/bulkEdit" use:enhance={bulkEnhance}>
					<input type="text" class="input-sm" name="value" bind:value={bulkTag} list="tags_list" placeholder="Tag…" aria-label="Tag" style="width:140px;">
					<button type="submit" name="op" value="addTag" disabled={!bulkTag.trim()}><i class="fas fa-plus"></i> Aggiungi</button>
					<button type="submit" name="op" value="removeTag" disabled={!bulkTag.trim()}><i class="fas fa-minus"></i> Rimuovi</button>
				</form>
				<form method="POST" action="?/bulkEdit" use:enhance={bulkEnhance}>
					<input type="hidden" name="op" value="delete">
					<button type="submit" class="danger"><i class="fas fa-trash-alt"></i> Elimina</button>
				</form>
				<button type="button" class="link" onclick={() => (selectedIds = [])}>Annulla selezione</button>
			</div>
		{/if}
		{#if data.transactionCount === 0}
			<p class="no-transactions">Nessuna transazione registrata. Inizia aggiungendo la prima!</p>
		{:else}
			<div class="table-responsive">
				<table>
					<thead>
						<tr>
							<th style="width:30px;"><input type="checkbox" checked={allOnPageSelected} onchange={toggleAllOnPage} aria-label="Seleziona tutti i movimenti della pagina"></th>
							<th>Data</th>
							<th>Descrizione</th>
							<th>Categoria</th>
							<th>Tags</th>
							<th>Tipo</th>
							<th>Importo</th>
							<th>Azioni</th>
						</tr>
					</thead>
					<tbody>
						{#each data.transactions as t}
						{@const transfer = isTransferTags(t.tags)}
						<tr class="transaction-row {t.type}-row">
							<td data-label=""><input type="checkbox" checked={selectedIds.includes(t.id)} onchange={() => toggleSelected(t.id)} aria-label="Seleziona movimento"></td>
							<td data-label="Data">{formatDate(t.date)}</td>
							<td data-label="Descrizione">
                                {t.description}
                                {#if t.paymentMethod === 'credit_card'}
                                    <i class="fas fa-credit-card" style="color:{t.settled ? 'var(--accent-green)' : 'var(--accent-orange, #e67e22)'}; font-size: 0.85rem; margin-left:6px;" title="{t.settled ? 'CC Saldato' : 'CC Non ancora saldato'}"></i>
                                {/if}
                                {#if t.tags && t.tags.includes('Ricorrente')}
                                    <i class="fas fa-sync-alt" style="color:var(--accent-green); font-size: 0.85rem; margin-left:4px;" title="Spesa Autogenerata"></i>
                                {/if}
                                {#if t.receiptPath}
                                    <a href="{base}{t.receiptPath}" target="_blank" rel="external" data-sveltekit-reload title="Vedi Ricevuta/Scontrino" style="margin-left:6px; color:var(--accent-blue); text-decoration:none;">
                                        <i class="fas fa-paperclip"></i>
                                    </a>
                                {/if}
                                {#if t.createdBy}
                                    <div style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">
                                        <i class="fas fa-user" style="font-size:0.65rem;"></i> {data.allUsers.find(u => u.id === t.createdBy)?.displayName || 'Sconosciuto'}
                                    </div>
                                {/if}
                            </td>
							<td data-label="Categoria">
								<span class="category-tag" style="background-color: {allCategoriesMap[t.category]?.color || '#999'}">
									{t.category}
								</span>
							</td>
							<td data-label="Tags">
								{#if t.tags && t.tags !== '[]'}
									{@const tagsArr = JSON.parse(t.tags)}
									<div style="display:flex; flex-wrap:wrap; gap:4px; max-width:180px;">
										{#each tagsArr.slice(0, 2) as tag}
											<span style="font-size:0.65rem; background:var(--bg-input); color:var(--text-primary); padding:3px 8px; border-radius:12px; border:1px solid var(--border-color); font-weight:500;">{tag}</span>
										{/each}
										{#if tagsArr.length > 2}
											<span style="font-size:0.65rem; background:var(--bg-card); color:var(--text-primary); padding:3px 8px; border-radius:12px; border:1px solid var(--border-color); font-weight:500; cursor:help;" title={tagsArr.slice(2).join(', ')}>+{tagsArr.length - 2}</span>
										{/if}
									</div>
								{/if}
							</td>
							<td data-label="Tipo">
								{#if transfer}
									<span class="type-badge type-transfer" title="Spostamento tra conti: non conta come entrata o uscita">
										<i class="fas fa-exchange-alt"></i>
										Trasferimento {t.type === 'income' ? 'in' : 'out'}
									</span>
								{:else}
								<span class="type-badge type-{t.type}">
									<i class="fas fa-arrow-{t.type === 'income' ? 'down' : 'up'}"></i>
									{t.type === 'income' ? 'Entrata' : 'Uscita'}
								</span>
								{/if}
							</td>
							<td data-label="Importo" class="amount {transfer ? 'transfer-amount' : t.type === 'income' ? 'income-amount' : 'expense-amount'}">
								{t.type === 'income' ? '+' : '-'}{formatEuro(t.amount)}
							</td>
							<td data-label="Azioni" style="display:flex; gap:8px; border:none;">
                                <button class="edit-btn" title="Modifica" onclick={() => editTransaction(t)} style="background:var(--bg-secondary); color:var(--text-color); border:1px solid var(--border-color); padding:6px 10px; border-radius:4px; cursor:pointer;">
                                    <i class="fas fa-edit"></i>
                                </button>
								<form method="POST" action="?/deleteTransaction" use:enhance={deleteEnhance} class="inline" style="margin:0;">
									<input type="hidden" name="id" value={t.id}>
									<button class="delete-btn" title="Elimina" style="padding:6px 10px;">
										<i class="fas fa-trash-alt"></i>
									</button>
								</form>
							</td>
						</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<div style="display:flex; justify-content:space-between; align-items:center; margin-top:20px; font-size:0.9rem; color:var(--text-muted);">
				<span>Pagina {data.list.page} di {data.list.totalPages} · {data.list.total} movimenti</span>
				<div style="display:flex; gap:10px;">
					<button disabled={data.list.page === 1} onclick={() => goToPage(data.list.page - 1)} style="padding:6px 12px; background:var(--bg-card); border:1px solid var(--border-color); color:var(--text-primary); border-radius:4px; cursor:pointer; opacity: {data.list.page === 1 ? '0.5' : '1'};">Precedente</button>
					<button disabled={data.list.page >= data.list.totalPages} onclick={() => goToPage(data.list.page + 1)} style="padding:6px 12px; background:var(--bg-card); border:1px solid var(--border-color); color:var(--text-primary); border-radius:4px; cursor:pointer; opacity: {data.list.page >= data.list.totalPages ? '0.5' : '1'};">Successivo</button>
				</div>
			</div>
		{/if}
	</div>
</div>

<!-- Edit Transaction Modal -->
{#if showInsights}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="modal-backdrop" onclick={(e) => { if (e.target === e.currentTarget) showInsights = false; }}>
	<div class="modal-box" role="dialog" aria-modal="true" aria-label="Consigli e anomalie">
		<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
			<h3 style="margin:0;"><i class="fas fa-lightbulb"></i> Consigli e anomalie</h3>
			<button type="button" class="modal-close" onclick={() => (showInsights = false)} aria-label="Chiudi"><i class="fas fa-times"></i></button>
		</div>
		<ul class="insights">
			{#each data.insights.items as i}
				<li class={i.level}><i class="fas {i.level === 'good' ? 'fa-check-circle' : i.level === 'warn' ? 'fa-exclamation-triangle' : 'fa-info-circle'}"></i> <span>{i.text}</span></li>
			{/each}
		</ul>
		<p class="month-note">Calcolati sul mese in corso rispetto ai 3 mesi precedenti e all'ultimo anno.</p>
	</div>
</div>
{/if}

{#if editingTransaction}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="modal-backdrop">
    <div class="modal-box" role="dialog" aria-modal="true">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
            <h2 style="margin:0; font-size:1.3rem;"><i class="fas fa-edit"></i> Modifica Transazione</h2>
            <button onclick={closeEdit} style="background:none; border:none; font-size:1.5rem; color:var(--text-muted); cursor:pointer;"><i class="fas fa-times"></i></button>
        </div>

        {#if form?.error}
            <div class="error-msg" style="background:var(--accent-red-glow); color:var(--accent-red); padding:12px; border-radius:8px; margin-bottom:15px; font-weight:500;">
                <i class="fas fa-exclamation-circle"></i> {form.error}
            </div>
        {/if}

        <form method="POST" action="?/editTransaction" enctype="multipart/form-data" use:enhance={({ formData }) => {
            if (compressedReceiptBlob) {
                formData.set('receipt', compressedReceiptBlob, compressedReceiptBlob.type === 'image/webp' ? 'receipt.webp' : receiptFileName);
            }
            return async ({ update }) => { 
                await update(); 
                closeEdit(); 
                compressedReceiptBlob = null;
                receiptFileName = '';
            }; 
        }}>
            <input type="hidden" name="id" value={editingTransaction.id}>
            <input type="hidden" name="type" value={editingTransaction.type}>
            {#if editingTransaction.transferPair}
                <p class="month-note" style="margin:0 0 12px;"><i class="fas fa-link"></i> Fa parte di un trasferimento tra conti: importo, data e descrizione vengono aggiornati anche sull'altro movimento, ed eliminandolo si elimina anche l'altro.</p>
            {/if}

            <div class="form-group">
                <label>Descrizione</label>
                <input type="text" name="description" required list="desc_list" bind:value={editingTransaction.description}>
            </div>

            <div class="form-group" style="margin-top:15px; margin-bottom:15px;">
                <label>Tags (premi Invio o Virgola)</label>
                <div class="tags-input-container">
                    {#each editTags as t, i}
                        <span class="tag-pill">
                            {t} <button type="button" onclick={() => editTags.splice(i, 1)}><i class="fas fa-times"></i></button>
                        </span>
                    {/each}
                    <input type="text" placeholder="Tag..." list="tags_list" onkeydown={(e) => handleTagInput(e, true)}>
                    <input type="hidden" name="tags" value={JSON.stringify(editTags)}>
                </div>
                <div class="quick-tags">
                    <button type="button" class="quick-tag {editTags.includes(TRANSFER_TAG) ? 'on' : ''}" onclick={() => toggleTag(editTags, TRANSFER_TAG)} title="Spostamento tra conti: non conta come entrata o uscita">
                        <i class="fas fa-exchange-alt"></i> {TRANSFER_TAG}
                    </button>
                    {#each data.accounts as a}
                        <button type="button" class="quick-tag {editTags.includes(a.tag) ? 'on' : ''}" onclick={() => toggleTag(editTags, a.tag)}>{a.tag}</button>
                    {/each}
                </div>
            </div>

            <div class="form-group" style="margin-bottom:15px;">
                <label><i class="fas fa-paperclip"></i> Scontrino (Lascia vuoto per mantenere inalterato)</label>
                <input type="file" id="edit_receipt_file" accept="image/*,application/pdf" onchange={handleFileSelect}>
                {#if compressedReceiptBlob && receiptFileName}
                    <div style="font-size:0.8rem; color:var(--accent-green); margin-top:5px; font-weight:600;"><i class="fas fa-check-circle"></i> Nuovo file pronto: {receiptFileName} ({Math.round(compressedReceiptBlob.size / 1024)} KB)</div>
                {/if}
                {#if editingTransaction.receiptPath && !compressedReceiptBlob}
                    <div style="font-size:0.8rem; color:var(--text-muted); margin-top:8px; display:flex; align-items:center; justify-content:space-between; background:rgba(0,0,0,0.1); padding:8px; border-radius:6px;">
                        <span><i class="fas fa-paperclip"></i> File attuale: <a href="{base}{editingTransaction.receiptPath}" target="_blank" rel="external" data-sveltekit-reload style="color:var(--accent-blue); text-decoration:none;">Vedi allegato</a></span>
                        <label style="display:flex; align-items:center; gap:5px; color:var(--accent-red); cursor:pointer; font-weight:600;">
                            <input type="checkbox" name="delete_receipt" value="true">
                            <i class="fas fa-trash-alt"></i> Rimuovi
                        </label>
                    </div>
                {/if}
            </div>

            <div class="form-row" style="display:flex; gap:15px; margin-bottom:15px;">
                <div class="form-group" style="flex:1;">
                    <label>Importo (€)</label>
                    <input type="number" name="amount" min="0.01" step="0.01" required bind:value={editingTransaction.amount} readonly={!!editingTransaction.origCurrency}>
                    {#if editingTransaction.origCurrency}
                        <input type="hidden" name="orig_currency" value={editingTransaction.origCurrency}>
                        <input type="hidden" name="orig_amount" value={editingTransaction.origAmount}>
                        <input type="hidden" name="fx_rate" value={editingTransaction.fxRate}>
                        <small style="color:var(--text-muted);">Pagato {editingTransaction.origAmount} {editingTransaction.origCurrency} (cambio {editingTransaction.fxRate}). Per cambiarlo elimina e reinserisci.</small>
                    {/if}
                </div>
                <div class="form-group" style="flex:1;">
                    <label>Data</label>
                    <input type="date" name="date" required bind:value={editingTransaction.date}>
                </div>
            </div>

            <div class="form-group" style="margin-bottom:15px;">
                <label>Categoria</label>
                <select name="category" required bind:value={editingTransaction.category}>
                    {#if editingTransaction.type === 'expense'}
                        <optgroup label="— Categorie Uscite —">
                            {#each data.expenseCategories as cat}
                                <option value={cat.name}>{cat.name}</option>
                            {/each}
                        </optgroup>
                    {:else}
                        <optgroup label="— Categorie Entrate —">
                            {#each data.incomeCategories as cat}
                                <option value={cat.name}>{cat.name}</option>
                            {/each}
                        </optgroup>
                    {/if}
                </select>
            </div>

            {#if editingTransaction.type === 'expense'}
            <div class="form-group" style="margin-bottom:20px;">
                <label><i class="fas fa-credit-card"></i> Metodo Pagamento</label>
                <select name="payment_method" required bind:value={editingTransaction.paymentMethod}>
                    <option value="bancomat">Conto / Bancomat</option>
                    <option value="credit_card">Carta di Credito</option>
                    <option value="cash">Contanti</option>
                </select>
            </div>
            {#if editingTransaction.paymentMethod === 'credit_card'}
            <div class="form-group" style="margin-bottom:20px;">
                <label style="display:flex; align-items:center; gap:10px; cursor:pointer; font-size:0.9rem;">
                    <input type="checkbox" name="settled" value="1" checked={editingTransaction.settled === 1} onchange={(e) => editingTransaction.settled = (e.target as HTMLInputElement).checked ? 1 : 0} style="width:18px; height:18px; accent-color:var(--accent-green); cursor:pointer;">
                    <span><i class="fas fa-check-circle" style="color:var(--accent-green);"></i> Saldato (non risulterà più in sospeso)</span>
                </label>
                <input type="hidden" name="settled" value={editingTransaction.settled || 0}>
            </div>
            {/if}
            {/if}

            <button type="submit" class="btn-submit" style="width:100%;">
                <i class="fas fa-save"></i> Salva Modifiche
            </button>
        </form>
    </div>
</div>
{/if}

<datalist id="desc_list">
	{#each data.uniqueDescriptions as desc}
		<option value={desc}></option>
	{/each}
</datalist>

<datalist id="tags_list">
	{#each data.uniqueTags as tag}
		<option value={tag}></option>
	{/each}
</datalist>

<style>
	.upcoming { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; font-size:0.85rem; }
	.upcoming li { display:grid; grid-template-columns:44px 1fr auto; gap:8px; align-items:baseline; }
	.upcoming .when { color:var(--text-muted); font-variant-numeric:tabular-nums; }
	.upcoming .what { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
	.upcoming small { color:var(--text-muted); }
	.cc-list-block { margin-bottom:16px; padding-bottom:16px; border-bottom:1px solid var(--border-color); }
	.cc-list { margin-top:12px; max-height:360px; overflow:auto; }
	.cc-list td, .cc-list th { font-size:0.85rem; }
	.cc-desc { white-space:normal; min-width:160px; max-width:320px; overflow-wrap:anywhere; }
	.cc-list-actions { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-top:10px; font-size:0.85rem; color:var(--text-muted); }
	.bulk-bar { display:flex; flex-wrap:wrap; gap:10px; align-items:center; padding:10px 14px; margin-bottom:12px; border-radius:10px; background:rgba(67, 97, 238, 0.08); border:1px solid var(--accent-blue); position:sticky; top:70px; z-index:5; }
	.bulk-bar form { display:flex; gap:6px; align-items:center; margin:0; }
	.bulk-bar button { padding:6px 10px; border-radius:6px; border:1px solid var(--border-color); background:var(--bg-card); color:var(--text-primary); cursor:pointer; font-size:0.85rem; }
	.bulk-bar button:disabled { opacity:0.5; cursor:default; }
	.bulk-bar button.danger { color:var(--accent-red); border-color:var(--accent-red); }
	.bulk-bar button.link { border:none; background:none; color:var(--text-muted); text-decoration:underline; }
	.bulk-message { display:flex; gap:8px; align-items:center; padding:10px 14px; margin-bottom:12px; border-radius:10px; background:var(--accent-green-glow); color:var(--accent-green); }
	.bulk-message button { margin-left:auto; background:none; border:none; color:inherit; cursor:pointer; }
	.rule-hint { display:block; margin-top:4px; font-size:0.75rem; color:var(--accent-blue); }
	.quick-tags { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
	/* Three types on a phone: the buttons shrink instead of widening the form */
	.type-toggle .type-btn { min-width:0; white-space:nowrap; }
	@media (max-width: 640px) { .type-toggle .type-btn { padding:10px 6px; font-size:0.8rem; gap:4px; } }
	:global(.type-btn.active[data-type="transfer"]) { background:var(--accent-blue); color:#fff; box-shadow:0 4px 15px rgba(52, 152, 219, 0.3); }
	.transfer-accounts { display:grid; grid-template-columns:1fr auto 1fr; gap:10px; align-items:end; }
	.swap-btn { margin-bottom:16px; width:38px; height:38px; border-radius:50%; border:1px solid var(--border-color); background:var(--bg-secondary); color:var(--accent-blue); cursor:pointer; }
	.swap-btn:hover i { transform:rotate(180deg); }
	.swap-btn i { transition:transform 0.2s; }
	.transfer-preview { display:flex; flex-direction:column; gap:6px; padding:12px; margin-bottom:16px; border-radius:8px; background:var(--bg-secondary); border:1px dashed var(--accent-blue); font-size:0.9rem; }
	.transfer-preview small { color:var(--text-muted); font-size:0.78rem; }
	.transfer-ok { background:rgba(46, 204, 113, 0.12); color:var(--accent-green); padding:10px 12px; border-radius:8px; margin-bottom:14px; font-weight:500; }
	.muted-note { color:var(--text-muted); font-weight:normal; }
	:global(.btn-submit.transfer-mode) { background:var(--accent-blue); }
	.quick-tag { font-size:0.75rem; padding:3px 10px; border-radius:14px; border:1px dashed var(--border-color); background:none; color:var(--text-muted); cursor:pointer; }
	.quick-tag.on { border-style:solid; border-color:var(--accent-blue); color:var(--accent-blue); background:rgba(67, 97, 238, 0.1); }
	.finance-row { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap:16px; margin-bottom:16px; align-items:start; }
	.month-panel { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap:16px; margin-bottom:24px; align-items:start; }
	.modal-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.85); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px); display:flex; justify-content:center; align-items:center; z-index:9999; padding:16px; overscroll-behavior:contain; }
	.modal-box { background:var(--bg-color); width:100%; max-width:500px; max-height:calc(100vh - 32px); max-height:calc(100dvh - 32px); overflow-y:auto; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; border-radius:12px; padding:25px; box-shadow:0 10px 30px rgba(0,0,0,0.3); }
	.modal-close { background:none; border:none; color:var(--text-muted); font-size:1.1rem; cursor:pointer; padding:6px; }
	.conflict-box { border:1px solid var(--accent-orange, #e67e22); border-left:4px solid var(--accent-orange, #e67e22); background:rgba(230,126,34,0.08); border-radius:8px; padding:12px; margin-bottom:12px; }
	.conflict-row { display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 0; border-top:1px solid var(--border-color); flex-wrap:wrap; }
	.conflict-row div { display:flex; flex-direction:column; gap:2px; min-width:180px; flex:1; }
	.conflict-row small { color:var(--text-muted); }
	.conflict-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; }
	.batch-chip { display:inline-flex; align-items:center; gap:8px; margin:0 0 12px; padding:5px 12px; border-radius:16px; border:1px solid var(--accent-blue); background:rgba(67, 97, 238, 0.1); color:var(--accent-blue); font-size:0.85rem; }
	.batch-chip button { background:none; border:none; color:inherit; cursor:pointer; padding:0 2px; }
	.insights-bar { display:flex; align-items:center; gap:10px; width:100%; margin:0 0 16px; padding:12px 16px; border-radius:var(--radius-lg, 12px); border:1px solid var(--border-color); background:var(--bg-card); color:var(--text-primary); cursor:pointer; font-size:0.95rem; text-align:left; }
	.insights-bar:hover { border-color:var(--accent-blue); }
	.insights-bar.has-warn i:first-child { color:var(--accent-orange, #e67e22); }
	.insights-badge { font-size:0.75rem; padding:2px 10px; border-radius:12px; background:var(--bg-secondary); color:var(--text-muted); }
	.has-warn .insights-badge { background:rgba(230,126,34,0.15); color:var(--accent-orange, #e67e22); }
	.position-details summary { cursor:pointer; list-style:none; font-size:0.85rem; color:var(--accent-blue); padding:6px 0; user-select:none; }
	.position-details summary::-webkit-details-marker { display:none; }
	.position-details .when-open { display:none; }
	.position-details[open] .when-open { display:inline; }
	.position-details[open] .when-closed { display:none; }
	.position-details summary::after { content:' ▾'; }
	.position-details[open] summary::after { content:' ▴'; }
	.month-card { background:var(--bg-card); border:1px solid var(--border-color); border-radius:var(--radius-lg, 12px); padding:20px; }
	.month-card h3 { margin:0 0 14px; font-size:1rem; display:flex; gap:8px; align-items:center; }
	.month-figures { display:grid; grid-template-columns:repeat(3, 1fr); gap:12px; }
	.month-figures div, .account { display:flex; flex-direction:column; gap:4px; }
	.month-figures strong, .account strong { font-size:1.15rem; }
	.label { font-size:0.75rem; color:var(--text-muted); }
	.month-note { font-size:0.8rem; color:var(--text-muted); margin-top:8px; }
	.forecast-marker { position:absolute; top:-3px; bottom:-3px; width:3px; background:var(--text-primary); border-radius:2px; opacity:0.7; }
	.insights { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; font-size:0.9rem; }
	.insights li { display:flex; gap:10px; align-items:flex-start; line-height:1.4; }
	.insights li.good { color:var(--accent-green); }
	.insights li.warn { color:var(--accent-orange, #e67e22); }
	.insights li.info { color:var(--text-muted); }
	.fx-box { background:var(--bg-secondary); border-radius:8px; padding:10px; margin-bottom:12px; }
	.period-tabs { display:flex; gap:8px; margin-bottom:12px; }
	.period-tab { padding:5px 14px; border-radius:16px; border:1px solid var(--border-color); color:var(--text-muted); text-decoration:none; font-size:0.85rem; }
	.period-tab.on { border-color:var(--accent-blue); color:var(--accent-blue); background:rgba(67, 97, 238, 0.1); }
	.position-main { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px; }
	.position-main div { display:flex; flex-direction:column; gap:4px; }
	.position-total { font-size:clamp(1.25rem, 4vw, 1.6rem); }
	.position-rows { list-style:none; margin:0; padding:0; font-size:0.9rem; }
	.position-rows li { display:flex; justify-content:space-between; gap:12px; padding:5px 0; border-bottom:1px solid var(--border-color); }
	.position-rows li.sum { font-weight:700; }
	.accounts { display:grid; grid-template-columns:repeat(auto-fill, minmax(min(100%, 130px), 1fr)); gap:10px; }
	.account { background:var(--bg-secondary); border:1px solid var(--border-color); border-radius:8px; padding:10px 12px; cursor:pointer; text-align:left; color:var(--text-primary); }
	.account:hover { border-color:var(--accent-blue); }
	@media (max-width: 600px) { .month-figures { grid-template-columns:1fr 1fr; } .month-card { padding:16px; } .modal-box { padding:18px; } .insights-bar { padding:10px 12px; } }

.tags-input-container { display:flex; flex-wrap:wrap; gap:8px; padding:8px; border:1px solid var(--border-color); border-radius:var(--radius-md); background:var(--bg-input); align-items:center; }
.tags-input-container input[type=text] { border:none; background:transparent; outline:none; flex:1; min-width:120px; color:var(--text-primary); padding:0; height:auto; }
.tags-input-container input[type=text]:focus { outline:none; box-shadow:none; }
.tag-pill { display:flex; align-items:center; gap:6px; background:var(--primary-color); color:white; padding:4px 10px; border-radius:20px; font-size:0.8rem; font-weight:600; }
.tag-pill button { background:none; border:none; color:white; opacity:0.7; cursor:pointer; padding:0; display:flex; align-items:center; }
.tag-pill button:hover { opacity:1; }

.search-panel { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 20px; margin: 15px 0 25px; box-shadow: var(--shadow-sm); border-left: 4px solid var(--accent-blue); }
.search-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; align-items: flex-end; }
.search-field { display: flex; flex-direction: column; gap: 6px; }
.search-field label { font-size: 0.75rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px; }
.search-field input, .search-field select { padding: 10px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); background: var(--bg-input); color: var(--text-primary); outline: none; transition: all 0.2s; font-size: 0.9rem; }
.search-field input:focus, .search-field select:focus { border-color: var(--accent-blue); box-shadow: 0 0 0 2px var(--accent-blue-glow); }
.btn-clear-filters { padding: 10px 16px; background: none; border: 1px dashed var(--border-color); border-radius: var(--radius-sm); color: var(--text-muted); cursor: pointer; display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 0.9rem; transition: all 0.2s; margin-top: 5px; width: fit-content; }
.btn-clear-filters:hover { border-color: var(--accent-red); color: var(--accent-red); background: var(--accent-red-glow); }
.search-toggle-btn:hover { color: var(--accent-blue) !important; transform: translateY(-1px); }
</style>
