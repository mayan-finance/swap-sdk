import { ethers, zeroPadValue, parseUnits, formatUnits, TypedDataEncoder, JsonRpcProvider, ZeroAddress } from 'ethers';
import { Keypair, PublicKey, SystemProgram } from '@solana/web3.js';
import { Buffer } from 'buffer';
import addresses  from './addresses';
import {
	ChainName,
	Erc20Permit,
	Quote,
	ReferrerAddresses,
	Token,
	PermitDomain,
	PermitValue,
	QuoteType,
	ChainReferrers,
	Referrer,
} from './types';
import ERC20Artifact from './evm/ERC20Artifact';
import * as sha3 from 'js-sha3';
const sha3_256 = sha3.sha3_256;

export const isValidAptosType = (str: string): boolean =>
	/^(0x)?[0-9a-fA-F]+::\w+::\w+$/.test(str);

export function nativeAddressToHexString(
	address: string, wChainId: number) : string {
	if (wChainId === chains.solana || wChainId === chains.fogo) {
		return zeroPadValue(new PublicKey(address).toBytes(), 32);
	} else if (
		wChainId === chains.ethereum || wChainId === chains.bsc || wChainId === chains.polygon ||
		wChainId === chains.avalanche  || wChainId === chains.arbitrum || wChainId === chains.optimism ||
		wChainId === chains.base || wChainId === chains.unichain || wChainId === chains.linea ||
		wChainId === chains.sonic || wChainId === chains.hyperevm || wChainId === chains.monad ||
		wChainId === chains.elysium || wChainId === chains.robinhood || wChainId === chains.hypercore
	) {
		return zeroPadValue(address, 32);
	} else if (wChainId === chains.aptos && isValidAptosType(address)) {
		return `0x${sha3_256(address)}`
	} else if (wChainId === chains.sui || wChainId === chains.ton) {
		let addressStr = address.startsWith('0x') ? address.substring(2) : address;
		if (Buffer.from(addressStr, 'hex').length !== 32) {
			throw new Error(`Invalid address: ` + address);
		}
		return zeroPadValue(address, 32);
	} else {
		console.log(`Unsupported chain id: ${wChainId}`, address);
		throw new Error('Unsupported token chain');
	}
}

export function hexToUint8Array(input: string): Uint8Array {
	return new Uint8Array(
		Buffer.from(
			input.startsWith('0x') ? input.substring(2) : input,
			"hex"
		)
	);
}

export function getAssociatedTokenAddress(
	mint: PublicKey,
	owner: PublicKey,
	allowOwnerOffCurve = false,
	programId = new PublicKey(addresses.TOKEN_PROGRAM_ID),
	associatedTokenProgramId = new PublicKey(addresses.ASSOCIATED_TOKEN_PROGRAM_ID)
): PublicKey {
	if (!allowOwnerOffCurve && !PublicKey.isOnCurve(owner.toBuffer())) {
		throw new Error('TokenOwnerOffCurveError');
	}

	const [address] = PublicKey.findProgramAddressSync(
		[owner.toBuffer(), programId.toBuffer(), mint.toBuffer()],
		associatedTokenProgramId
	);

	return address;
}

function isValidNumericInput(value: any): boolean {
	return (
		(typeof value === 'string' || typeof value === 'number') &&
		value !== '' &&
		value !== null &&
		!isNaN(Number(value)) &&
		Number.isFinite(Number(value))
	);
}

