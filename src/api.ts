import fetch from 'cross-fetch';
import {
	Token,
	ChainName,
	QuoteParams,
	Quote,
	QuoteOptions,
	QuoteError,
	SolanaClientSwap,
	GetSolanaSwapParams,
	TokenStandard,
	GetSuiSwapParams,
	SuiClientSwap,
	EstimateGasEvmParams,
	GetEvmSwapParams,
	HyperCoreWithdrawCircleTypedData,
	BlinkChain,
	BlinkContractsResponse,
	BlinkGaslessOrderRequest,
	BlinkGaslessSubmission,
	BlinkSwapInstructions,
} from './types';
import addresses from './addresses';
import { checkSdkVersionSupport, getSdkVersion } from './utils';
import {
	BLINK_SUPPORTED_PARAMS_VERSION,
	decodeBlinkChains,
	decodeBlinkContractsResponse,
	decodeBlinkGaslessSubmission,
	decodeBlinkPriorityFee,
	decodeBlinkSwapInstructions,
} from './blink/utils';
import { SwiftEvmGasLessParams } from './evm/evmSwift';

function toQueryString(params: Record<string, any>): string {
	return Object.entries(params)
		.filter(([_, value]) => value !== undefined && value !== null && !Array.isArray(value))
		.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
		.join('&');
}

async function check5xxError(res: Response): Promise<void> {
	if (res.status.toString().startsWith('5')) {
		let error: Error | QuoteError = new Error('Internal server error');
		try {
			const err = await res.json();
			if ((err?.code || err?.statusCode) && (err?.message || err?.msg)) {
				error = {
					code: err?.code || err?.statusCode,
					message: err?.message || err?.msg,
				} as QuoteError
			}
		} catch (err) {
			error = new Error('Internal server error');
		}
		throw error;
	}
}

