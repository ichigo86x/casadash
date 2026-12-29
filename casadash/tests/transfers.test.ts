import { describe, expect, it } from 'vitest';
import { buildTransfer, TRANSFER_TAG, withAccount } from '../src/lib/transfers';

const accounts = ['BancoPosta', 'Libretto', 'PayPal'];

describe('withAccount', () => {
	it('puts the movement on one account only', () => {
		expect(withAccount(['Importato', 'BancoPosta', 'Spesa'], 'Libretto', accounts)).toEqual(['Libretto', 'Importato', 'Spesa']);
	});
	it('removes every account when none is chosen', () => {
		expect(withAccount(['PayPal', 'Spesa'], '', accounts)).toEqual(['Spesa']);
	});
	it('does not repeat the account, whatever the case', () => {
		expect(withAccount(['libretto', 'Spesa'], 'Libretto', accounts)).toEqual(['Libretto', 'Spesa']);
	});
});

describe('buildTransfer', () => {
	const ok = (input: Partial<Parameters<typeof buildTransfer>[0]> = {}) =>
		buildTransfer({ from: 'BancoPosta', to: 'Libretto', amount: '150,50', date: '2026-12-20', ...input }, accounts);

	it('creates an expense on the source and an income on the destination', () => {
		const r = ok();
		if ('error' in r) throw new Error(r.error);
		expect(r.value.amount).toBe(150.5);
		expect(r.value.description).toBe(`${TRANSFER_TAG} BancoPosta → Libretto`);
		expect(r.value.legs[0]).toEqual({ type: 'expense', account: 'BancoPosta', tags: ['BancoPosta', TRANSFER_TAG] });
		expect(r.value.legs[1]).toEqual({ type: 'income', account: 'Libretto', tags: ['Libretto', TRANSFER_TAG] });
	});
	it('keeps extra tags but never another account or a second transfer tag', () => {
		const r = ok({ tags: ['Risparmio', 'PayPal', 'trasferimento'] });
		if ('error' in r) throw new Error(r.error);
		expect(r.value.legs[0].tags).toEqual(['BancoPosta', 'Risparmio', TRANSFER_TAG]);
		expect(r.value.legs[1].tags).toEqual(['Libretto', 'Risparmio', TRANSFER_TAG]);
	});
	it('keeps the description typed by the user', () => {
		const r = ok({ description: '  Giroconto risparmi ' });
		expect('value' in r && r.value.description).toBe('Giroconto risparmi');
	});
	it('rejects the same account on both sides', () => {
		expect(ok({ to: 'BancoPosta' })).toHaveProperty('error');
	});
	it('rejects accounts that are not defined', () => {
		expect(ok({ to: 'Cassetto' })).toHaveProperty('error');
	});
	it('rejects bad amounts and dates', () => {
		expect(ok({ amount: '0' })).toHaveProperty('error');
		expect(ok({ amount: 'abc' })).toHaveProperty('error');
		expect(ok({ date: '2026-02-30' })).toHaveProperty('error');
	});
});