export function getAmountOfFractionalAmount(
	amount: string | number, decimals: string | number) : bigint {
	if (amount === null || amount === undefined) {
		throw new Error('getAmountOfFractionalAmount: Amount is null or undefined');
	}
	if (typeof amount !== 'string' && typeof amount !== 'number') {
		throw new Error('getAmountOfFractionalAmount: Amount is not a string or number');
	}
	if (typeof amount === 'string' && amount.length === 0) {
		throw new Error('getAmountOfFractionalAmount: Amount is empty');
	}
	if (!Number.isFinite(Number(amount))) {
		throw new Error('getAmountOfFractionalAmount: Amount is not a number');
	}
	if (!isValidNumericInput(decimals)) {
		throw new Error('getAmountOfFractionalAmount: decimals is not a number');
	}
	const cutFactor = Math.min(8, Number(decimals));
	// Plain decimal strings are truncated as text: a double only holds about 16 digits
	const numStr = typeof amount === 'string' && /^-?\d+(\.\d+)?$/.test(amount)
		? amount
		: Number(amount).toFixed(cutFactor + 1);
	const reg = new RegExp(`^-?\\d+(?:\\.\\d{0,${cutFactor}})?`);
	const matchResult = numStr.match(reg);
	if (!matchResult) {
		throw new Error('getAmountOfFractionalAmount: fixedAmount is null');
	}
	const fixedAmount = matchResult[0];
	return parseUnits(fixedAmount, Number(decimals))
}

export function getDisplayAmount(
	inputAmount: ethers.BigNumberish, decimals: string | ethers.BigNumberish) : number {
	return  Number(formatUnits(inputAmount, decimals))
}

const chains: { [index in ChainName]: number }  = {
	solana: 1,
	ethereum: 2,
	bsc: 4,
	polygon: 5,
	avalanche: 6,
	arbitrum: 23,
	optimism: 24,
	base: 30,
	aptos: 22,
	sui: 21,
	ton: 13,
	unichain: 44,
	linea: 38,
	hypercore: 65000,
	sonic: 52,
	hyperevm: 47,
	fogo: 51,
	monad: 48,
	elysium: 74,
	robinhood: 72,
};

export function getWormholeChainIdByName(chain: ChainName) : number {
	const result = chains[chain];
	if (!result) {
		throw new Error(`Chain Id not found for chain: ${chain}`);
	}
	return result;
}

const evmChainIdMap: { [index: string]: number }  = {
	[1]: 2,
	[56]: 4,
	[137]: 5,
	[43114]: 6,
	[42161]: 23,
	[10]: 24,
	[8453]: 30,
	[130]: 44,
	[59144]: 38,
	[146]: 52,
	[999]: 47,
	[143]: 48,
	[99901]: 74,
	[4663]: 72,
	[65000]: 65000, // HyperCore
};

export function getEvmChainIdByName(chain: ChainName) {
	const wormholeChainId = chains[chain];
	const evmIds = Object.keys(evmChainIdMap);
	for (const evmId of evmIds) {
		if (evmChainIdMap[evmId] === wormholeChainId) {
			return Number(evmId);
		}
	}
	throw new Error(`Unsupported chain: ${chain}`);
}



export function getWormholeChainIdById(chainId: number) : number | null {
	return evmChainIdMap[chainId];
}

const sdkVersion = [16, 2, 0];

export function getSdkVersion(): string {
	return sdkVersion.join('_');
}

export function checkSdkVersionSupport(minimumVersion: [number, number, number]): boolean {
	//major
	if (sdkVersion[0] < minimumVersion[0]) {
		return false;
	}
	if (sdkVersion[0] > minimumVersion[0]) {
		return true;
	}
	//minor
	if (sdkVersion[1] < minimumVersion[1]) {
		return false;
	}
	if (sdkVersion[1] > minimumVersion[1]) {
		return true;
	}
	//patch
	if (sdkVersion[2] >= minimumVersion[2]) {
		return true;
	}
	return false;
}

export function getGasDecimal(chain: ChainName): number {
	if (chain === 'solana' || chain === 'sui' || chain === 'ton') {
		return 9;
	}
	return 18;
}

export function getGasDecimalsInSolana(chain: ChainName): number {
	if (chain === 'solana') {
		return 9;
	}
	return 8;
}

const MAX_U64 = BigInt(2) ** BigInt(64) - BigInt(1);
export function getSafeU64Blob(value: bigint): Buffer {
	if (value < BigInt(0) || value > MAX_U64) {
		throw new Error(`Invalid u64: ${value}`);
	}
	const buf = Buffer.alloc(8);
	buf.writeBigUInt64LE(value);
	return buf;
}

