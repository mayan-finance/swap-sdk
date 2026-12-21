import {
	type Keypair,
	type TransactionInstruction,
	ComputeBudgetInstruction,
	ComputeBudgetProgram,
} from '@solana/web3.js';
import {
	AccountRole,
	address,
	assertIsTransactionMessageWithinSizeLimit,
	type Address,
	type BlockhashLifetimeConstraint,
	type TransactionMessage,
	type TransactionMessageWithBlockhashLifetime,
	type TransactionMessageWithFeePayer,
	type V1TransactionConfig,
} from '@solana/kit';

type PreparedSwap = {
	instructions: readonly TransactionInstruction[];
	signers: Keypair[];
	swapMessageV0Params: unknown;
};
type SwapMessage = Extract<TransactionMessage, { version: 1 }> &
	TransactionMessageWithFeePayer &
	TransactionMessageWithBlockhashLifetime;
type TransactionConfig = Required<
	Pick<
		V1TransactionConfig,
		'computeUnitLimit' | 'loadedAccountsDataSizeLimit' | 'priorityFeeLamports'
	>
>;

export type SwapV1Options = {
	feePayer: Address;
	lifetime: BlockhashLifetimeConstraint;
	/** Required when the route does not already specify a limit. */
	computeUnitLimit?: number;
	loadedAccountsDataSizeLimit: number;
	/** Reject a route whose total priority fee would exceed this amount. */
	maxPriorityFeeLamports: bigint;
};

/**
 * Prepare an unsigned V1 message for a single, self-funded Solana swap.
 * The caller must collect signatures from the returned route signers and the wallet
 * signature. Gasless relaying and split Jito bundles use swapFromSolana.
 */
export function buildSwapMessageV1(
	swap: PreparedSwap,
	options: SwapV1Options
): { message: SwapMessage; signers: PreparedSwap['signers'] } {
	if (swap.swapMessageV0Params) {
		throw new Error(
			'A split swap requires the separate V0 bundle transactions'
		);
	}
	const {
		feePayer,
		lifetime,
		loadedAccountsDataSizeLimit,
		maxPriorityFeeLamports,
	} = options;
	let { computeUnitLimit } = options;
	let price: bigint | undefined;
	const instructions: SwapMessage['instructions'][number][] = [];
	for (const ix of swap.instructions) {
		if (ix.programId.equals(ComputeBudgetProgram.programId)) {
			if (ix.keys.length) throw new Error('Unexpected compute budget accounts');
			const kind = ComputeBudgetInstruction.decodeInstructionType(ix);
			if (kind === 'SetComputeUnitPrice' && ix.data.length === 9) {
				if (price !== undefined)
					throw new Error('Duplicate compute unit price');
				price = BigInt(
					ComputeBudgetInstruction.decodeSetComputeUnitPrice(ix).microLamports
				);
			} else if (kind === 'SetComputeUnitLimit' && ix.data.length === 5) {
				if (computeUnitLimit !== undefined)
					throw new Error('Duplicate compute unit limit');
				computeUnitLimit =
					ComputeBudgetInstruction.decodeSetComputeUnitLimit(ix).units;
			} else {
				throw new Error('Unsupported swap compute budget instruction');
			}
			continue;
		}
		instructions.push({
			programAddress: address(ix.programId.toBase58()),
			accounts: ix.keys.map(({ pubkey, isSigner, isWritable }) => ({
				address: address(pubkey.toBase58()),
				role: isSigner
					? isWritable
						? AccountRole.WRITABLE_SIGNER
						: AccountRole.READONLY_SIGNER
					: isWritable
					? AccountRole.WRITABLE
					: AccountRole.READONLY,
			})),
			data: Uint8Array.from(ix.data),
		});
	}
	if (!instructions.length) throw new Error('Missing swap instructions');
	const limits = validateLimits(computeUnitLimit, loadedAccountsDataSizeLimit);
	// The quote specifies micro-lamports per CU. V1 charges total lamports.
	const priorityFeeLamports =
		((price ?? 0n) * BigInt(limits.computeUnitLimit) + 999_999n) / 1_000_000n;
	if (
		typeof maxPriorityFeeLamports !== 'bigint' ||
		priorityFeeLamports > maxPriorityFeeLamports ||
		priorityFeeLamports > 0xffffffffffffffffn
	) {
		throw new RangeError('Swap priority fee exceeds the limit');
	}
	const config: TransactionConfig = { ...limits, priorityFeeLamports };
	// The original instructions already contain every address, including
	// accounts that would have used address lookup tables in V0.
	const message: SwapMessage = {
		version: 1,
		feePayer: { address: feePayer },
		lifetimeConstraint: lifetime,
		instructions,
		config,
	};
	assertIsTransactionMessageWithinSizeLimit(message);
	return { message, signers: swap.signers };
}

function validateLimits(
	computeUnitLimit: number | undefined,
	loadedAccountsDataSizeLimit: number
) {
	if (
		!computeUnitLimit ||
		!Number.isInteger(computeUnitLimit) ||
		computeUnitLimit < 1 ||
		computeUnitLimit > 1_400_000
	) {
		throw new RangeError('Expected a compute unit limit between 1 and 1400000');
	}
	if (
		!Number.isInteger(loadedAccountsDataSizeLimit) ||
		loadedAccountsDataSizeLimit < 1 ||
		loadedAccountsDataSizeLimit > 0xffffffff
	) {
		throw new RangeError('Expected a positive u32 loaded accounts data limit');
	}
	return { computeUnitLimit, loadedAccountsDataSizeLimit };
}
