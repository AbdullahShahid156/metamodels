import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { CheckCircle, Loader2, Shield, ArrowRight, Plus, Minus, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import toast from 'react-hot-toast';
import { payWithMetaMask, signPurchaseAuthorization } from '../lib/web3Service';

export const Checkout = () => {
  const { id: slug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialType = searchParams.get('type') === 'buy' ? 'buy' : 'rent';

  const [type] = useState(initialType);
  const [duration, setDuration] = useState(1);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [successPurchaseId, setSuccessPurchaseId] = useState(null);
  const [recoveringKey, setRecoveringKey] = useState(false);
  const [model, setModel] = useState(null);
  const [loadingModel, setLoadingModel] = useState(true);
  const [alreadyPurchased, setAlreadyPurchased] = useState(false);
  const [checkingOwnership, setCheckingOwnership] = useState(true);
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [isOwner, setIsOwner] = useState(false);

  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

  useEffect(() => {
    const fetchModel = async () => {
      try {
        const res = await fetch(`${apiBase}/listings/${slug}`);
        if (!res.ok) throw new Error('Listing not found');
        const data = await res.json();
        setModel(data);
      } catch (err) {
        console.error(err);
        toast.error('Model not found in the database.');
        navigate('/marketplace');
      } finally {
        setLoadingModel(false);
      }
    };
    if (slug) fetchModel();
  }, [slug, navigate, apiBase]);

  useEffect(() => {
    const checkOwner = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session && model) {
          // Block sellers from buying/renting their own listing
          if (model.seller_id === session.user?.id) {
            setIsOwner(true);
            setCheckingOwnership(false);
            return;
          }
          const res = await fetch(`${apiBase}/purchases/check/${model.id}`, {
            headers: { Authorization: `Bearer ${session.access_token}` }
          });
          if (res.ok) {
            const ownership = await res.json();
            if (ownership.alreadyPurchased) {
              setAlreadyPurchased(true);
              toast.error('You already own or rent this model.', { duration: 5000 });
            }
          }
        }
      } catch (err) {
        console.error('Owner check failed', err);
      } finally {
        setCheckingOwnership(false);
      }
    };
    if (model) checkOwner();
  }, [model, apiBase]);

  const fetchQuote = useCallback(async () => {
    if (!model) return;
    setQuoteLoading(true);
    setQuoteError('');
    try {
      const params = new URLSearchParams({
        listing_id: model.id,
        type,
        ...(type === 'rent' ? { duration_days: String(duration) } : {})
      });

      const { data: { session } } = await supabase.auth.getSession();
      const headers = session ? { Authorization: `Bearer ${session.access_token}` } : {};

      const res = await fetch(`${apiBase}/crypto/quote?${params.toString()}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not calculate the price.');
      setQuote(data);
    } catch (err) {
      setQuote(null);
      setQuoteError(err.message);
    } finally {
      setQuoteLoading(false);
    }
  }, [model, type, duration, apiBase]);

  useEffect(() => {
    fetchQuote();
  }, [fetchQuote]);

  const handleMetaMaskCheckout = async () => {
    if (processing || checkingOwnership || quoteLoading) return;

    if (alreadyPurchased) {
      toast.error('You already own or rent this model.', { duration: 5000 });
      return;
    }
    if (!quote) {
      toast.error(quoteError || 'A payment quote is not available yet.');
      return;
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      toast.error('Please sign in before checking out.');
      navigate('/auth?mode=login');
      return;
    }

    const recipient = quote.recipient || import.meta.env.VITE_ADMIN_WALLET_ADDRESS;
    if (!recipient) {
      toast.error('Payment recipient is not configured. Contact the site admin.');
      return;
    }

    setProcessing(true);
    try {
      const receipt = await payWithMetaMask(quote.amountEth, recipient);
      const txHash = receipt.hash || receipt.transactionHash;

      const message = quote.authorizationTemplate.replace('{{TX_HASH}}', String(txHash).toLowerCase());
      const signature = await signPurchaseAuthorization(message);

      const res = await fetch(`${apiBase}/crypto/verify-crypto`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          listing_id: model.id,
          type,
          duration_days: type === 'rent' ? duration : null,
          tx_hash: txHash,
          signature,
          quote_token: quote.quoteToken
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to finalize purchase');

      let rawKey = data.rawApiKey || '';
      const purchaseId = data.purchase?.id || null;

      // Defensive fallback: even if an older/hosted API response omits the
      // raw key, mint one immediately so the success popup is never blank.
      if (!rawKey && purchaseId) {
        try {
          const keyRes = await fetch(`${apiBase}/purchases/${purchaseId}/regenerate-key`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${session.access_token}` }
          });
          const keyData = await keyRes.json();
          if (keyRes.ok && keyData.rawApiKey) rawKey = keyData.rawApiKey;
        } catch (keyErr) {
          console.error('API key recovery failed', keyErr);
        }
      }

      setApiKey(rawKey);
      setSuccessPurchaseId(purchaseId);
      setSuccess(true);
      setAlreadyPurchased(true);
      toast.success('Transaction verified and purchase successful!');
    } catch (err) {
      console.error(err);
      if (err.message?.includes('already pending')) {
        toast.error('Please check MetaMask; a request is already open.');
      } else {
        toast.error(err.message || 'Payment failed');
      }
    } finally {
      setProcessing(false);
    }
  };

  const finishCheckout = () => {
    navigate('/purchases');
  };

  const recoverApiKey = async () => {
    if (!successPurchaseId) {
      toast.error('Open My Purchases and use the refresh button next to API Key.');
      return;
    }
    setRecoveringKey(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Please sign in again.');
      const res = await fetch(`${apiBase}/purchases/${successPurchaseId}/regenerate-key`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate an API key.');
      setApiKey(data.rawApiKey || '');
      toast.success('New API key generated. Save it now.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRecoveringKey(false);
    }
  };

  if (loadingModel) return <div className="h-[70vh] flex items-center justify-center"><Loader2 className="animate-spin text-[#E2B340]" size={40} /></div>;
  if (!model) return null;

  if (isOwner) {
    return (
      <div className="h-[70vh] flex items-center justify-center">
        <div className="glass-card-static p-8 text-center max-w-md">
          <div className="mx-auto w-16 h-16 rounded-full bg-[#F87171]/10 flex items-center justify-center text-[#f87171] mb-6"><AlertTriangle size={32} /></div>
          <h3 className="text-xl font-bold text-white mb-3">Cannot purchase your own listing</h3>
          <p className="text-[#94a3b8] mb-6">You listed this model yourself, so you cannot buy or rent it. Browse other models in the marketplace.</p>
          <Button onClick={() => navigate('/marketplace')} className="w-full">Go to Marketplace</Button>
        </div>
      </div>
    );
  }

  const displayTotal = quote?.totalUsd ?? (type === 'rent' ? Number(model.rent_price) * duration : Number(model.buy_price));

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="max-w-3xl mx-auto px-4 py-12 w-full">
      <h1 className="text-3xl font-extrabold text-white mb-2 tracking-tight">Checkout</h1>
      <p className="text-[#94a3b8] mb-8">Complete your order to unlock the model and get an API key.</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-5">
          <div className="glass-card-static">
            <h3 className="text-base font-bold text-white mb-5">Order Summary</h3>
            <div className="space-y-3 border-b border-white/[0.04] pb-5 mb-5">
              <div className="flex justify-between items-center text-sm">
                <span className="text-[#94a3b8]">Model</span>
                <span className="text-white font-medium">{model.name}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-[#94a3b8]">Purchase Type</span>
                <span className="text-[#F0D060] font-semibold capitalize bg-[#E2B340]/10 border border-[#E2B340]/20 px-2.5 py-0.5 rounded-full text-xs">{type}</span>
              </div>
              {type === 'rent' && (
                <div className="flex justify-between items-center text-sm pt-1">
                  <span className="text-[#94a3b8]">Duration (Days)</span>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => setDuration(Math.max(1, (Number(duration) || 1) - 1))} className="w-7 h-7 flex items-center justify-center rounded-md bg-white/[0.04] border border-white/[0.08] text-[#94a3b8] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"><Minus size={14} /></button>
                    <input type="number" min="1" max="365" value={duration} onChange={(e) => setDuration(Math.min(365, Math.max(1, parseInt(e.target.value) || 1)))} className="bg-[#141828] border border-white/[0.08] rounded-md px-2 py-1 text-white text-sm text-center w-14 focus:outline-none" />
                    <button onClick={() => setDuration(Math.min(365, (Number(duration) || 1) + 1))} className="w-7 h-7 flex items-center justify-center rounded-md bg-white/[0.04] border border-white/[0.08] text-[#94a3b8] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"><Plus size={14} /></button>
                  </div>
                </div>
              )}
              <div className="flex justify-between items-center text-xs text-[#94a3b8] pt-2">
                <span>Platform Fee ({type === 'rent' ? '15%' : '5%'})</span>
                <span>{quoteLoading ? '…' : `$${(quote?.feeUsd ?? 0).toFixed(2)}`}</span>
              </div>
              <div className="flex justify-between items-center text-xs text-[#94a3b8]">
                <span>ETH / USD</span>
                <span>{quote ? `1 ETH = $${quote.ethUsd.toLocaleString()}` : '—'}</span>
              </div>
            </div>

            <div className="flex justify-between items-center pt-4 border-t border-white/[0.1]">
              <span className="text-lg font-bold text-white">Total Payment</span>
              <div className="text-right">
                <div className="text-2xl font-extrabold gradient-text">
                  {quoteLoading ? '…' : `$${displayTotal.toFixed(2)}`}
                </div>
                {quote && <div className="text-xs text-[#94a3b8]">{quote.amountEth} ETH</div>}
              </div>
            </div>
          </div>

          <div className="hidden md:block">
            <div className="glass-card-static">
              <h3 className="font-semibold text-white mb-4">What happens next?</h3>
              <ul className="space-y-4 text-sm text-[#94a3b8] pt-1">
                <li className="flex gap-3">
                  <CheckCircle size={16} className="text-[#E2B340] flex-shrink-0 mt-0.5"/>
                  A secure API key is generated and shown once after payment.
                </li>
                <li className="flex gap-3">
                  <CheckCircle size={16} className="text-[#E2B340] flex-shrink-0 mt-0.5"/>
                  You can run the model live from “My Purchases”.
                </li>
                {type === 'rent' && (
                  <li className="flex gap-3">
                    <CheckCircle size={16} className="text-[#E2B340] flex-shrink-0 mt-0.5"/>
                    Your access expires automatically after {duration} days.
                  </li>
                )}
              </ul>
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="glass-card-static">
            <h3 className="text-base font-bold text-white mb-5">Payment Method</h3>
            <div className="p-4 border border-white/[0.06] rounded-xl bg-white/[0.02] text-center mb-5 text-[#94a3b8] text-sm flex items-center justify-center gap-2">
              <Shield size={14} className="text-[#E2B340]" /> Sepolia testnet · MetaMask
            </div>

            {quoteError && (
              <div className="mb-4 p-3 rounded-xl bg-[#F87171]/10 border border-[#F87171]/20 text-[#f87171] text-sm flex items-start gap-2">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {quoteError}
              </div>
            )}

            <Button
              className="w-full py-3.5 h-auto text-base group bg-gradient-to-r from-orange-500 to-yellow-500 disabled:opacity-60"
              onClick={handleMetaMaskCheckout}
              disabled={processing || checkingOwnership || alreadyPurchased || quoteLoading || !quote}
            >
              {checkingOwnership
                ? <span className="flex items-center gap-2 justify-center"><Loader2 className="animate-spin" size={18}/> Checking Ownership...</span>
                : alreadyPurchased
                  ? <span>You Already Own This Model</span>
                  : processing
                    ? <span className="flex items-center gap-2 justify-center"><Loader2 className="animate-spin" size={18}/> Processing Web3...</span>
                    : <span className="flex items-center justify-center gap-2">Pay with MetaMask <ArrowRight size={16} /></span>}
            </Button>
          </div>
        </div>
      </div>

      <Modal isOpen={success} onClose={finishCheckout} title="Order Successful!">
        <div className="text-center pb-4">
          <div className="mx-auto w-16 h-16 bg-[#10b981]/15 rounded-full flex items-center justify-center text-[#34d399] border border-[#10b981]/20 mb-6"><CheckCircle size={32} /></div>
          <p className="text-[#e4e4e7] mb-2 font-medium">
            {apiKey
              ? <>Your API key for <span className="font-bold text-white">{model.name}</span> is ready.</>
              : <>Your purchase for <span className="font-bold text-white">{model.name}</span> is complete.</>}
          </p>
          {apiKey && (
            <p className="text-xs text-[#fbbf24] mb-4">Save it now — it will not be shown again. You can regenerate it later from My Purchases.</p>
          )}
          <div className="bg-[#0C0F1A] border border-white/[0.06] p-4 rounded-xl mb-6 text-left">
            <span className="text-[10px] text-[#94a3b8] uppercase tracking-widest font-bold mb-2 block">Secret API Key</span>
            {apiKey ? (
              <div className="font-mono text-[#E2B340] text-sm break-all select-all">{apiKey}</div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-[#94a3b8]">
                  The purchase succeeded, but the key was not returned by the server. Generate it now — it is shown only once.
                </p>
                <Button
                  type="button"
                  className="w-full"
                  onClick={recoverApiKey}
                  disabled={recoveringKey}
                >
                  {recoveringKey ? <span className="flex items-center justify-center gap-2"><Loader2 className="animate-spin" size={16} /> Generating…</span> : 'Generate API Key'}
                </Button>
              </div>
            )}
          </div>
          <Button onClick={finishCheckout} className="w-full">Go to My Purchases</Button>
        </div>
      </Modal>
    </motion.div>
  );
};
