/** Same map as `examples/web/index.html` — extend as needed. */
export const CHAIN_ID_TO_NAME = new Map<number, string>([
  [80002, 'amoy'],
  [84532, 'base_sepolia'],
  [421614, 'arbitrum_sepolia'],
  [11155111, 'sepolia'],
  [1, 'ethereum'],
  [56, 'binance_smart_chain'],
  [137, 'polygon'],
  [8453, 'base'],
  [42161, 'arbitrum_one'],
  [43114, 'avalanche_c'],
]);

export function getChainName(chainId: number): string | undefined {
  return CHAIN_ID_TO_NAME.get(chainId);
}
