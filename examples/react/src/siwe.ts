import { BrowserProvider, getAddress } from 'ethers';
import { SiweMessage } from 'siwe';
import { getChainName } from './chains';

function getNonce(): string {
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < 8; i++) {
    result += charset[Math.floor(Math.random() * charset.length)];
  }
  return result;
}

export type SiweResult = {
  address: string;
  message: string;
  signature: string;
  chainName: string;
};

/**
 * EIP-4361 SIWE using the injected wallet (`window.ethereum`).
 * `domain` / `uri` should match what Forte expects for your environment (see `.env.example`).
 */
export async function buildSiweWithWallet(siweDomain: string, siweUri: string): Promise<SiweResult> {
  const eth = window.ethereum;
  if (!eth) {
    throw new Error('No injected Ethereum provider. Install MetaMask or another EVM wallet.');
  }

  const provider = new BrowserProvider(eth);
  await provider.send('eth_requestAccounts', []);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  const network = await provider.getNetwork();
  const chainId = Number(network.chainId);
  const chainName = getChainName(chainId);
  if (!chainName) {
    throw new Error(
      `Chain id ${chainId} is not mapped in this demo. Extend src/chains.ts or switch networks.`,
    );
  }

  const eip55 = getAddress(address);
  const msg = new SiweMessage({
    domain: siweDomain,
    address: eip55,
    statement:
      'I accept the Forte Foundation Terms of Service: https://www.fortefoundation.io/terms-of-use/',
    uri: siweUri,
    version: '1',
    chainId,
    nonce: getNonce(),
  });
  const preparedMessage = msg.prepareMessage();
  const signature = await signer.signMessage(preparedMessage);

  return { address: eip55, message: preparedMessage, signature, chainName };
}
