<script lang="ts">
	import { base } from '$app/paths';
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { applyMapping, guessHeaderRow, guessMapping, parseCsv, type Mapping, type ParsedRow } from '$lib/import';
	import { TRANSFER_TAG } from '$lib/transfers';

	let { data, form } = $props();
	// Import whose "Modifica" panel is open
	let editingBatch = $state('');

	const formatEuro = (n: number) => '€' + n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	const formatDate = (d: string) => d.split('-').reverse().join('/');

	// Step 1: file
	let fileName = $state('');
	let rows: string[][] = $state([]);
	let mapping = $state<Mapping | null>(null);
	let error = $state('');

	// Step 2: options
	let account = $state(data.accounts[0] || '');
	let paymentMethod = $state('bancomat');
	let settled = $state(true);
	let includeIncomes = $state(false);
	let defaultExpense = $state(data.expenseCategories.includes('Altro') ? 'Altro' : data.expenseCategories[0] || 'Altro');
	let defaultIncome = $state(data.incomeCategories.includes('Altro') ? 'Altro' : data.incomeCategories[0] || 'Altro');

	// Step 3: reviewed rows
	type Match = { id: number; date: string; level: 'exact' | 'strong' | 'probable'; reason: string; description: string; amount: number; category: string; paymentMethod: string; tags: string[] };
	// What to do with a row that looks like something already registered
	type Decision = 'skip' | 'keep' | 'replace';
	// Rows read from a bank also carry its id and the other dates of the movement
	type Cand = ParsedRow & { externalId?: string; bookingDate?: string; valueDate?: string; altDates?: string[] };
	type ReviewRow = Cand & {
		include: boolean;
		category: string;
		transfer: boolean;
		duplicate: string | null;
		matches: Match[];
		decision: Decision;
		replaceId: number | null;
		suggested: boolean;
		source: 'rule' | 'history' | null;
		rule: string | null;
		tags: string[];
		// Tags that came from a rule (shown with the magic icon)
		ruleTags: string[];
		account: string;
		paymentMethod: string;
		// For a transfer: the other own account, where the opposite movement is created ('' = none)
		transferTo: string;
		addingTag: boolean;
		editing: boolean;
		showMatches: boolean;
	};
	const paymentLabels: Record<string, string> = { bancomat: 'Conto / Bancomat', credit_card: 'Carta di credito', cash: 'Contanti' };
	const matchTooltip = (m: Match[]) =>
		'Già registrato:\n' + m.map((x) => `• ${x.description} — ${formatEuro(x.amount)} · ${x.category}${x.tags.length ? ' · ' + x.tags.join(', ') : ''}`).join('\n');

	// Focuses the description field as soon as it appears
	function autofocus(node: HTMLInputElement) {
		node.focus();
		node.select();
	}
	let review: ReviewRow[] = $state([]);
	let busy = $state(false);
	let imported = $state<number | null>(null);
	let importNote = $state('');

	// Reading a period straight from a linked bank account (instead of a file)
	const isoDay = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
	let bankId = $state(data.bankPreselect || data.bankAccounts[0]?.id || 0);
	let bankFrom = $state(isoDay(-30));
	let bankTo = $state(isoDay(0));
	let bankMode = $state(false);
	let bankNote = $state('');

	let header = $derived(mapping ? rows[mapping.headerRow] || [] : []);
	let signature = $derived(header.join('|'));
	let result = $derived(mapping ? applyMapping(rows, mapping) : { parsed: [], skipped: [] });
	let candidates = $derived(result.parsed.filter((r) => includeIncomes || r.amount < 0));
	let selected = $derived(review.filter((r) => r.include));
	let selectedExpense = $derived(selected.filter((r) => r.amount < 0).reduce((a, r) => a - r.amount, 0));
	// How the selected rows are spread over the accounts, shown before importing
	let perAccount = $derived(Object.entries(selected.reduce<Record<string, number>>((acc, r) => { const k = r.account || 'Nessun conto'; acc[k] = (acc[k] || 0) + 1; return acc; }, {})));
	let counterpartCount = $derived(selected.filter((r) => r.transfer && r.transferTo).length);
	let anyCard = $derived(selected.some((r) => r.paymentMethod === 'credit_card'));
	// Suggestions for the tag fields: accounts and the transfer tag have their own controls
	let tagSuggestions = $derived(data.knownTags.filter((t) => !data.accounts.includes(t) && t.toLowerCase() !== TRANSFER_TAG.toLowerCase() && t !== 'Importato' && t !== 'Banca'));

	// The other account of a transfer: obvious when there is only one other account
	const otherAccounts = (acc: string) => data.accounts.filter((a) => a !== acc);
	const guessTransferTo = (acc: string) => (otherAccounts(acc).length === 1 ? otherAccounts(acc)[0] : '');
	function setTransfer(r: ReviewRow, on: boolean) {
		r.transfer = on;
		if (on && !r.transferTo) r.transferTo = guessTransferTo(r.account);
		if (!on) r.transferTo = '';
	}
	function setRowAccount(r: ReviewRow, acc: string) {
		r.account = acc;
		if (r.transferTo === acc) r.transferTo = guessTransferTo(acc);
	}
	function addRowTag(r: ReviewRow, raw: string) {
		const tag = raw.trim().slice(0, 50);
		if (!tag) return;
		if (data.accounts.includes(tag)) return setRowAccount(r, tag);
		if (tag.toLowerCase() === TRANSFER_TAG.toLowerCase()) return setTransfer(r, true);
		if (!r.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) r.tags.push(tag);
	}
	function removeRowTag(r: ReviewRow, tag: string) {
		r.tags = r.tags.filter((t) => t !== tag);
	}

	// Changes applied to every selected row at once
	let bulkAccount = $state('');
	let bulkPayment = $state('');
	let bulkTag = $state('');
	function applyBulk(kind: 'account' | 'payment' | 'addTag' | 'removeTag' | 'transfer' | 'noTransfer') {
		for (const r of selected) {
			if (kind === 'account' && bulkAccount) setRowAccount(r, bulkAccount === '-' ? '' : bulkAccount);
			if (kind === 'payment' && bulkPayment) r.paymentMethod = bulkPayment;
			if (kind === 'addTag') addRowTag(r, bulkTag);
			if (kind === 'removeTag') removeRowTag(r, bulkTag.trim());
			if (kind === 'transfer') setTransfer(r, true);
			if (kind === 'noTransfer') setTransfer(r, false);
		}
		if (kind === 'addTag' || kind === 'removeTag') bulkTag = '';
	}

	async function readFile(file: File): Promise<string> {
		const buffer = await file.arrayBuffer();
		try {
			return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
		} catch {
			// Many Italian banks still export in Windows-1252
			return new TextDecoder('windows-1252').decode(buffer);
		}
	}

	/**
	 * Excel/LibreOffice files: first sheet as rows of text. Date cells become dd/mm/yyyy and numbers keep
	 * a "." decimal separator, so the CSV parsing rules apply unchanged. The library is loaded on demand.
	 */
	async function readSpreadsheet(file: File): Promise<string[][]> {
		const XLSX = await import('xlsx');
		// cellNF keeps each cell's number format, needed to recognise date cells (timezone-free serial dates)
		const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellNF: true });
		const sheet = wb.Sheets[wb.SheetNames[0]];
		if (!sheet || !sheet['!ref']) return [];
		const range = XLSX.utils.decode_range(sheet['!ref']);
		const out: string[][] = [];
		for (let r = range.s.r; r <= range.e.r; r++) {
			const row: string[] = [];
			for (let c = range.s.c; c <= range.e.c; c++) {
				const cell = sheet[XLSX.utils.encode_cell({ r, c })];
				if (!cell || cell.v === undefined || cell.v === null) row.push('');
				else if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) {
					const d = XLSX.SSF.parse_date_code(cell.v as number);
					row.push(`${String(d.d).padStart(2, '0')}/${String(d.m).padStart(2, '0')}/${d.y}`);
				} else if (cell.t === 'd' && cell.v instanceof Date) {
					const d = cell.v;
					row.push(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`);
				} else if (cell.t === 'n') row.push(String(cell.v));
				else row.push(String(cell.w ?? cell.v).trim());
			}
			if (row.some((v) => v !== '')) out.push(row);
		}
		return out;
	}

	async function onFile(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		error = '';
		review = [];
		imported = null;
		bankMode = false;
		bankNote = '';
		if (!file) return;
		fileName = file.name;
		try {
			rows = /\.(xlsx?|ods)$/i.test(file.name) ? await readSpreadsheet(file) : parseCsv(await readFile(file));
		} catch (e) {
			error = `Impossibile leggere il file: ${(e as Error).message}`;
			mapping = null;
			return;
		}
		if (rows.length < 2) {
			error = 'Il file non contiene righe leggibili.';
			mapping = null;
			return;
		}
		const remembered = data.profiles[rows[guessHeaderRow(rows)]?.join('|')];
		mapping = remembered ? { ...remembered } : guessMapping(rows);
	}

	function toggleDescription(col: number) {
		if (!mapping) return;
		const i = mapping.description.indexOf(col);
		if (i >= 0) mapping.description.splice(i, 1);
		else mapping.description.push(col);
	}

	async function post(action: string, form: FormData) {
		const res = await fetch(`?/${action}`, { method: 'POST', body: form, headers: { 'x-sveltekit-action': 'true' } });
		return deserialize(await res.text());
	}

	async function readBank() {
		busy = true;
		error = '';
		review = [];
		imported = null;
		bankMode = false;
		bankNote = '';
		const fd = new FormData();
		fd.set('id', String(bankId));
		fd.set('from', bankFrom);
		fd.set('to', bankTo);
		const res = await post('bankFetch', fd);
		if (res.type !== 'success') {
			busy = false;
			error = res.type === 'failure' ? String(res.data?.error) : 'Lettura dalla banca non riuscita.';
			return;
		}
		const b = res.data?.bank as { rows: Cand[]; institution: string; account: string; from: string; requestedFrom: string };
		if (b.rows.length === 0) {
			busy = false;
			error = 'La banca non ha restituito movimenti per questo periodo.';
			return;
		}
		mapping = null;
		rows = [];
		fileName = `Banca: ${b.institution}`;
		if (b.account) account = b.account;
		paymentMethod = 'bancomat';
		settled = true;
		bankMode = true;
		bankNote = b.from !== b.requestedFrom ? `La banca consente di leggere solo dal ${formatDate(b.from)}: i giorni precedenti non sono inclusi.` : '';
		await analyze(b.rows);
	}

	async function analyze(list: Cand[] = candidates) {
		busy = true;
		error = '';
		const form = new FormData();
		form.set('rows', JSON.stringify(list.map(({ date, description, amount, externalId, altDates }) => ({ date, description, amount, externalId, altDates }))));
		// The account and payment method tell the check whether a near-date match comes from another source
		form.set('account', account);
		form.set('payment_method', paymentMethod);
		const res = await post('preview', form);
		busy = false;
		if (res.type !== 'success') {
			error = res.type === 'failure' ? String(res.data?.error) : 'Analisi non riuscita.';
			return;
		}
		const suggestions = res.data?.suggestions as {
			category: string | null;
			source: 'rule' | 'history' | null;
			rule: string | null;
			tags: string[];
			transfer: boolean;
			duplicate: string | null;
			matches: Match[];
		}[];
		review = list.map((r, i) => {
			const fromRule = suggestions[i].tags || [];
			const ruleAccount = fromRule.find((t) => data.accounts.includes(t));
			const rowAccount = ruleAccount || account;
			const transfer = suggestions[i].transfer;
			return {
			...r,
			account: rowAccount,
			paymentMethod,
			transferTo: transfer ? guessTransferTo(rowAccount) : '',
			ruleTags: fromRule,
			addingTag: false,
			duplicate: suggestions[i].duplicate,
			matches: suggestions[i].matches || [],
			editing: false,
			showMatches: false,
			// Identical or sharing a reference: skipped unless the user says otherwise. Only "possible": kept.
			include: suggestions[i].duplicate !== 'exact' && suggestions[i].duplicate !== 'strong',
			decision: (suggestions[i].duplicate === 'exact' || suggestions[i].duplicate === 'strong' ? 'skip' : 'keep') as Decision,
			replaceId: suggestions[i].matches?.[0]?.id ?? null,
			category: suggestions[i].category || (r.amount < 0 ? defaultExpense : defaultIncome),
			suggested: !!suggestions[i].category,
			source: suggestions[i].source,
			rule: suggestions[i].rule,
			tags: fromRule.filter((t) => !data.accounts.includes(t) && t.toLowerCase() !== TRANSFER_TAG.toLowerCase()),
			transfer
		};
		});
	}

	async function doImport() {
		if ((!mapping && !bankMode) || selected.length === 0) return;
		busy = true;
		error = '';
		const form = new FormData();
		form.set('rows', JSON.stringify(selected.map(({ date, description, amount, category, transfer, tags, decision, replaceId, externalId, bookingDate, valueDate, account: acc, paymentMethod: pay, transferTo }) => ({
			date, description, amount, category, transfer, tags, account: acc, paymentMethod: pay,
			...(transfer && transferTo ? { transferTo } : {}),
			...(decision === 'replace' && replaceId ? { replaceId } : {}),
			...(bankMode ? { externalId, bookingDate, valueDate } : {})
		}))));
		if (bankMode) form.set('source', 'bank');
		form.set('account', account);
		form.set('payment_method', paymentMethod);
		if (settled) form.set('settled', 'on');
		if (mapping) {
			form.set('signature', signature);
			form.set('mapping', JSON.stringify(mapping));
		}
		form.set('file', fileName);
		const res = await post('import', form);
		busy = false;
		if (res.type === 'success') {
			imported = res.data?.imported as number;
			importNote = [
				res.data?.counterparts ? `Creati anche ${res.data.counterparts} movimenti di contropartita sugli altri conti per i trasferimenti.` : '',
				res.data?.counterpartsSkipped ? `${res.data.counterpartsSkipped} contropartite erano già presenti e non sono state duplicate.` : ''
			].filter(Boolean).join(' ');
			review = [];
			await invalidateAll();
		} else {
			error = res.type === 'failure' ? String(res.data?.error) : 'Importazione non riuscita.';
		}
	}

	const setAll = (include: boolean) => review.forEach((r) => { r.include = include; if (r.duplicate) r.decision = include ? 'keep' : 'skip'; });
	function decide(r: ReviewRow, d: Decision) {
		r.decision = d;
		r.include = d !== 'skip';
	}
	// Ticking or unticking the box by hand is a decision too
	function onTick(r: ReviewRow) {
		if (!r.duplicate) return;
		r.decision = r.include ? (r.decision === 'skip' ? 'keep' : r.decision) : 'skip';
	}
	const levelLabel = { exact: 'già presente', strong: 'molto simile', probable: 'possibile doppione' } as const;
</script>

<svelte:head>
	<title>Importa movimenti - CasaDash</title>
</svelte:head>

<div class="container">
	<div class="page-header">
		<h1><i class="fas fa-file-import"></i> Importa dal conto corrente</h1>
		<p class="page-subtitle">Carica l'export CSV dei movimenti della banca, controlla l'anteprima e importa le uscite</p>
	</div>

	{#if error}
		<div class="error-msg" style="background:var(--accent-red-glow); color:var(--accent-red); padding:12px; border-radius:8px; margin-bottom:20px;">
			<i class="fas fa-exclamation-circle"></i> {error}
		</div>
	{/if}

	{#if imported !== null}
		<div class="panel" style="border-left:4px solid var(--accent-green);">
			<p style="margin:0;"><i class="fas fa-check-circle" style="color:var(--accent-green);"></i> Importati <strong>{imported}</strong> movimenti con il tag <code>Importato</code>.</p>
			{#if importNote}<p style="margin:6px 0 0;"><i class="fas fa-exchange-alt" style="color:var(--accent-blue);"></i> {importNote}</p>{/if}
			<p class="muted" style="margin-top:6px;">Per rivederli usa la ricerca in <a href="{base}/">Dashboard</a> o filtra il tag <code>Importato</code> nei <a href="{base}/reports">Report</a>.</p>
		</div>
	{/if}

	<!-- Step 1 -->
	<div class="panel">
		<h2><span class="step">1</span> File della banca</h2>
		<input type="file" accept=".csv,.txt,.xls,.xlsx,.ods,text/csv" onchange={onFile}>
		<p class="muted">CSV (separatore <code>;</code>, <code>,</code> o tabulazione) oppure Excel (<code>.xls</code>, <code>.xlsx</code>) e LibreOffice (<code>.ods</code>): viene letto il primo foglio.</p>
	</div>

	{#if data.bankAccounts.length}
	<div class="panel">
		<h2><span class="step"><i class="fas fa-university"></i></span> Oppure leggi direttamente dalla banca</h2>
		<div class="grid">
			<label>Conto collegato
				<select bind:value={bankId}>{#each data.bankAccounts as b}<option value={b.id}>{b.name}{b.tag ? ` → ${b.tag}` : ''}</option>{/each}</select>
			</label>
			<label>Dal <input type="date" bind:value={bankFrom} max={bankTo}></label>
			<label>Al <input type="date" bind:value={bankTo} min={bankFrom} max={isoDay(0)}></label>
		</div>
		<button type="button" class="btn-submit btn-auto btn-primary-action" style="margin-top:10px;" disabled={busy || !bankId} onclick={readBank}>
			<i class="fas {busy ? 'fa-spinner fa-spin' : 'fa-cloud-download-alt'}"></i> Leggi i movimenti
		</button>
		<p class="muted">Nessun movimento viene salvato adesso: si apre l'anteprima con i possibili doppioni, come per un file, e importi solo ciò che scegli. Le banche limitano a circa 90 giorni le letture senza nuovo consenso.</p>
	</div>
	{/if}

	{#if bankNote}<p class="muted" style="margin:0 0 12px;"><i class="fas fa-info-circle"></i> {bankNote}</p>{/if}

	{#if data.history.length}
	<details class="panel" open={!mapping}>
		<summary><strong><i class="fas fa-history"></i> Importazioni recenti</strong></summary>
		<div class="table-responsive" style="margin-top:10px;">
			<table class="mini">
				<thead><tr><th>Data</th><th>File</th><th>Conto</th><th>Utente</th><th>Movimenti</th><th></th></tr></thead>
				<tbody>
					{#each data.history as h (h.batch)}
						<tr class:dim={h.undone || h.remaining === 0}>
							<td>{new Date(h.at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</td>
							<td class="desc-cell">{h.file || '—'}</td>
							<td>{h.account || '—'}</td>
							<td>{h.user}</td>
							<td>{h.remaining} / {h.count}</td>
							<td style="white-space:nowrap;">
								{#if h.undone || h.remaining === 0}
									<span class="muted">{h.undone ? 'annullata' : 'eliminati'}</span>
								{:else}
									<a class="chip" href="{base}/?batch={h.batch}" title="Apri la lista con i soli movimenti di questa importazione"><i class="fas fa-list"></i> Vedi</a>
									<button type="button" class="chip" onclick={() => (editingBatch = editingBatch === h.batch ? '' : h.batch)}><i class="fas fa-pen"></i> Modifica</button>
									<form method="POST" action="?/undo" use:enhance={({ cancel }) => { if (!confirm(`Eliminare i ${h.remaining} movimenti di questa importazione?`)) cancel(); }} style="margin:0;">
										<input type="hidden" name="batch" value={h.batch}>
										<button class="chip" style="color:var(--accent-red); border-color:var(--accent-red);"><i class="fas fa-undo"></i> Annulla</button>
									</form>
								{/if}
							</td>
						</tr>
						{#if editingBatch === h.batch}
						<tr>
							<td colspan="6">
								<div class="batch-edit">
									<p class="muted" style="margin:0 0 8px;">Cambia tutti i {h.remaining} movimenti rimasti di questa importazione.</p>
									{#if form?.edited && form.batch === h.batch}<p style="color:var(--accent-green); margin:0 0 8px;"><i class="fas fa-check-circle"></i> {form.edited}</p>{/if}
									{#if form?.error}<p style="color:var(--accent-red); margin:0 0 8px;"><i class="fas fa-exclamation-circle"></i> {form.error}</p>{/if}
									<div class="batch-forms">
										<form method="POST" action="?/editBatch" use:enhance>
											<input type="hidden" name="batch" value={h.batch}><input type="hidden" name="op" value="addTag">
											<input name="value" list="known-tags" placeholder="Tag da aggiungere" required>
											<button class="chip"><i class="fas fa-plus"></i> Aggiungi tag</button>
										</form>
										<form method="POST" action="?/editBatch" use:enhance>
											<input type="hidden" name="batch" value={h.batch}><input type="hidden" name="op" value="removeTag">
											<input name="value" list="known-tags" placeholder="Tag da togliere" required>
											<button class="chip"><i class="fas fa-minus"></i> Togli tag</button>
										</form>
										{#if data.accounts.length}
										<form method="POST" action="?/editBatch" use:enhance>
											<input type="hidden" name="batch" value={h.batch}><input type="hidden" name="op" value="account">
											<select name="value" required><option value="" disabled selected>Conto…</option>{#each data.accounts as a}<option>{a}</option>{/each}</select>
											<button class="chip"><i class="fas fa-university"></i> Assegna conto</button>
										</form>
										{/if}
										<form method="POST" action="?/editBatch" use:enhance>
											<input type="hidden" name="batch" value={h.batch}><input type="hidden" name="op" value="category">
											<select name="value" required>
												<option value="" disabled selected>Categoria…</option>
												<optgroup label="Uscite">{#each data.expenseCategories as c}<option>{c}</option>{/each}</optgroup>
												<optgroup label="Entrate">{#each data.incomeCategories as c}<option>{c}</option>{/each}</optgroup>
											</select>
											<button class="chip"><i class="fas fa-tag"></i> Cambia categoria</button>
										</form>
										<form method="POST" action="?/editBatch" use:enhance>
											<input type="hidden" name="batch" value={h.batch}><input type="hidden" name="op" value="payment">
											<select name="value" required>
												<option value="" disabled selected>Pagamento…</option>
												<option value="bancomat">Conto / Bancomat</option><option value="credit_card">Carta di credito</option><option value="cash">Contanti</option>
											</select>
											<button class="chip"><i class="fas fa-credit-card"></i> Cambia pagamento</button>
										</form>
									</div>
									<datalist id="known-tags">{#each data.knownTags as t}<option value={t}></option>{/each}</datalist>
								</div>
							</td>
						</tr>
						{/if}
					{/each}
				</tbody>
			</table>
		</div>
	</details>
	{/if}

	{#if mapping}
	<!-- Step 2 -->
	<div class="panel">
		<h2><span class="step">2</span> Colonne di <em>{fileName}</em></h2>
		<div class="grid">
			<label>Riga di intestazione
				<input type="number" min="1" max={rows.length} value={mapping.headerRow + 1} onchange={(e) => mapping && (mapping.headerRow = Math.max(0, Math.min(rows.length - 1, +e.currentTarget.value - 1)))}>
			</label>
			<label>Data
				<select bind:value={mapping.date}>{#each header as h, i}<option value={i}>{h || `Colonna ${i + 1}`}</option>{/each}</select>
			</label>
			<label>Importo
				<select bind:value={mapping.amountMode}>
					<option value="single">Una colonna con segno (− = uscita)</option>
					<option value="split">Due colonne: addebiti e accrediti</option>
				</select>
			</label>
			{#if mapping.amountMode === 'single'}
				<label>Colonna importo
					<select bind:value={mapping.amount}>{#each header as h, i}<option value={i}>{h || `Colonna ${i + 1}`}</option>{/each}</select>
				</label>
				<label class="check"><input type="checkbox" bind:checked={mapping.invert}> Le uscite sono numeri positivi</label>
			{:else}
				<label>Addebiti (uscite)
					<select bind:value={mapping.debit}>{#each header as h, i}<option value={i}>{h || `Colonna ${i + 1}`}</option>{/each}</select>
				</label>
				<label>Accrediti (entrate)
					<select bind:value={mapping.credit}>{#each header as h, i}<option value={i}>{h || `Colonna ${i + 1}`}</option>{/each}</select>
				</label>
			{/if}
		</div>
		<p class="label-title">Descrizione (una o più colonne)</p>
		<div class="chips">
			{#each header as h, i}
				<button type="button" class="chip {mapping.description.includes(i) ? 'on' : ''}" onclick={() => toggleDescription(i)}>{h || `Colonna ${i + 1}`}</button>
			{/each}
		</div>

		<p class="muted" style="margin-top:12px;">
			Righe lette: <strong>{result.parsed.length}</strong>
			({result.parsed.filter((r) => r.amount < 0).length} uscite, {result.parsed.filter((r) => r.amount > 0).length} entrate)
			{#if result.skipped.length} · {result.skipped.length} ignorate (righe di saldo, intestazioni o senza importo){/if}
		</p>
		{#if result.parsed.length}
			<div class="table-responsive">
				<table class="mini">
					<thead><tr><th>Data</th><th>Descrizione</th><th>Importo</th></tr></thead>
					<tbody>
						{#each result.parsed.slice(0, 5) as r}
							<tr><td>{formatDate(r.date)}</td><td class="desc-cell">{r.description}</td><td class={r.amount < 0 ? 'expense-amount' : 'income-amount'}>{formatEuro(r.amount)}</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
		{#if result.skipped.length}
			<details><summary class="muted">Righe ignorate</summary>
				<ul class="muted">{#each result.skipped.slice(0, 20) as s}<li>Riga {s.line}: {s.reason} — <code>{s.raw}</code></li>{/each}</ul>
			</details>
		{/if}
	</div>

	<!-- Step 3 -->
	<div class="panel">
		<h2><span class="step">3</span> Opzioni</h2>
		<div class="grid">
			<label>Conto (predefinito)
				<select bind:value={account}>
					<option value="">Nessuno</option>
					{#each data.accounts as a}<option value={a}>{a}</option>{/each}
				</select>
			</label>
			<label>Metodo di pagamento (predefinito)
				<select bind:value={paymentMethod}>
					<option value="bancomat">Conto / Bancomat</option>
					<option value="credit_card">Carta di credito</option>
					<option value="cash">Contanti</option>
				</select>
			</label>
			{#if paymentMethod === 'credit_card'}
				<label class="check"><input type="checkbox" bind:checked={settled}> Già saldate</label>
			{/if}
			<label>Categoria predefinita uscite
				<select bind:value={defaultExpense}>{#each data.expenseCategories as c}<option value={c}>{c}</option>{/each}</select>
			</label>
			<label class="check"><input type="checkbox" bind:checked={includeIncomes}> Importa anche le entrate</label>
			{#if includeIncomes}
				<label>Categoria predefinita entrate
					<select bind:value={defaultIncome}>{#each data.incomeCategories as c}<option value={c}>{c}</option>{/each}</select>
				</label>
			{/if}
		</div>
		<p class="muted">Conto e metodo valgono per tutte le righe; nell'anteprima puoi cambiarli riga per riga o per le righe selezionate.</p>
		{#if data.accounts.length === 0}
			<p class="muted">Suggerimento: elenca i tuoi conti in <a href="{base}/settings/categories">Categorie → Conti</a> per assegnare i movimenti importati al conto giusto.</p>
		{/if}
		<button type="button" class="btn-submit btn-auto btn-primary-action" style="margin-top:10px;" disabled={busy || candidates.length === 0} onclick={() => analyze()}>
			<i class="fas {busy ? 'fa-spinner fa-spin' : 'fa-search'}"></i> Analizza {candidates.length} movimenti
		</button>
	</div>
	{/if}

	{#if review.length}
	<!-- Step 4 -->
	<div class="panel">
		<h2><span class="step">4</span> Controlla e importa</h2>
		<p class="muted">
			La categoria viene da una <a href="{base}/settings/rules">regola</a> (<i class="fas fa-magic"></i>) o dai movimenti già registrati con la stessa descrizione (<i class="fas fa-history"></i>).
			I possibili doppioni sono segnalati; quelli identici sono già esclusi.
			Spunta <i class="fas fa-exchange-alt"></i> per i giroconti verso altri tuoi conti: non conteranno come uscite e, scelto l'altro conto, viene creato anche il movimento opposto.
		</p>
		<div class="legend">
			<span class="pill account"><i class="fas fa-university"></i> conto</span>
			<span class="pill card"><i class="fas fa-credit-card"></i> carta di credito</span>
			<span class="pill cash"><i class="fas fa-coins"></i> contanti</span>
			<span class="pill transfer"><i class="fas fa-exchange-alt"></i> {TRANSFER_TAG}</span>
			<span class="pill rule"><i class="fas fa-magic"></i> da regola</span>
			<span class="pill">tag</span>
			<span class="muted">Ogni movimento riceve anche <code>Importato</code>{bankMode ? ' e Banca' : ''}.</span>
		</div>
		<div class="bulk-bar">
			<button type="button" class="chip" onclick={() => setAll(true)}>Seleziona tutti</button>
			<button type="button" class="chip" onclick={() => setAll(false)}>Deseleziona tutti</button>
			<span class="muted bulk-title">Ai {selected.length} selezionati:</span>
			{#if data.accounts.length}
				<span class="bulk-item">
					<select bind:value={bulkAccount} aria-label="Conto per i selezionati">
						<option value="">Conto…</option>
						{#each data.accounts as a}<option value={a}>{a}</option>{/each}
						<option value="-">Nessun conto</option>
					</select>
					<button type="button" class="chip" disabled={!bulkAccount || !selected.length} onclick={() => applyBulk('account')}><i class="fas fa-university"></i> Assegna</button>
				</span>
			{/if}
			<span class="bulk-item">
				<select bind:value={bulkPayment} aria-label="Pagamento per i selezionati">
					<option value="">Pagamento…</option>
					{#each Object.entries(paymentLabels) as [k, l]}<option value={k}>{l}</option>{/each}
				</select>
				<button type="button" class="chip" disabled={!bulkPayment || !selected.length} onclick={() => applyBulk('payment')}><i class="fas fa-credit-card"></i> Assegna</button>
			</span>
			<span class="bulk-item">
				<input bind:value={bulkTag} list="import-tags" placeholder="Tag" aria-label="Tag per i selezionati" onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyBulk('addTag'); } }}>
				<button type="button" class="chip" disabled={!bulkTag.trim() || !selected.length} onclick={() => applyBulk('addTag')}><i class="fas fa-plus"></i></button>
				<button type="button" class="chip" disabled={!bulkTag.trim() || !selected.length} onclick={() => applyBulk('removeTag')} title="Togli questo tag"><i class="fas fa-minus"></i></button>
			</span>
			<button type="button" class="chip" disabled={!selected.length} onclick={() => applyBulk('transfer')}><i class="fas fa-exchange-alt"></i> Trasferimento</button>
			<button type="button" class="chip" disabled={!selected.length} onclick={() => applyBulk('noTransfer')}>Non trasferimento</button>
		</div>
		<datalist id="import-tags">{#each tagSuggestions as t}<option value={t}></option>{/each}</datalist>
		<div class="table-responsive">
			<table>
				<thead><tr><th></th><th>Data</th><th>Descrizione</th><th>Importo</th><th>Categoria</th><th>Conto, pagamento e tag</th><th title="Trasferimento tra conti"><i class="fas fa-exchange-alt"></i></th></tr></thead>
				<tbody>
					{#each review as r}
						<tr class:dim={!r.include}>
							<td><input type="checkbox" bind:checked={r.include} onchange={() => onTick(r)} aria-label="Importa riga {r.line}"></td>
							<td style="white-space:nowrap;">{formatDate(r.date)}{#if r.bookingDate && r.bookingDate !== r.date}<br><small class="muted" title="Data in cui la banca ha registrato il movimento">reg. {formatDate(r.bookingDate)}</small>{/if}</td>
							<td class="desc-cell">
								{#if r.editing}
									<input
										type="text"
										class="desc-input"
										bind:value={r.description}
										use:autofocus
										aria-label="Descrizione"
										onblur={() => { r.description = r.description.trim() || '(senza descrizione)'; r.editing = false; }}
										onkeydown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }}
									>
								{:else}
									<button type="button" class="desc" title="Clicca per modificare la descrizione" onclick={() => (r.editing = true)}>
										{r.description} <i class="fas fa-pen"></i>
									</button>
								{/if}
								{#if r.duplicate}
									<button
										type="button"
										class="flag {r.duplicate === 'exact' ? 'red' : 'orange'}"
										title={matchTooltip(r.matches)}
										onclick={() => (r.showMatches = !r.showMatches)}
									>
										{levelLabel[r.duplicate as 'exact' | 'strong' | 'probable']} <i class="fas fa-chevron-{r.showMatches ? 'up' : 'down'}"></i>
									</button>
									<select class="decision" aria-label="Cosa fare" value={r.decision} onchange={(e) => decide(r, e.currentTarget.value as Decision)}>
										<option value="skip">Salta</option>
										<option value="keep">Tieni entrambi</option>
										<option value="replace">Sostituisci l'esistente</option>
									</select>
								{/if}
								{#if r.showMatches && r.matches.length}
									<div class="matches">
										<strong>Simili già registrati:</strong>
										{#each r.matches as m}
											<label class="match">
												{#if r.decision === 'replace' && r.matches.length > 1}<input type="radio" name="rep-{r.line}" checked={r.replaceId === m.id} onchange={() => (r.replaceId = m.id)}>{/if}
												<span>{m.description}</span>
												<span class="muted">{formatDate(m.date)}</span>
												<span class="expense-amount">{formatEuro(m.amount)}</span>
												<span class="muted">{m.category} · {paymentLabels[m.paymentMethod] || m.paymentMethod}{m.tags.length ? ' · ' + m.tags.join(', ') : ''}</span>
												<em class="muted">{m.reason}</em>
											</label>
										{/each}
									</div>
								{/if}
							</td>
							<td class={r.amount < 0 ? 'expense-amount' : 'income-amount'} style="white-space:nowrap;">{formatEuro(r.amount)}</td>
							<td>
								<select bind:value={r.category} aria-label="Categoria">
									{#each r.amount < 0 ? data.expenseCategories : data.incomeCategories as c}<option value={c}>{c}</option>{/each}
								</select>
								{#if r.source === 'rule'}
									<i class="fas fa-magic" style="color:var(--accent-blue);" title="Regola: descrizione contiene «{r.rule}»"></i>
								{:else if r.source === 'history'}
									<i class="fas fa-history muted" title="Categoria suggerita dai movimenti con la stessa descrizione"></i>
								{/if}
							</td>
							<td class="tags-cell">
								<div class="row-controls">
									{#if data.accounts.length}
										<label class="pill account select-pill" title="Conto su cui conta il movimento">
											<i class="fas fa-university"></i>
											<select value={r.account} onchange={(e) => setRowAccount(r, e.currentTarget.value)} aria-label="Conto">
												<option value="">nessun conto</option>
												{#each data.accounts as a}<option value={a}>{a}</option>{/each}
											</select>
										</label>
									{/if}
									<label class="pill select-pill {r.paymentMethod === 'credit_card' ? 'card' : r.paymentMethod === 'cash' ? 'cash' : 'method'}" title="Metodo di pagamento">
										<i class="fas {r.paymentMethod === 'credit_card' ? 'fa-credit-card' : r.paymentMethod === 'cash' ? 'fa-coins' : 'fa-money-check'}"></i>
										<select bind:value={r.paymentMethod} aria-label="Metodo di pagamento">
											{#each Object.entries(paymentLabels) as [k, l]}<option value={k}>{l}</option>{/each}
										</select>
									</label>
								</div>
								<div class="pills">
									{#if r.transfer}<span class="pill transfer"><i class="fas fa-exchange-alt"></i> {TRANSFER_TAG}</span>{/if}
									{#each r.tags as t (t)}
										<span class="pill {r.ruleTags.includes(t) ? 'rule' : ''}" title={r.ruleTags.includes(t) ? `Da regola «${r.rule}»` : ''}>
											{#if r.ruleTags.includes(t)}<i class="fas fa-magic"></i>{/if}{t}
											<button type="button" class="pill-x" onclick={() => removeRowTag(r, t)} aria-label="Togli il tag {t}"><i class="fas fa-times"></i></button>
										</span>
									{/each}
									{#if r.addingTag}
										<input
											class="tag-input"
											list="import-tags"
											placeholder="tag + Invio"
											use:autofocus
											aria-label="Nuovo tag"
											onkeydown={(e) => {
												if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addRowTag(r, e.currentTarget.value); e.currentTarget.value = ''; }
												if (e.key === 'Escape') r.addingTag = false;
											}}
											onblur={(e) => { addRowTag(r, e.currentTarget.value); r.addingTag = false; }}
										>
									{:else}
										<button type="button" class="pill add" onclick={() => (r.addingTag = true)}><i class="fas fa-plus"></i> tag</button>
									{/if}
								</div>
							</td>
							<td class="transfer-cell">
								<input type="checkbox" checked={r.transfer} onchange={(e) => setTransfer(r, e.currentTarget.checked)} aria-label="Trasferimento">
								{#if r.transfer && data.accounts.length}
									<label class="counter {r.transferTo ? '' : 'missing'}" title={r.amount < 0 ? 'Conto su cui arrivano i soldi: lì viene creata l\'entrata' : 'Conto da cui arrivano i soldi: lì viene creata l\'uscita'}>
										<span>{r.amount < 0 ? 'verso' : 'da'}</span>
										<select bind:value={r.transferTo} aria-label="Altro conto del trasferimento">
											<option value="">solo questo movimento</option>
											{#each otherAccounts(r.account) as a}<option value={a}>{a}</option>{/each}
										</select>
									</label>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div style="display:flex; justify-content:space-between; align-items:center; margin-top:15px; flex-wrap:wrap; gap:10px;">
			<span class="muted">
				Selezionati {selected.length} su {review.length} · uscite {formatEuro(selectedExpense)}
				{#if perAccount.length}<br>{#each perAccount as [a, n], i}{i ? ' · ' : ''}<strong>{a}</strong> {n}{/each}{/if}
				{#if counterpartCount}<br><i class="fas fa-exchange-alt"></i> {counterpartCount} trasferimenti creeranno anche il movimento sull'altro conto{/if}
			</span>
			{#if anyCard}
				<label class="check-inline"><input type="checkbox" bind:checked={settled}> Spese con carta già addebitate in banca</label>
			{/if}
			<button type="button" class="btn-submit btn-auto btn-primary-action" disabled={busy || selected.length === 0} onclick={doImport}>
				<i class="fas {busy ? 'fa-spinner fa-spin' : 'fa-file-import'}"></i> Importa {selected.length} movimenti
			</button>
		</div>
	</div>
	{/if}
</div>

<style>
	.panel { background:var(--bg-card); border:1px solid var(--border-color); border-radius:12px; padding:20px; margin-bottom:20px; }
	.panel h2 { font-size:1.05rem; margin:0 0 14px; display:flex; gap:10px; align-items:center; }
	.step { display:inline-flex; width:26px; height:26px; border-radius:50%; background:var(--accent-blue); color:#fff; align-items:center; justify-content:center; font-size:0.85rem; }
	.grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:14px; }
	.grid > label:not(.check) { display:flex; flex-direction:column; gap:6px; margin:0; }
	.grid > label.check { align-self:end; padding-bottom:12px; }
	.muted { color:var(--text-muted); font-size:0.85rem; }
	.label-title { font-size:0.85rem; color:var(--text-muted); margin:14px 0 6px; }
	.chips { display:flex; flex-wrap:wrap; gap:6px; }
	.chip { font-size:0.8rem; padding:4px 10px; border-radius:14px; border:1px solid var(--border-color); background:none; color:var(--text-primary); cursor:pointer; }
	a.chip { text-decoration:none; display:inline-block; }
	.batch-edit { background:var(--bg-secondary); border-radius:8px; padding:12px; }
	.batch-forms { display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px; }
	.batch-forms form { display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin:0; }
	.batch-forms input, .batch-forms select { flex:1; min-width:120px; }
	.chip.on { border-color:var(--accent-blue); background:rgba(67, 97, 238, 0.12); color:var(--accent-blue); }
	table.mini td, table.mini th { font-size:0.8rem; padding:6px 8px; }
	tr.dim { opacity:0.45; }
	.flag { font-size:0.7rem; padding:2px 8px; border-radius:10px; margin-left:6px; white-space:nowrap; }
	.flag.red { background:var(--accent-red-glow); color:var(--accent-red); }
	.flag.orange { background:rgba(230, 126, 34, 0.15); color:#e67e22; }
	.desc { background:none; border:none; padding:2px 4px; margin:-2px -4px; color:var(--text-primary); cursor:text; text-align:left; font:inherit; border-radius:4px; }
	.desc:hover { background:var(--bg-secondary); }
	.desc i { font-size:0.7rem; color:var(--text-muted); opacity:0; }
	.desc:hover i, .desc:focus i { opacity:1; }
	.desc-input { min-width:160px; }
	/* Long bank descriptions wrap in a narrow column so category and checkboxes stay visible
	   (tables are nowrap globally in app.css) */
	.desc-cell { white-space:normal; min-width:160px; max-width:300px; font-size:0.8rem; line-height:1.3; overflow-wrap:anywhere; }
	.desc { display:inline; line-height:1.3; }
	button.flag { border:none; cursor:pointer; font:inherit; font-size:0.7rem; }
	.decision { font-size:0.8rem; padding:2px 6px; margin-left:6px; }
	.matches { margin-top:6px; padding:8px 10px; border-radius:8px; background:var(--bg-secondary); border:1px solid var(--border-color); font-size:0.8rem; display:flex; flex-direction:column; gap:4px; }
	.match { display:flex; flex-wrap:wrap; gap:4px 10px; align-items:baseline; }
	/* Tags of the preview: one colour per kind, so account, card and transfer stand out from free tags */
	.legend { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin:8px 0; }
	.pill { display:inline-flex; align-items:center; gap:4px; font-size:0.72rem; padding:2px 8px; border-radius:10px; background:var(--bg-secondary); color:var(--text-primary); border:1px solid var(--border-color); white-space:nowrap; line-height:1.4; }
	.pill i { font-size:0.65rem; }
	.pill.account { background:rgba(67, 97, 238, 0.12); color:var(--accent-blue); border-color:rgba(67, 97, 238, 0.35); }
	.pill.card { background:rgba(230, 126, 34, 0.14); color:#e67e22; border-color:rgba(230, 126, 34, 0.4); }
	.pill.cash { background:rgba(46, 204, 113, 0.12); color:var(--accent-green); border-color:rgba(46, 204, 113, 0.35); }
	.pill.method { color:var(--text-muted); }
	.pill.transfer { background:rgba(52, 152, 219, 0.15); color:var(--accent-blue); border-color:var(--accent-blue); font-weight:600; }
	.pill.rule { border-style:dashed; }
	.pill.rule i.fa-magic { color:var(--accent-blue); }
	.pill.add { cursor:pointer; border-style:dashed; color:var(--text-muted); background:none; font:inherit; font-size:0.72rem; }
	.pill-x { background:none; border:none; padding:0 0 0 2px; color:inherit; opacity:0.6; cursor:pointer; font-size:0.65rem; }
	.pill-x:hover { opacity:1; }
	.select-pill { padding:0 4px 0 8px; cursor:pointer; }
	.select-pill select { border:none; background:transparent; color:inherit; font-size:0.72rem; padding:2px 0; height:auto; min-width:0; width:auto; box-shadow:none; cursor:pointer; }
	.tags-cell { white-space:normal; min-width:200px; max-width:280px; }
	.row-controls { display:flex; flex-wrap:wrap; gap:4px; margin-bottom:4px; }
	.pills { display:flex; flex-wrap:wrap; gap:4px; align-items:center; }
	.tag-input { font-size:0.75rem; padding:2px 6px; width:110px; height:auto; }
	.transfer-cell { white-space:normal; min-width:40px; }
	.counter { display:flex; flex-direction:column; gap:2px; font-size:0.72rem; color:var(--accent-blue); margin-top:4px; }
	.counter select { font-size:0.75rem; padding:2px 4px; height:auto; max-width:150px; }
	.counter.missing select { border-color:#e67e22; }
	.bulk-bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:10px 0; padding:8px 10px; border-radius:8px; background:var(--bg-secondary); }
	.bulk-title { margin-left:6px; }
	.bulk-item { display:inline-flex; gap:4px; align-items:center; }
	.bulk-item select, .bulk-item input { font-size:0.8rem; padding:3px 6px; height:auto; width:auto; max-width:150px; }
	.chip:disabled { opacity:0.5; cursor:default; }
	.check-inline { display:flex; gap:6px; align-items:center; font-size:0.85rem; margin:0; }
</style>
