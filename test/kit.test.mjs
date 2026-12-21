import assert from 'node:assert/strict';
import test from 'node:test';
import { AccountRole, getAddressDecoder } from '@solana/kit';
import { getExtraInstructions } from '@mayanfinance/swap-sdk/kit';
import { generateFetchQuoteUrlAndBody } from '@mayanfinance/swap-sdk';

const key = (n) => getAddressDecoder().decode(new Uint8Array(32).fill(n));
const programAddress = key(1);

test('preserves order, duplicate accounts, all four roles and data in the POST body', () => {
	const accounts = [
		{ address: key(2), role: AccountRole.READONLY },
		{ address: key(3), role: AccountRole.WRITABLE },
		{ address: key(4), role: AccountRole.READONLY_SIGNER },
		{ address: key(5), role: AccountRole.WRITABLE_SIGNER },
		{ address: key(2), role: AccountRole.READONLY },
	];
	const data = Uint8Array.of(42, 0, 255, 1).subarray(1, 3);
	const extraInstructions = getExtraInstructions([
		{ programAddress, accounts, data },
	]);
	const { body } = generateFetchQuoteUrlAndBody(
		{
			fromChain: 'solana',
			toChain: 'arbitrum',
			slippageBps: 'auto',
			amountIn64: '1',
		},
		{ extraInstructions }
	);
	assert.deepEqual(JSON.parse(body).extraInstructions.instructions, [
		{
			programId: programAddress,
			accounts: [
				{ pubkey: key(2), isSigner: false, isWritable: false },
				{ pubkey: key(3), isSigner: false, isWritable: true },
				{ pubkey: key(4), isSigner: true, isWritable: false },
				{ pubkey: key(5), isSigner: true, isWritable: true },
				{ pubkey: key(2), isSigner: false, isWritable: false },
			],
			data: 'AP8=',
		},
	]);
});

test('collects each lookup table once across instructions', () => {
	const account = {
		address: key(3),
		role: AccountRole.WRITABLE,
		lookupTableAddress: key(6),
		addressIndex: 2,
	};
	const result = getExtraInstructions([
		{ programAddress, accounts: [account] },
		{
			programAddress,
			accounts: [
				account,
				{ ...account, address: key(4), lookupTableAddress: key(7) },
			],
		},
	]);
	assert.deepEqual(result.lookupTables, [key(6), key(7)]);
	assert.equal(result.instructions[1].accounts[1].pubkey, key(4));
});

test('defaults absent data and accounts to empty values', () => {
	assert.deepEqual(getExtraInstructions([{ programAddress }]), {
		instructions: [{ programId: programAddress, accounts: [], data: '' }],
	});
});
