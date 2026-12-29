import { isValidDate, parseAmount } from './validate';

// A movement tagged "Trasferimento" moves money between the family's own accounts
// (e.g. Poste -> Libretto). It changes account balances but is neither income nor expense.
export const TRANSFER_TAG = 'Trasferimento';

export function isTransferTags(tags: string | null | undefined): boolean {
	try {
		const parsed = JSON.parse(tags || '[]');
		return Array.isArray(parsed) && parsed.some((t) => String(t).toLowerCase() === TRANSFER_TAG.toLowerCase());
	} catch {
		return false;
	}
}

const sameTag = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Puts a movement on one account: the other account tags are removed and `account` (if any) goes first.
 * A movement belongs to a single account, otherwise its amount would count in two balances.
 */
export function withAccount(tags: string[], account: string, accounts: string[]): string[] {
	const rest = tags.filter((t) => !accounts.some((a) => sameTag(a, t)) && !(account && sameTag(account, t)));
	return account ? [account, ...rest] : rest;
}

export type TransferLeg = { type: 'expense' | 'income'; account: string; tags: string[] };
export type Transfer = { amount: number; date: string; description: string; legs: [TransferLeg, TransferLeg] };

/**
 * Validates a transfer between two own accounts and returns its two movements:
 * an expense on the source account and an income on the destination, both tagged "Trasferimento".
 */
export function buildTransfer(
	input: { from: string; to: string; amount: unknown; date: unknown; description?: string; tags?: string[] },
	accounts: string[]
): { error: string } | { value: Transfer } {
	const from = input.from.trim();
	const to = input.to.trim();
	if (!accounts.includes(from) || !accounts.includes(to)) return { error: 'Scegli due conti tra quelli definiti in Categorie → Conti' };
	if (from === to) return { error: 'Il conto di partenza e quello di arrivo devono essere diversi' };
	const amount = parseAmount(input.amount);
	if (amount === null) return { error: 'Importo non valido' };
	if (!isValidDate(input.date)) return { error: 'Data non valida' };
	const description = (input.description || '').trim() || `${TRANSFER_TAG} ${from} → ${to}`;
	if (description.length > 200) return { error: 'Descrizione troppo lunga (massimo 200 caratteri)' };
	// Extra tags the user added: never an account (each leg has its own) nor the transfer tag twice
	const extra = (input.tags || []).filter((t) => !sameTag(t, TRANSFER_TAG));
	const leg = (type: TransferLeg['type'], account: string): TransferLeg => ({
		type,
		account,
		tags: [...withAccount(extra, account, accounts), TRANSFER_TAG]
	});
	return { value: { amount, date: input.date, description, legs: [leg('expense', from), leg('income', to)] } };
}

/** Id shared by the two movements of one transfer, so editing or deleting one also touches the other. */
export const newTransferPair = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