export async function fetchAllTokenList(
	tokenStandards?: TokenStandard[], apiKey?: string
): Promise<{[index: string]: Token[]}> {
	const query = toQueryString({
		standard: tokenStandards ? tokenStandards.join(',') : undefined,
		apiKey,
		sdkVersion: getSdkVersion(),
	});
	const res = await fetch(`${addresses.PRICE_URL}/tokens?${query}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	if (res.status === 200) {
		const result = await res.json();
		return result as { [index: string]: Token[] };
	}
	throw new Error('Cannot fetch Mayan tokens!');
}

export async function fetchTokenList(
	chain: ChainName,
	nonPortal: boolean = false,
	tokenStandards?: TokenStandard[],
	apiKey?: string
): Promise<Token[]> {
	const queryParams = {
		chain,
		nonPortal,
		standard: tokenStandards ? tokenStandards?.join(',') : undefined,
		apiKey,
		sdkVersion: getSdkVersion(),
	};
	const res = await fetch(`${addresses.PRICE_URL}/tokens?${toQueryString(queryParams)}`);
	await check5xxError(res);
	if (res.status === 200) {
		const result = await res.json();
		return result[chain] as Token[];
	}
	throw new Error('Cannot fetch Mayan tokens!');
}

export function generateFetchQuoteUrl(params: QuoteParams, quoteOptions: QuoteOptions = {
	wormhole: true,
	swift: true,
	mctp: true,
	shuttle: true,
	gasless: false,
	onlyDirect: false,
	fastMctp: true,
	fullList: false,
	payload: undefined,
	monoChain: true,
}): string {
	const { gasDrop, referrerBps } = params;
	let slippageBps = params.slippageBps;
	if (slippageBps !== 'auto' && !Number.isFinite(slippageBps)) {
		if (params.slippage === undefined || params.slippage === null || !Number.isFinite(params.slippage)) {
			throw new Error('Either slippageBps or slippage must be provided');
		}
		slippageBps = params.slippage * 100;
	}
	if (quoteOptions.extraInstructions || quoteOptions.solanaBridgeOptions || quoteOptions.mpsDeposit || quoteOptions.referrers) {
		throw new Error('Should use generateFetchQuoteUrlAndBody when referrers, mpsDeposit, extraInstructions or solanaBridgeOptions is provided');
	}
	const _quoteOptions: QuoteOptions = {
		wormhole: quoteOptions.wormhole !== false, // default to true
		swift: quoteOptions.swift !== false, // default to true
		mctp: quoteOptions.mctp !== false, // default to true
		shuttle: quoteOptions.shuttle === true, // default to false
		fastMctp: quoteOptions.fastMctp !== false, // default to true
		gasless: quoteOptions.gasless === true, // default to false
		onlyDirect: quoteOptions.onlyDirect === true, // default to false
		fullList: quoteOptions.fullList === true, // default to false
		guaranteedOutput: quoteOptions.guaranteedOutput !== false, // default to true
		payload: typeof quoteOptions.payload === 'string' ? quoteOptions.payload : undefined,
		monoChain: quoteOptions.monoChain !== false, // default to true
		blink: quoteOptions.blink !== false, // default to true
		apiKey: typeof quoteOptions.apiKey === 'string' ? quoteOptions.apiKey : undefined,
		memoHex: typeof quoteOptions.memoHex === 'string' ? quoteOptions.memoHex : undefined,
	}
	const queryParams: Record<string, any> = {
		..._quoteOptions,
		solanaProgram: addresses.MAYAN_PROGRAM_ID,
		forwarderAddress: addresses.MAYAN_FORWARDER_CONTRACT,
		amountIn: !params.amountIn64 && Number.isFinite(params.amount) ? params.amount : undefined,
		amountIn64: params.amountIn64,
		fromToken: params.fromToken,
		fromChain: params.fromChain,
		toToken: params.toToken,
		toChain: params.toChain,
		slippageBps,
		referrer: params.referrer,
		referrerBps: Number.isFinite(referrerBps) ? referrerBps : undefined,
		gasDrop: Number.isFinite(gasDrop) ? gasDrop : undefined,
		destinationAddress: params.destinationAddress ?? undefined,
		refundAddress: params.refundAddress ?? undefined,
		swapperAddress: params.swapperAddress ?? undefined,
		sdkVersion: getSdkVersion(),
		blinkParamsVersion: BLINK_SUPPORTED_PARAMS_VERSION,
	};
	const baseUrl = `${addresses.PRICE_URL}/quote?`;
	const queryString = toQueryString(queryParams);
	return (baseUrl + queryString);
}

export function generateFetchQuoteUrlAndBody(
	params: QuoteParams,
	quoteOptions: QuoteOptions = {
		wormhole: true,
		swift: true,
		mctp: true,
		shuttle: true,
		gasless: false,
		onlyDirect: false,
		fastMctp: true,
		fullList: false,
		payload: undefined,
		monoChain: true,
	}
): {
	url: string;
	body: string;
} {
	const { gasDrop, referrerBps } = params;
	let slippageBps = params.slippageBps;
	if (slippageBps !== 'auto' && !Number.isFinite(slippageBps)) {
		if (
			params.slippage === undefined ||
			params.slippage === null ||
			!Number.isFinite(params.slippage)
		) {
			throw new Error('Either slippageBps or slippage must be provided');
		}
		slippageBps = params.slippage * 100;
	}
	const wireSolanaBridgeOptions = quoteOptions.solanaBridgeOptions ? (() => {
		const {
			fetchSwapSolana: _fetchSwapSolana,
			skipLookupTableFetch: _skipLookupTableFetch,
			...rest
		} = quoteOptions.solanaBridgeOptions as Record<string, any>;
		return {
			...rest,
			customPayload: rest.customPayload
				? Buffer.from(rest.customPayload).toString('hex')
				: undefined,
		};
	})() : undefined;
	const _quoteOptions: QuoteOptions = {
		wormhole: quoteOptions.wormhole !== false, // default to true
		swift: quoteOptions.swift !== false, // default to true
		mctp: quoteOptions.mctp !== false, // default to true
		shuttle: quoteOptions.shuttle === true, // default to false
		fastMctp: quoteOptions.fastMctp !== false, // default to true
		gasless: quoteOptions.gasless === true, // default to false
		onlyDirect: quoteOptions.onlyDirect === true, // default to false
		fullList: quoteOptions.fullList === true, // default to false
		guaranteedOutput: quoteOptions.guaranteedOutput !== false, // default to true
		payload:
			typeof quoteOptions.payload === 'string'
				? quoteOptions.payload
				: undefined,
		monoChain: quoteOptions.monoChain !== false, // default to true
		blink: quoteOptions.blink !== false, // default to true
		memoHex:
			typeof quoteOptions.memoHex === 'string'
				? quoteOptions.memoHex
				: undefined,
		extraInstructions: quoteOptions.extraInstructions,
		mpsDeposit: quoteOptions.mpsDeposit === true, // default to false
		referrers: quoteOptions.referrers ?? undefined,
	};
	if (quoteOptions.referrers) {
		if (Number.isFinite(referrerBps)) {
			throw new Error('referrerBps should not be provided when referrers is provided');
		}
	}
	const queryBody: Record<string, any> = {
		..._quoteOptions,
		solanaBridgeOptions: wireSolanaBridgeOptions,
		solanaProgram: addresses.MAYAN_PROGRAM_ID,
		forwarderAddress: addresses.MAYAN_FORWARDER_CONTRACT,
		amountIn:
			!params.amountIn64 && Number.isFinite(params.amount)
				? params.amount
				: undefined,
		amountIn64: params.amountIn64,
		fromToken: params.fromToken,
		fromChain: params.fromChain,
		toToken: params.toToken,
		toChain: params.toChain,
		slippageBps,
		referrer: params.referrer,
		referrerBps: Number.isFinite(referrerBps) ? referrerBps : undefined,
		gasDrop: Number.isFinite(gasDrop) ? gasDrop : undefined,
		destinationAddress: params.destinationAddress ?? undefined,
		refundAddress: params.refundAddress ?? undefined,
		swapperAddress: params.swapperAddress ?? undefined,
		sdkVersion: getSdkVersion(),
		blinkParamsVersion: BLINK_SUPPORTED_PARAMS_VERSION,
		mpsUserId: quoteOptions.mpsUserId ?? undefined,
	};
	const url = `${addresses.PRICE_URL}/quote${
		typeof quoteOptions.apiKey === 'string'
			? '?apiKey=' + quoteOptions.apiKey
			: ''
	}`;
	return {
		url,
		body: JSON.stringify(queryBody, (_key, value) => {
			if (typeof value === 'bigint') {
				return value.toString();
			}
			return value;
		}),
	};
}

export async function fetchQuote(params: QuoteParams, quoteOptions: QuoteOptions = {
	swift: true,
	mctp: true,
	gasless: false,
	onlyDirect: false,
}): Promise<Quote[]> {
	const { url, body } = generateFetchQuoteUrlAndBody(params, quoteOptions);
	const res = await (quoteOptions.fetch ?? fetch)(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: body,
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw {
			code: result?.code || 0,
			message: result?.msg || result?.message || 'Route not found',
			data: result?.data,
		} as QuoteError
	}
	if (!checkSdkVersionSupport(result.minimumSdkVersion)) {
		throw {
			code: 9999,
			message: 'Swap SDK is outdated!',
		} as QuoteError
	}
	return result.quotes as Quote[];
}

export async function getCurrentChainTime(chain: ChainName, apiKey?: string): Promise<number> {
	const res = await fetch(`${addresses.PRICE_URL}/clock/${chain}${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return result.clock;
}

export async function getSuggestedRelayer(apiKey?: string): Promise<string> {
	const res = await fetch(`${addresses.RELAYER_URL}/active-relayers?solanaProgram=${addresses.MAYAN_PROGRAM_ID}${apiKey ? '&apiKey=' + apiKey : ''}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return result.suggested;
}


export async function getSwapSolana(
	params: GetSolanaSwapParams,
	options?: { fetch?: QuoteOptions['fetch'] },
): Promise<SolanaClientSwap> {
	const query = toQueryString({
		...params,
		sdkVersion: getSdkVersion(),
	});
	const res = await (options?.fetch ?? fetch)(`${addresses.PRICE_URL}/get-swap/solana?${query}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return result;
}

export async function getSwapSui(params : GetSuiSwapParams): Promise<SuiClientSwap> {
	const requestBody = JSON.stringify({
		...params,
		apiKey: undefined,
		sdkVersion: getSdkVersion(),
	});
	const requestUrl = `${addresses.PRICE_URL}/get-swap/sui${params.apiKey ? '?apiKey=' + params.apiKey : ''}`;

	const res = await fetch(requestUrl, {
		method: 'POST',
		redirect: 'follow',
		body: requestBody,
		headers: {
			'Content-Type': 'application/json',
		},
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return result;
}

export async function getSwapEvm(
	params: GetEvmSwapParams
): Promise<{
	swapRouterAddress: string;
	swapRouterCalldata: string;
}> {
	const query = toQueryString({
		...params,
		sdkVersion: getSdkVersion(),
	});
	const res = await fetch(`${addresses.PRICE_URL}/get-swap/evm?${query}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return result;
}

export async function submitSwiftEvmSwap(params: SwiftEvmGasLessParams, signature: string, apiKey?: string): Promise<void> {
	const res = await fetch(`${addresses.EXPLORER_URL}/submit/evm${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			...params,
			signature,
		}, (_key, value) => {
			if (typeof value === 'bigint') {
				return value.toString();
			}
			return value;
		}),
	});
	await check5xxError(res);
}

export async function submitSwiftSolanaSwap(signedTx: string, chainName: ChainName, apiKey?: string): Promise<{ orderHash: string }> {
	const res = await fetch(`${addresses.EXPLORER_URL}/submit/v2/svm${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			signedTx,
			chainName,
		}),
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return result;
}

export async function getEstimateGasEvm(
	params: EstimateGasEvmParams,
	apiKey?: string
): Promise<{
	estimatedGas: bigint;
	gasPrice: bigint;
}> {
	const res = await fetch(`${addresses.GAS_ESTIMATE_URL}/evm${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			...params,
			sdkVersion: getSdkVersion(),
		}),
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return {
		estimatedGas: BigInt(result.estimatedGas),
		gasPrice: BigInt(result.gasPrice),
	};
}


export async function getSvmDurableNonce(
	chainName: ChainName,
	swapperAddress: string,
	apiKey?: string,
): Promise<{
	nonce: string;
	publicKey: string;
}> {
	const res = await fetch(`${addresses.SWIFT_RELAYER_URL}/nonces/assign${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			chainName,
			swapperAddress,
			sdkVersion: getSdkVersion(),
		}),
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return result;
}

export async function submitHyperCoreWithdraw(value: HyperCoreWithdrawCircleTypedData['value'], signature: string, apiKey?: string): Promise<string> {
	const res = await fetch(`${addresses.EXPLORER_URL}/submit/hc-withdraw${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			action: value,
			signature,
		}, (_key, value) => {
			if (typeof value === 'bigint') {
				return value.toString();
			}
			return value;
		}),
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return result.orderId;
}

export async function getBlinkSwapInstructions(quoteHash: string, apiKey?: string): Promise<BlinkSwapInstructions> {
	const res = await fetch(`${addresses.BLINK_API_URL}/v1/quotes/${quoteHash}/instructions${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return decodeBlinkSwapInstructions(result);
}

export async function getBlinkContracts(apiKey?: string): Promise<BlinkContractsResponse> {
	const res = await fetch(`${addresses.BLINK_API_URL}/v1/contracts${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return decodeBlinkContractsResponse(result);
}

export async function getBlinkChains(apiKey?: string): Promise<BlinkChain[]> {
	const res = await fetch(`${addresses.BLINK_API_URL}/v1/chains${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return decodeBlinkChains(result);
}

export async function getBlinkPriorityFee(chain: ChainName, apiKey?: string): Promise<bigint> {
	const res = await fetch(`${addresses.BLINK_API_URL}/v1/chains/${chain}/priority-fee${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'GET',
		redirect: 'follow',
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		throw result;
	}
	return decodeBlinkPriorityFee(result);
}

/**
 * Submits a signed gasless Blink order through Mayan's explorer, which indexes it at once and
 * hands it to Blink. A refusal is thrown as `{ code, message }`, for example
 * `BLINK_QUOTE_HASH_MISMATCH` (the order params do not hash to the quote hash),
 * `BLINK_BAD_PAYLOAD` (the signed payload is malformed), `BLINK_BAD_SIGNATURE` (it does not
 * recover to the owner) or `BLINK_SUBMIT_THROTTLED` (a submission for this quote is already in
 * flight; retry shortly).
 */
export async function submitBlinkGaslessOrder(request: BlinkGaslessOrderRequest, apiKey?: string): Promise<BlinkGaslessSubmission> {
	const res = await fetch(`${addresses.EXPLORER_URL}/submit/blink${apiKey ? '?apiKey=' + apiKey : ''}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify(request),
	});
	await check5xxError(res);
	const result = await res.json();
	if (res.status !== 200 && res.status !== 201) {
		// the explorer nests its reason: { statusCode, message: { code, msg } }
		const reason = result?.message && typeof result.message === 'object' ? result.message : result;
		throw {
			code: reason?.code ?? result?.statusCode,
			message: reason?.msg ?? reason?.message ?? 'Blink gasless submission refused',
			data: result,
		} as QuoteError;
	}
	const submission = decodeBlinkGaslessSubmission({ quoteHash: request.quoteHash, status: 'submitted', ...result });
	if (submission.status === 'failed' || submission.status === 'rejected') {
		throw new Error(submission.error ?? 'Blink gasless submission failed');
	}
	return submission;
}
