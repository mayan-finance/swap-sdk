import {
	getBase64Decoder,
	isSignerRole,
	isWritableRole,
	type Instruction,
} from '@solana/kit';
import type { InstructionInfo } from './types';

const base64 = getBase64Decoder();

/**
 * Size a POST quote using Solana Kit instructions. Lookup table addresses are
 * collected from lookup account metadata. The caller must still include the
 * original instructions when submitting the swap.
 *
 * Install @solana/kit ^8.7.0 to use this entry point. Kit requires Node.js
 * 20.18 or newer when running on Node.
 *
 * @example
 * ```ts
 * import { getExtraInstructions } from '@mayanfinance/swap-sdk/kit';
 * const quotes = await fetchQuote(params, {
 *   extraInstructions: getExtraInstructions(kitInstructions),
 * });
 * ```
 */
export function getExtraInstructions(instructions: readonly Instruction[]): {
	instructions: InstructionInfo[];
	lookupTables?: string[];
} {
	const lookupTables = new Set<string>();
	const serialized = instructions.map(({ programAddress, accounts, data }) => ({
		programId: programAddress,
		accounts: (accounts ?? []).map((account) => {
			if ('lookupTableAddress' in account) {
				lookupTables.add(account.lookupTableAddress);
			}
			return {
				pubkey: account.address,
				isSigner: isSignerRole(account.role),
				isWritable: isWritableRole(account.role),
			};
		}),
		data: data ? base64.decode(data) : '',
	}));
	return lookupTables.size
		? { instructions: serialized, lookupTables: [...lookupTables] }
		: { instructions: serialized };
}
