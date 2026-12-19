import { ethers } from 'ethers';

const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || 11155111); // Sepolia
const CHAIN_ID_HEX = `0x${CHAIN_ID.toString(16)}`;

const NETWORK_PARAMS = {
  11155111: {
    chainId: CHAIN_ID_HEX,
    chainName: 'Sepolia',
    nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: ['https://rpc.sepolia.org'],
    blockExplorerUrls: ['https://sepolia.etherscan.io']
  }
};

export const ensureNetwork = async () => {
  if (!window.ethereum) throw new Error('Please install MetaMask to continue.');

  const currentChain = await window.ethereum.request({ method: 'eth_chainId' });
  if (Number.parseInt(currentChain, 16) === CHAIN_ID) return;

  const params = NETWORK_PARAMS[CHAIN_ID];
  if (!params) throw new Error(`Unsupported network (chain ${CHAIN_ID}).`);

  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: CHAIN_ID_HEX }]
    });
  } catch (err) {
    // 4902 = chain not added to MetaMask yet
    if (err?.code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [params]
      });
    } else {
      throw new Error(`Please switch MetaMask to ${params.chainName}.`);
    }
  }
};

export const connectWallet = async () => {
  if (!window.ethereum) throw new Error('Please install MetaMask to continue.');

  await window.ethereum.request({ method: 'eth_requestAccounts' });
  await ensureNetwork();

  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();

  return { signer, address, provider };
};

export const payWithMetaMask = async (amountInEth, recipient) => {
  if (!window.ethereum) throw new Error('MetaMask not found');
  if (!recipient || !ethers.isAddress(recipient)) {
    throw new Error('Payment recipient is not configured correctly.');
  }

  const { signer } = await connectWallet();
  const tx = await signer.sendTransaction({
    to: recipient,
    value: ethers.parseEther(String(amountInEth))
  });

  return await tx.wait();
};

export const signPurchaseAuthorization = async (message) => {
  const { signer } = await connectWallet();
  return signer.signMessage(message);
};
