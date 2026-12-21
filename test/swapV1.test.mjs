import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import {
	address,
	blockhash,
	compileTransaction,
	decompileTransactionMessage,
	getCompiledTransactionMessageDecoder,
} from '@solana/kit';
import {
	ComputeBudgetProgram,
	Keypair,
	PublicKey,
	TransactionInstruction,
} from '@solana/web3.js';
import { buildSwapMessageV1 } from '@mayanfinance/swap-sdk/swapV1';

const key = (n) => new PublicKey(new Uint8Array(32).fill(n));
const signer = Keypair.generate();
const options = {
	feePayer: address(key(1).toBase58()),
	lifetime: {
		blockhash: blockhash(key(2).toBase58()),
		lastValidBlockHeight: 55n,
	},
	loadedAccountsDataSizeLimit: 4_000_000,
	maxPriorityFeeLamports: 5001n,
};
const price = ComputeBudgetProgram.setComputeUnitPrice({
	microLamports: 50_000,
});
const limit = ComputeBudgetProgram.setComputeUnitLimit({ units: 100_001 });
const swap = new TransactionInstruction({
	programId: key(3),
	keys: [
		{ pubkey: key(1), isSigner: true, isWritable: true },
		{ pubkey: signer.publicKey, isSigner: true, isWritable: false },
		{ pubkey: key(4), isSigner: false, isWritable: true },
		{ pubkey: key(4), isSigner: false, isWritable: true },
	],
	data: Buffer.from([8, 3]),
});
const route = {
	instructions: [price, swap, limit],
	signers: [signer],
	swapMessageV0Params: null,
};

test('converts the bid to total lamports and preserves route signers and account order', () => {
	const { message, signers } = buildSwapMessageV1(route, options);
	const tx = compileTransaction(message);
	const decoded = decompileTransactionMessage(
		getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
	);
	assert.equal(decoded.version, 1);
	assert.deepEqual(decoded.config, {
		computeUnitLimit: 100_001,
		loadedAccountsDataSizeLimit: 4_000_000,
		priorityFeeLamports: 5001n,
	});
	assert.deepEqual(Object.keys(tx.signatures), [
		options.feePayer,
		signer.publicKey.toBase58(),
	]);
	assert.equal(signers[0], signer);
	assert.equal(decoded.instructions.length, 1);
	assert.deepEqual(
		decoded.instructions[0].accounts.map((a) => a.address),
		swap.keys.map((k) => k.pubkey.toBase58())
	);
	assert.deepEqual([...decoded.instructions[0].data], [...swap.data]);
	assert.deepEqual(route.instructions, [price, swap, limit]);
});

test('accepts a user limit for a route without one in CommonJS', () => {
	const cjs = createRequire(import.meta.url)('@mayanfinance/swap-sdk/swapV1');
	const { message } = cjs.buildSwapMessageV1(
		{ ...route, instructions: [swap] },
		{ ...options, computeUnitLimit: 100_000 }
	);
	assert.equal(message.config.priorityFeeLamports, 0n);
	assert.equal(message.config.computeUnitLimit, 100_000);
});

test('rejects fees above the cap, duplicate budgets and split bundles', () => {
	assert.throws(
		() =>
			buildSwapMessageV1(route, { ...options, maxPriorityFeeLamports: 5000n }),
		/exceeds/
	);
	assert.throws(
		() => buildSwapMessageV1(route, { ...options, computeUnitLimit: 1 }),
		/Duplicate/
	);
	assert.throws(
		() =>
			buildSwapMessageV1(
				{ ...route, instructions: [price, price, swap, limit] },
				options
			),
		/Duplicate/
	);
	assert.throws(
		() => buildSwapMessageV1({ ...route, swapMessageV0Params: {} }, options),
		/split/
	);
});

test('fails closed on missing limits, malformed budget data and oversized swaps', () => {
	const build = (...instructions) =>
		buildSwapMessageV1({ ...route, instructions }, options);
	assert.throws(() => build(swap), /compute unit limit/);
	assert.throws(
		() =>
			buildSwapMessageV1(route, { ...options, loadedAccountsDataSizeLimit: 0 }),
		/loaded/
	);
	assert.throws(
		() =>
			build(
				limit,
				swap,
				ComputeBudgetProgram.requestHeapFrame({ bytes: 32768 })
			),
		/Unsupported/
	);
	assert.throws(
		() =>
			build(limit, swap, {
				...price,
				data: Buffer.concat([price.data, Buffer.alloc(1)]),
			}),
		/Unsupported/
	);
	assert.throws(
		() => build(limit, { ...swap, data: Buffer.alloc(4096) }),
		/size|bytes|large/i
	);
});