export const ZeroPermit: Erc20Permit = {
	value: BigInt(0),
	deadline: 0,
	v: 0,
	r: `0x${SystemProgram.programId.toBuffer().toString('hex')}`,
	s: `0x${SystemProgram.programId.toBuffer().toString('hex')}`,
}

export function wait(time: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(() => {
			resolve();
		}, time);
	});
}

function validateReferrerBps(referrers: Referrer[]): void {
	for (const referrer of referrers) {
		if (!Number.isInteger(referrer.bps) || referrer.bps < 0 || referrer.bps > 255) {
			throw new Error(`Invalid referrer bps: ${referrer.bps} for ${referrer.address}`);
		}
	}
}

function calculateMixedReferrerAddressEvm(referrers: Referrer[]): string {
	validateReferrerBps(referrers);
	const sorted = referrers
		.map((referrer) => {
			const addressBuf = Buffer.from(ethers.getBytes(referrer.address));
			if (addressBuf.length !== 20) {
				throw new Error(`Invalid EVM referrer address: ${referrer.address}`);
			}
			return { addressBuf, bps: referrer.bps };
		})
		.sort((a, b) => a.addressBuf.compare(b.addressBuf));
	const encoded = Buffer.alloc(21 * sorted.length);
	sorted.forEach((referrer, i) => {
		encoded.set(referrer.addressBuf, i * 21);
		encoded.writeUInt8(referrer.bps, i * 21 + 20);
	});
	const hash = ethers.keccak256(encoded);
	// drop the first 12 bytes of the 32-byte hash, keep the last 20 as the address
	return '0x' + hash.substring(26);
}

function calculateMixedReferrerAddressSolana(referrers: Referrer[]): string {
	validateReferrerBps(referrers);
	const sorted = referrers
		.map((referrer) => ({
			addressBuf: new PublicKey(referrer.address).toBuffer(),
			bps: referrer.bps,
		}))
		.sort((a, b) => a.addressBuf.compare(b.addressBuf));
	const encoded = Buffer.alloc(33 * sorted.length);
	sorted.forEach((referrer, i) => {
		encoded.set(referrer.addressBuf, i * 33);
		encoded.writeUInt8(referrer.bps, i * 33 + 32);
	});
	const hash = Buffer.from(hexToUint8Array(ethers.keccak256(encoded)));
	const [mixedReferrer] = PublicKey.findProgramAddressSync(
		[Buffer.from('MIXED'), hash],
		new PublicKey(addresses.FEE_MANAGER_PROGRAM_ID),
	);
	return mixedReferrer.toBase58();
}

// the backend hashes only a split of two or more referrers into a mixed address;
// a single referrer is quoted as is, so the quote carries no mixedRefAddress
function getSingleReferrerAddress(quote: Quote, referrers: Referrer[] | null | undefined): string | null {
	return referrers?.length === 1 && !quote.mixedRefAddress ? referrers[0].address : null;
}

function getVerifiedMixedReferrerAddressSolana(quote: Quote, referrers: Referrer[]): string {
	const single = getSingleReferrerAddress(quote, referrers);
	if (single) {
		return single;
	}
	const calculated = calculateMixedReferrerAddressSolana(referrers);
	if (!quote.mixedRefAddress || quote.mixedRefAddress !== calculated) {
		throw new Error(
			`Mixed referrer address mismatch: quote has ${quote.mixedRefAddress || 'none'} but calculated ${calculated}. ` +
			'Make sure the same referrers were passed when fetching the quote.'
		);
	}
	return calculated;
}

function getVerifiedMixedReferrerAddressEvm(quote: Quote, referrers: Referrer[]): string {
	const single = getSingleReferrerAddress(quote, referrers);
	if (single) {
		return single;
	}
	const calculated = calculateMixedReferrerAddressEvm(referrers);
	if (!quote.mixedRefAddress || quote.mixedRefAddress.toLowerCase() !== calculated.toLowerCase()) {
		throw new Error(
			`Mixed referrer address mismatch: quote has ${quote.mixedRefAddress || 'none'} but calculated ${calculated}. ` +
			'Make sure the same referrers were passed when fetching the quote.'
		);
	}
	return calculated;
}

export function isChainReferrers(
	referrers: ReferrerAddresses | ChainReferrers,
): referrers is ChainReferrers {
	return Array.isArray(referrers.solana || referrers.evm || referrers.sui);
}
function isSameAddress(a: string, b: string): boolean {
	// hex addresses (EVM, Sui) compare case-insensitively, base58 ones exactly
	return a.startsWith('0x') && b.startsWith('0x') ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/**
 * The refund address to hand to the order builder. SWIFT and BLINK let the integrator choose
 * one, so `refundAddress` is returned as is. Every other protocol refunds to a fixed wallet
 * (the swapper for WH and MONO_CHAIN, the destination for MCTP and FAST_MCTP): a
 * `refundAddress` that names any other wallet throws, and a matching one returns undefined
 * since the builder has nothing to set. `swiftRefundAddress` is the older Swift-only spelling.
 */
export function getQuoteRefundAddress(
	quote: Quote,
	swapperAddress: string,
	destinationAddress: string,
	options?: { refundAddress?: string | null; swiftRefundAddress?: string | null }
): string | undefined {
	const refundAddress = options?.refundAddress || undefined;
	const swiftRefundAddress = options?.swiftRefundAddress || undefined;
	for (const address of [refundAddress, swiftRefundAddress]) {
		if (address && (address === ZeroAddress || address === SystemProgram.programId.toString())) {
			throw new Error(`Invalid refund address: ${address}`);
		}
	}
	if (refundAddress && swiftRefundAddress && !isSameAddress(refundAddress, swiftRefundAddress)) {
		throw new Error(`refundAddress ${refundAddress} and swiftRefundAddress ${swiftRefundAddress} do not match`);
	}
	if (!refundAddress) {
		return quote.type === 'SWIFT' ? swiftRefundAddress : undefined;
	}
	switch (quote.type) {
		case 'SWIFT':
		case 'BLINK':
			return refundAddress;
		case 'MCTP':
		case 'FAST_MCTP':
			if (!isSameAddress(refundAddress, destinationAddress)) {
				throw new Error(
					`${quote.type} quotes can only refund to the destination address ${destinationAddress}, not to ${refundAddress}`
				);
			}
			return undefined;
		default:
			if (!isSameAddress(refundAddress, swapperAddress)) {
				throw new Error(
					`${quote.type} quotes can only refund to the swapper address ${swapperAddress}, not to ${refundAddress}`
				);
			}
			return undefined;
	}
}

export function getQuoteSuitableReferrerAddress(
	quote: Quote,
	referrerAddresses?: ReferrerAddresses | ChainReferrers | null,
): string | null {
	if (!quote || !referrerAddresses) {
		return null;
	}
	if (isChainReferrers(referrerAddresses)) {
		// WH pays no referrer fee; MCTP and FAST_MCTP to EVM or Sui pay a single referrer only
		if (quote.type === 'WH') {
			return getSingleReferrerAddress(quote, referrerAddresses.solana);
		}
		if (quote.type === 'MCTP' || quote.type === 'FAST_MCTP') {
			if (quote.toChain === 'solana') {
				return referrerAddresses.solana?.length ? getVerifiedMixedReferrerAddressSolana(quote, referrerAddresses.solana) : null;
			}
			if (quote.toChain === 'sui') {
				return getSingleReferrerAddress(quote, referrerAddresses.sui);
			}
			return getSingleReferrerAddress(quote, referrerAddresses.evm);
		}
		if (quote.type === 'SWIFT') {
			if (quote.swiftVersion === 'V2') {
				if (quote.fromChain === 'solana' || quote.fromChain === 'fogo') {
					return referrerAddresses.solana?.length ? getVerifiedMixedReferrerAddressSolana(quote, referrerAddresses.solana) : null;
				}
				if (quote.fromChain === 'sui') {
					return null;
				}
				return referrerAddresses.evm?.length ? getVerifiedMixedReferrerAddressEvm(quote, referrerAddresses.evm) : null;
			} else {
				return null;
			}
		}
		if (quote.type === 'MONO_CHAIN') {
			if (quote.fromChain === 'solana' && referrerAddresses.solana?.length) {
				return getVerifiedMixedReferrerAddressSolana(quote, referrerAddresses.solana);
			} else if (quote.fromChain !== 'sui' && quote.fromChain !== 'solana' && referrerAddresses.evm?.length) {
				return getVerifiedMixedReferrerAddressEvm(quote, referrerAddresses.evm);
			}
			return null;
		}
		return null;
	} else {
		if (quote.mixedRefAddress) {
			throw new Error('Mixed referrer address mismatch in quote. inconsistent referrerAddresses type provided.');
		}
	}
	if (quote.type === 'WH') {
		return referrerAddresses.solana || null;
	}
	if (quote.type === 'MCTP') {
		if (quote.toChain === 'solana') {
			return referrerAddresses.solana || null;
		}
		if (quote.toChain === 'sui') {
			return referrerAddresses.sui || null;
		}
		return referrerAddresses.evm || null;
	}
	if (quote.type === 'SWIFT') {
		if (quote.swiftVersion === 'V2') {
			if (quote.fromChain === 'solana' || quote.fromChain === 'fogo') {
				return referrerAddresses.solana || null;
			}
			if (quote.fromChain === 'sui') {
				return referrerAddresses.sui || null;
			}
			return referrerAddresses.evm || null;
		} else {
			if (quote.toChain === 'solana') {
				return referrerAddresses.solana || null;
			}
			if (quote.toChain === 'sui') {
				throw new Error('Swift V1 does not support SUI');
			}
			return referrerAddresses.evm || null;
		}
	}
	if (quote.type === 'FAST_MCTP') {
		if (quote.toChain === 'solana') {
			return referrerAddresses.solana || null;
		}
		if (quote.toChain === 'sui') {
			return referrerAddresses.sui || null;
		}
		return referrerAddresses.evm || null;
	}
	if (quote.type === 'MONO_CHAIN') {
		if (quote.fromChain === 'solana') {
			return referrerAddresses.solana || null;
		} else if (quote.fromChain === 'sui') {
			return referrerAddresses.sui || null;
		}
		return referrerAddresses.evm || null;
	}
	if (quote.type === 'BLINK') {
		if (quote.fromChain === 'solana') {
			return referrerAddresses.solana || null;
		} else if (quote.fromChain === 'sui') {
			return referrerAddresses.sui || null;
		}
		return referrerAddresses.evm || null;
	}
	return null;
}

export function getBlinkReferrers(
	quote: Quote,
	referrerAddresses?: ReferrerAddresses | ChainReferrers | null,
): Referrer[] {
	if (!quote || !referrerAddresses) {
		return [];
	}
	if (isChainReferrers(referrerAddresses)) {
		const list =
			quote.fromChain === 'solana' ? referrerAddresses.solana
			: quote.fromChain === 'sui' ? referrerAddresses.sui
			: referrerAddresses.evm;
		const referrers = (list || []).map((r) => ({ address: r.address, bps: r.bps }));
		const totalBps = referrers.reduce((sum, r) => sum + r.bps, 0);
		if (totalBps !== (quote.referrerBps || 0)) {
			throw new Error(
				`Referrer bps mismatch: quote has ${quote.referrerBps || 0} but referrers total ${totalBps}. ` +
				'Make sure the same referrers were passed when fetching the quote.'
			);
		}
		return referrers;
	}
	const address = getQuoteSuitableReferrerAddress(quote, referrerAddresses);
	return address && quote.referrerBps ? [{ address, bps: quote.referrerBps }] : [];
}

export const MCTP_PAYLOAD_TYPE_DEFAULT = 1;
export const MCTP_PAYLOAD_TYPE_CUSTOM_PAYLOAD = 2;
export const MCTP_INIT_ORDER_PAYLOAD_ID = 1;
export const FAST_MCTP_PAYLOAD_TYPE_DEFAULT = 1;
export const FAST_MCTP_PAYLOAD_TYPE_CUSTOM_PAYLOAD = 2;
export const FAST_MCTP_PAYLOAD_TYPE_ORDER = 3;
export const SWIFT_PAYLOAD_TYPE_DEFAULT = 1;
export const SWIFT_PAYLOAD_TYPE_CUSTOM_PAYLOAD = 2;

export async function getPermitDomain(token: Token, provider: JsonRpcProvider): Promise<PermitDomain> {
	const contract = new ethers.Contract(
		token.contract,
		ERC20Artifact.abi,
		provider
	);
	let domainSeparator: string;
	let name: string;
	try {
		let [_domainSeparator, _name] = await Promise.all([
			contract.DOMAIN_SEPARATOR(),
			contract.name(),
		]);
		domainSeparator = _domainSeparator;
		name = _name;
	} catch (err) {
		throw {
			mayanError: {
				permitIssue: true,
			},
		};
	}
	const domain: PermitDomain = {
		name: name,
		version: '1',
		chainId: token.chainId,
		verifyingContract: token.contract,
	};
	for (let i = 1; i < 11; i++) {
		domain.version = String(i);
		const hash = TypedDataEncoder.hashDomain(domain);
		if (hash.toLowerCase() === domainSeparator.toLowerCase()) {
			return domain;
		}
	}
	/// now trying to catch legacy domain
	const salt = ethers.zeroPadValue(ethers.toBeHex(token.chainId), 32);
	const LEGACY_DOMAIN_TYPEHASH = ethers.keccak256(
		ethers.toUtf8Bytes(
			'EIP712Domain(string name,string version,address verifyingContract,bytes32 salt)'
		)
	);
	if (
		token.realOriginChainId &&
		token.realOriginContractAddress &&
		token.wChainId !== token.realOriginChainId
	) {
		// Wormhole Token Bridge Wrapped Token
		const whChainId2Bytes = new Uint8Array(2);
		whChainId2Bytes[0] = (token.realOriginChainId >> 8) & 0xff;
		whChainId2Bytes[1] = token.realOriginChainId & 0xff;

		const packed = new Uint8Array(2 + 32);
		packed.set(whChainId2Bytes, 0);
		packed.set(
			ethers.getBytes(ethers.zeroPadValue(token.realOriginContractAddress, 32)),
			2
		);

		const salt = ethers.keccak256(packed);
		const DOMAIN_TYPEHASH = ethers.keccak256(
			ethers.toUtf8Bytes(
				'EIP712Domain(string name,string version,uint256 chainId,address verifyingContract,bytes32 salt)'
			)
		);
		for (let i = 0; i < 11; i++) {
			const hash = ethers.keccak256(
				new ethers.AbiCoder().encode(
					['bytes32', 'bytes32', 'bytes32', 'uint256', 'address', 'bytes32'],
					[
						DOMAIN_TYPEHASH,
						ethers.keccak256(ethers.toUtf8Bytes(name)),
						ethers.keccak256(ethers.toUtf8Bytes(String(i))),
						token.chainId,
						token.contract,
						salt,
					]
				)
			);
			if (hash.toLowerCase() === domainSeparator.toLowerCase()) {
				domain.version = String(i);
				domain.salt = salt;
				return domain;
			}
		}
	}
	for (let i = 0; i < 11; i++) {
		const hash = ethers.keccak256(
			new ethers.AbiCoder().encode(
				['bytes32', 'bytes32', 'bytes32', 'address', 'bytes32'],
				[
					LEGACY_DOMAIN_TYPEHASH,
					ethers.keccak256(ethers.toUtf8Bytes(name)),
					ethers.keccak256(ethers.toUtf8Bytes(String(i))),
					token.contract,
					salt,
				]
			)
		);
		if (hash.toLowerCase() === domainSeparator.toLowerCase()) {
			delete domain.chainId;
			domain.version = String(i);
			domain.salt = salt;
			return domain;
		}
	}
	throw {
		mayanError: {
			permitIssue: true,
		},
	};
}

export const PermitTypes = {
	Permit: [
		{
			name: 'owner',
			type: 'address',
		},
		{
			name: 'spender',
			type: 'address',
		},
		{
			name: 'value',
			type: 'uint256',
		},
		{
			name: 'nonce',
			type: 'uint256',
		},
		{
			name: 'deadline',
			type: 'uint256',
		},
	],
};

export async function getPermitParams(
	token: Token,
	walletAddress: string,
	spender: string,
	amount: bigint,
	provider: JsonRpcProvider,
	deadline: BigInt
): Promise<{
	domain: PermitDomain;
	types: typeof PermitTypes;
	value: PermitValue;
}> {
	if (token.standard !== 'erc20' && token.standard !== 'hypertoken') {
		throw new Error('Token is not ERC20');
	}
	if (!token.supportsPermit) {
		throw new Error('Token does not support permit');
	}
	const contract = new ethers.Contract(token.contract, ERC20Artifact.abi, provider);
	// A token without nonces() cannot sign a permit either; report it like an unrecognised domain
	const nonces = contract.nonces(walletAddress).catch((err) => {
		if (err?.code === 'BAD_DATA' || err?.code === 'CALL_EXCEPTION') {
			throw { mayanError: { permitIssue: true } };
		}
		throw err;
	});
	const [domain, nonce] = await Promise.all([getPermitDomain(token, provider), nonces]);
	return {
		domain,
		types: PermitTypes,
		value: {
			owner: walletAddress,
			spender: spender,
			nonce: String(nonce),
			value: String(amount),
			deadline: String(deadline),
		}
	}
}


export function createHyperCoreClonedQuote(quote: Quote): Quote {
	const clonedQuote = JSON.parse(JSON.stringify(quote)) as Quote;
	clonedQuote.toToken = {
		...clonedQuote.toToken,
		contract: addresses.HYPEREVM_USDC_CONTRACT,
		decimals: 6,
		wChainId: getWormholeChainIdByName('hyperevm'),
		chainId: getEvmChainIdByName('hyperevm'),
	};
	clonedQuote.gasDrop = 0; // Gas drop is not supported for HyperCore deposit
	clonedQuote.toChain = 'hyperevm';
	return clonedQuote;
}

export function getHyperCoreUSDCDepositCustomPayload(
	quote: Quote,
	destinationAddress: string,
	hcDepositDexType: number,
): Buffer {
	const payload = Buffer.alloc(32);
	const destinationAddressBuf = Buffer.from(destinationAddress.startsWith('0x') ? destinationAddress.slice(2) : destinationAddress, 'hex');
	if (destinationAddressBuf.length !== 20) {
		throw new Error('Invalid destination address length for EVM: ' + destinationAddress);
	}
	payload.set(destinationAddressBuf);
	payload.writeUint32BE(hcDepositDexType, 20);
	payload.writeBigUInt64BE(BigInt(quote?.hcSwiftDeposit?.relayerFee64 || 0), 24);

	return payload
}

export function getSwiftToTokenHexString(quote: Quote): string {
	if (quote.toChain === 'sui') {
		if (!quote.toToken.verifiedAddress) {
			throw new Error('To token verified address is required for SUI');
		}
		return  nativeAddressToHexString(quote.toToken.verifiedAddress, getWormholeChainIdByName('sui'));
	} else if (quote.toChain === 'ton') {
		if (quote.toToken.contract === ZeroAddress) {
			return nativeAddressToHexString(SystemProgram.programId.toString(), getWormholeChainIdByName('solana'));
		} else {
			//TODO verify
			if (!quote.toToken.verifiedAddress) {
				throw new Error('To token verified address is required for Ton chain');
			}
			return quote.toToken.verifiedAddress;
			// return '0xe109c7913888a4951a86e7b53ea0d9dfdfe38d71fbacf9948433f2c49c620894'// USDT
		}
	} else {
		if (quote.toToken.contract === ZeroAddress) {
			return nativeAddressToHexString(SystemProgram.programId.toString(), getWormholeChainIdByName('solana'));
		} else {
			return nativeAddressToHexString(quote.toToken.contract, getWormholeChainIdByName(quote.toChain));
		}
	}
}


export function getNormalizeFactor(toChain: ChainName, quoteType: QuoteType): number {
	if (toChain === 'ton') {
		if (quoteType !== 'SWIFT') {
			throw new Error('Unsupported quote type for Tonchain destination');
		}
		return Infinity;
	}
	return 8;
}

export function createSwiftRandomKey(quote: Quote) {
	try {
		const idBuf = Buffer.from(
			ethers.zeroPadValue(
				Buffer.from(quote.quoteId.startsWith('0x') ? quote.quoteId.substring(2) : quote.quoteId, 'hex'),
				16,
			).substring('0x'.length), 'hex'
		);
		const memoBuf = quote.memoHex ?
			Buffer.from(
				ethers.zeroPadValue(
					Buffer.from(quote.memoHex.startsWith('0x') ? quote.memoHex.substring(2) : quote.memoHex, 'hex'),
					16
				).substring(2), 'hex'
			) : null;
		if (memoBuf) {
			return Buffer.concat([idBuf, memoBuf]);
		} else {
			const randomBuf = Keypair.generate().publicKey.toBytes();
			return Buffer.concat([idBuf, randomBuf.slice(0, 16)]);
		}
	} catch (err: any) {}
	return Keypair.generate().publicKey.toBuffer();
}
export function validateMpsDepositAddress(quote: Quote, destinationAddress: string) {
	if (!quote.mpsDepositAddress) {
		throw new Error('MPS deposit address is missing in quote');
	}
	if (!quote.mpsUserId || !quote.mpsIntegratorId) {
		throw new Error('MPS user id or integrator id is missing in quote');
	}
	const userId = hexToUint8Array(quote.mpsUserId);
	const integratorId = Number(quote.mpsIntegratorId ?? 0);
	const chainDest = getWormholeChainIdByName(quote.toChain);
	const destWallet = nativeAddressToHexString(destinationAddress, chainDest);
	const destToken = getSwiftToTokenHexString(quote);
	if (quote.fromChain === 'solana' || quote.fromChain === 'fogo') {
		const integratorIdBuf = Buffer.alloc(2);
		integratorIdBuf.writeUInt16LE(integratorId, 0);
		const chainDestBuf = Buffer.alloc(2);
		chainDestBuf.writeUInt16LE(chainDest, 0);
		const [ledger] = PublicKey.findProgramAddressSync(
			[
				Buffer.from('LEDGER'),
				integratorIdBuf,
				Buffer.from(userId),
				hexToUint8Array(destWallet),
				chainDestBuf,
				hexToUint8Array(destToken),
			],
			new PublicKey(addresses.MPS_PROGRAM_ID),
		);
		if (quote.mpsDepositAddress !== ledger.toString()) {
			throw new Error('MPS deposit address mismatch');
		}
	} else if (quote.fromChain === 'sui') {
		throw new Error('MPS deposit address is not supported for SUI');
	} else {
		const salt = ethers.keccak256(ethers.solidityPacked(
			['uint16', 'bytes20', 'uint16', 'bytes32', 'bytes32'],
			[quote.mpsIntegratorId, ethers.hexlify(userId), chainDest, destWallet, destToken],
		));
		const creationCode = ethers.concat([
			'0x3d602d80600a3d3981f3363d3d373d3d3d363d73',
			addresses.MPS_EVM_WALLET_IMPLEMENTATION,
			'0x5af43d82803e903d91602b57fd5bf3',
		]);
		const initCodeHash = ethers.keccak256(creationCode);
		const encoded = ethers.solidityPacked(
			['bytes1', 'address', 'bytes32', 'bytes32'],
			['0xff', addresses.MPS_EVM_FACTORY, salt, initCodeHash],
		);
		const walletAddress = `0x${ethers.keccak256(encoded).slice(26)}`;
		if (quote.mpsDepositAddress.toLowerCase() !== walletAddress.toLowerCase()) {
			throw new Error('MPS deposit address mismatch');
		}
	}
}
