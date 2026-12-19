import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { InferencePlayground } from '../components/marketplace/InferencePlayground';
import {
  Copy, CheckCircle, ExternalLink, Loader2, Rocket, ArrowRight, Clock,
  Download, Star, Zap, RefreshCw, KeyRound, AlertTriangle
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const MyPurchases = () => {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState('rentals');
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [ratingPurchase, setRatingPurchase] = useState(null);
  const [ratingValue, setRatingValue] = useState(5);
  const [ratingBody, setRatingBody] = useState('');
  const [isSubmittingRating, setIsSubmittingRating] = useState(false);
  const [playgroundPurchase, setPlaygroundPurchase] = useState(null);
  const [keyModal, setKeyModal] = useState({ isOpen: false, key: '', name: '', loading: false });

  const authHeaders = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session ? { Authorization: `Bearer ${session.access_token}` } : null;
  }, []);

  const fetchPurchases = useCallback(async () => {
    try {
      const headers = await authHeaders();
      if (!headers) {
        setLoading(false);
        return;
      }

      const res = await fetch(`${apiBase}/purchases/mine`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch purchases');
      setPurchases(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Fetch purchases error:', err);
      toast.error('Could not load your purchases.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    fetchPurchases();
    const interval = setInterval(fetchPurchases, 60000);
    return () => clearInterval(interval);
  }, [fetchPurchases]);

  const handleCopy = async (text) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  };

  const handleUpgrade = async () => {
    setIsUpgrading(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${apiBase}/users/upgrade-seller`, { method: 'POST', headers });
      if (!res.ok) throw new Error('Upgrade failed');

      toast.success('Successfully upgraded to Seller!');

      if (selectedPurchase) {
        const params = new URLSearchParams();
        params.set('name', selectedPurchase.listings?.name || '');
        params.set('description', selectedPurchase.listings?.description || '');
        params.set('category', selectedPurchase.listings?.category || '');
        params.set('type', selectedPurchase.listings?.type || 'model');
        params.set('version', selectedPurchase.listings?.version || '1.0.0');
        params.set('trainingDetails', selectedPurchase.listings?.training_details || '');
        params.set('supportedFramework', selectedPurchase.listings?.supported_framework || '');
        params.set('useCase', selectedPurchase.listings?.use_case || '');
        params.set('ipfsHash', selectedPurchase.listings?.model_card_url || '');
        params.set('instructionDocHash', selectedPurchase.listings?.architecture_notes || '');

        setTimeout(() => {
          window.location.href = `/seller/create?${params.toString()}`;
        }, 800);
      } else {
        setTimeout(() => window.location.reload(), 500);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsUpgrading(false);
      setShowUpgradeModal(false);
    }
  };

  const handleRentOutClick = (purchase) => {
    if (profile?.role === 'buyer') {
      setSelectedPurchase(purchase);
      setShowUpgradeModal(true);
      return;
    }

    const params = new URLSearchParams();
    params.set('name', purchase.listings?.name || '');
    params.set('description', purchase.listings?.description || '');
    params.set('category', purchase.listings?.category || '');
    params.set('type', purchase.listings?.type || 'model');
    params.set('version', purchase.listings?.version || '1.0.0');
    params.set('trainingDetails', purchase.listings?.training_details || '');
    params.set('supportedFramework', purchase.listings?.supported_framework || '');
    params.set('useCase', purchase.listings?.use_case || '');
    params.set('ipfsHash', purchase.listings?.model_card_url || '');
    params.set('instructionDocHash', purchase.listings?.architecture_notes || '');
    navigate(`/seller/create?${params.toString()}`);
  };

  const getExpiryText = (expiresAt) => {
    if (!expiresAt) return 'No expiry';
    const diff = new Date(expiresAt) - new Date();
    if (diff <= 0) return 'Expired';

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

    if (days > 0) return `${days}d ${hours}h remaining`;
    if (hours > 0) return `${hours}h remaining`;
    return 'Expiring soon';
  };

  const submitRating = async () => {
    if (!ratingPurchase || ratingValue < 1 || ratingValue > 5) return;
    setIsSubmittingRating(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${apiBase}/reviews`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purchase_id: ratingPurchase.id,
          listing_id: ratingPurchase.listing_id,
          rating: ratingValue,
          body: ratingBody
        })
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Failed to submit review');
      }

      toast.success('Review submitted successfully!');
      setShowRatingModal(false);
      setRatingPurchase(null);
      setRatingValue(5);
      setRatingBody('');
      fetchPurchases();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSubmittingRating(false);
    }
  };

  const openDownload = async (purchase) => {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${apiBase}/purchases/${purchase.id}/download`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Download unavailable');
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openDocs = async (purchase) => {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${apiBase}/purchases/${purchase.id}/docs`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Documentation unavailable');
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const regenerateKey = async (purchase) => {
    setKeyModal({ isOpen: true, key: '', name: purchase.listings?.name || 'this model', loading: true });
    try {
      const headers = await authHeaders();
      const res = await fetch(`${apiBase}/purchases/${purchase.id}/regenerate-key`, { method: 'POST', headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not regenerate the key');
      setKeyModal({ isOpen: true, key: data.rawApiKey, name: purchase.listings?.name || 'this model', loading: false });
      fetchPurchases();
    } catch (err) {
      setKeyModal({ isOpen: false, key: '', name: '', loading: false });
      toast.error(err.message);
    }
  };

  const rentals = purchases.filter((purchase) => purchase.type === 'rent' && purchase.can_run);
  const owned = purchases.filter((purchase) => purchase.type === 'buy');

  const renderPurchaseCard = (purchase) => {
    const isRental = purchase.type === 'rent';
    const canRun = Boolean(purchase.can_run);

    return (
      <motion.div
        key={purchase.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <div className="glass-card-static relative overflow-hidden group">
          <div className="absolute top-0 left-0 w-[2px] h-full bg-gradient-to-b from-[#E2B340] to-[#8B8CF8]" />

          <div className="flex flex-col md:flex-row justify-between md:items-start gap-5 pl-3">
            <div className="flex-grow">
              <div className="flex items-center gap-3 mb-2 flex-wrap">
                <h3 className="font-bold text-white text-lg tracking-tight">{purchase.listings?.name || 'Unknown Model'}</h3>
                <Badge variant={purchase.listings?.category === 'LLM' ? 'primary' : 'success'}>
                  {purchase.listings?.category || 'Model'}
                </Badge>
                {isRental && purchase.expired && <Badge variant="danger">Expired</Badge>}
              </div>

              <div className="text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
                {isRental ? (
                  <span className={`flex items-center gap-1.5 font-medium ${purchase.expired ? 'text-[#F87171]' : 'text-[#fbbf24]'}`}>
                    <Clock size={13}/> {getExpiryText(purchase.expires_at)}
                  </span>
                ) : (
                  <span className="flex items-center text-[#34d399] gap-1.5 font-medium">
                    <CheckCircle size={13}/> Owned Asset
                  </span>
                )}
                <span className="text-[#3f3f46]">·</span>
                <span className="text-[#94a3b8]">
                  {isRental ? 'Active Rental' : `Purchased on ${new Date(purchase.created_at).toLocaleDateString()}`}
                </span>
              </div>

              <div className="flex flex-wrap gap-3 mt-4">
                {isRental && purchase.expired && (
                  <button
                    onClick={() => navigate(`/checkout/${purchase.listing_id}?type=rent`)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl transition-all duration-300 cursor-pointer
                      bg-gradient-to-r from-[#E2B340]/10 to-[#F59E0B]/10
                      border border-[#E2B340]/30 text-[#F0D060] hover:text-white
                      hover:from-[#E2B340]/20 hover:to-[#F59E0B]/20 hover:border-[#E2B340]/50
                      hover:shadow-[0_0_20px_rgba(226,179,64,0.15)] active:scale-[0.97]"
                  >
                    <RefreshCw size={14} /> Renew Rental
                  </button>
                )}

                {!isRental && purchase.expired && (
                  <button
                    onClick={() => navigate(`/checkout/${purchase.listing_id}?type=buy`)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl transition-all duration-300 cursor-pointer
                      bg-gradient-to-r from-[#E2B340]/10 to-[#F59E0B]/10
                      border border-[#E2B340]/30 text-[#F0D060] hover:text-white
                      hover:from-[#E2B340]/20 hover:to-[#F59E0B]/20 hover:border-[#E2B340]/50
                      hover:shadow-[0_0_20px_rgba(226,179,64,0.15)] active:scale-[0.97]"
                  >
                    <RefreshCw size={14} /> Repurchase
                  </button>
                )}

                {canRun && (
                  <button
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl transition-all duration-300 cursor-pointer
                      bg-gradient-to-r from-[#8B8CF8]/15 to-[#E2B340]/15
                      border border-[#8B8CF8]/30 text-[#A78BFA] hover:text-white
                      hover:from-[#8B8CF8]/25 hover:to-[#E2B340]/25 hover:border-[#8B8CF8]/50
                      hover:shadow-[0_0_20px_rgba(139,140,248,0.15)] active:scale-[0.97]"
                    onClick={() => setPlaygroundPurchase(purchase)}
                  >
                    <Zap size={14} /> Run Model Live
                  </button>
                )}

                {!isRental && !purchase.expired && (
                  <>
                    <button
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl transition-all duration-300 cursor-pointer
                        bg-gradient-to-r from-[#E2B340]/10 to-[#F59E0B]/10
                        border border-[#E2B340]/30 text-[#F0D060] hover:text-white
                        hover:from-[#E2B340]/20 hover:to-[#F59E0B]/20 hover:border-[#E2B340]/50
                        hover:shadow-[0_0_20px_rgba(226,179,64,0.15)] active:scale-[0.97]"
                      onClick={() => handleRentOutClick(purchase)}
                    >
                      <Rocket size={14} /> Rent Out this Asset
                    </button>

                    <button
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl transition-all duration-300 cursor-pointer
                        bg-gradient-to-r from-[#10b981]/15 to-[#8B8CF8]/15
                        border border-[#10b981]/30 text-[#34d399] hover:text-white
                        hover:from-[#10b981]/25 hover:to-[#8B8CF8]/25 hover:border-[#10b981]/50
                        hover:shadow-[0_0_20px_rgba(16,185,129,0.15)] active:scale-[0.97]"
                      onClick={() => openDownload(purchase)}
                    >
                      <Download size={14} /> Download Model
                    </button>
                  </>
                )}

                {isRental && !purchase.expired && (!purchase.reviews || purchase.reviews.length === 0) && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2 border-[#E2B340]/30 text-[#F0D060] hover:bg-[#E2B340]/10"
                    onClick={() => {
                      setRatingPurchase(purchase);
                      setShowRatingModal(true);
                    }}
                  >
                    <Star size={14} className="text-[#fbbf24]" /> Rate this Asset
                  </Button>
                )}

                {purchase.reviews && purchase.reviews.length > 0 && (
                  <div className="text-xs text-[#94a3b8] flex items-center gap-1 px-1">
                    <CheckCircle size={12} className="text-[#E2B340]" /> You rated this {purchase.reviews[0].rating}/5
                  </div>
                )}
              </div>

              {!isRental && !purchase.expired && (
                <div className="mt-3 text-xs text-[#fbbf24] flex items-center gap-1.5">
                  <AlertTriangle size={12} /> You can run this model live as often as you like.
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 min-w-full md:min-w-[300px]">
              <div className="text-[10px] uppercase font-bold tracking-widest text-[#64748b] pl-1">API Key</div>
              <div className="flex">
                <div className="bg-[#0C0F1A] border border-white/[0.06] rounded-l-xl px-4 py-2.5 font-mono text-sm text-[#F0D060]/80 flex-grow border-r-0 truncate">
                  {purchase.key_preview || 'Generated at checkout'}
                </div>
                <button
                  onClick={() => regenerateKey(purchase)}
                  className="bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] text-[#64748b] hover:text-white px-3 py-2.5 transition-colors flex items-center justify-center cursor-pointer rounded-r-xl"
                  title="Generate a new key"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
              <p className="text-[10px] text-[#64748b] px-1">For security, the full key is only shown once. Regenerate to get a new one.</p>

              {purchase.listings?.architecture_notes && (
                <Button
                  variant="ghost"
                  className="self-end text-xs flex items-center gap-1 mt-0.5 text-[#64748b] hover:text-[#F0D060] hover:bg-[#E2B340]/10 transition-colors"
                  onClick={() => openDocs(purchase)}
                >
                  <ExternalLink size={11}/> View Docs
                </Button>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    );
  };

  if (loading) {
    return (
      <div className="h-[70vh] flex items-center justify-center">
        <Loader2 className="animate-spin text-[#E2B340]" size={40} />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full"
    >
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-6">
        <div>
          <h1 className="text-3xl font-extrabold text-white mb-2 tracking-tight">My Purchases</h1>
          <p className="text-[#94a3b8]">Run your models live, manage API keys, and download owned assets.</p>
        </div>
      </div>

      <div className="border-b border-white/[0.06] mb-8 flex gap-1">
        {[
          { id: 'rentals', label: `Active Rentals (${rentals.length})` },
          { id: 'owned', label: `Owned Models (${owned.length})` }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3.5 px-4 text-sm font-medium transition-all relative cursor-pointer ${
              activeTab === tab.id ? 'text-white' : 'text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            {tab.label}
            {activeTab === tab.id && (
              <motion.div
                layoutId="purchaseTab"
                className="absolute bottom-0 left-1 right-1 h-[2px] bg-gradient-to-r from-[#E2B340] to-[#8B8CF8] rounded-full"
                transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              />
            )}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {activeTab === 'rentals' ? (
          rentals.length > 0 ? rentals.map(renderPurchaseCard) : <div className="text-[#64748b] py-8 bg-white/[0.02] border border-dashed border-white/[0.06] rounded-2xl text-center">No active rentals found.</div>
        ) : (
          owned.length > 0 ? owned.map(renderPurchaseCard) : <div className="text-[#64748b] py-8 bg-white/[0.02] border border-dashed border-white/[0.06] rounded-2xl text-center">No owned models found.</div>
        )}
      </div>

      <Modal
        isOpen={!!playgroundPurchase}
        onClose={() => setPlaygroundPurchase(null)}
        title={`Run ${playgroundPurchase?.listings?.name || 'Model'}`}
        className="max-w-3xl"
      >
        {playgroundPurchase && (
          <InferencePlayground listingId={playgroundPurchase.listing_id} model={playgroundPurchase.listings} />
        )}
      </Modal>

      <Modal
        isOpen={keyModal.isOpen}
        onClose={() => setKeyModal({ isOpen: false, key: '', name: '', loading: false })}
        title="Your New API Key"
      >
        <div className="text-center p-2">
          <div className="w-16 h-16 rounded-full bg-[#E2B340]/15 flex items-center justify-center text-[#F0D060] mx-auto mb-5 border border-[#E2B340]/20">
            <KeyRound size={28} />
          </div>
          <h3 className="text-lg font-bold text-white mb-2">Save this key now</h3>
          <p className="text-sm text-[#94a3b8] mb-5">
            This is the only time the full key for <strong className="text-white">{keyModal.name}</strong> will be shown.
          </p>
          {keyModal.loading ? (
            <div className="py-8 flex justify-center"><Loader2 className="animate-spin text-[#E2B340]" size={28} /></div>
          ) : (
            <>
              <div className="bg-[#0C0F1A] border border-white/[0.08] rounded-xl p-4 mb-5 text-left">
                <div className="font-mono text-[#E2B340] text-sm break-all select-all">{keyModal.key}</div>
              </div>
              <Button className="w-full gap-2" onClick={() => handleCopy(keyModal.key)}>
                <Copy size={16} /> Copy API Key
              </Button>
            </>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        title="Become a Seller"
      >
        <div className="text-center p-2">
          <div className="w-16 h-16 rounded-full bg-[#E2B340]/15 flex items-center justify-center text-[#F0D060] mx-auto mb-6 border border-[#E2B340]/20">
            <Rocket size={32} />
          </div>

          <h3 className="text-xl font-bold text-white mb-3">Upgrade to Seller Account</h3>
          <div className="text-sm text-[#94a3b8] mb-8 leading-relaxed space-y-4 px-2">
            <p>You are currently registered as a buyer. To list and rent out your assets, you need to enable seller features on your account.</p>
            <p>This will give you access to the <strong className="text-white">Seller Dashboard</strong> while keeping your buyer features intact.</p>
          </div>

          <div className="flex flex-col gap-3">
            <Button className="w-full h-12 text-base font-bold gap-2" onClick={handleUpgrade} disabled={isUpgrading}>
              {isUpgrading ? (
                <><Loader2 className="animate-spin" size={18}/> Upgrading...</>
              ) : (
                <>Register as Seller & Continue <ArrowRight size={18}/></>
              )}
            </Button>
            <Button variant="ghost" className="w-full h-12 text-[#64748b] hover:text-white" onClick={() => setShowUpgradeModal(false)} disabled={isUpgrading}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        title="Rate Asset"
      >
        <div className="text-center p-2">
          <div className="w-16 h-16 rounded-full bg-[#fbbf24]/15 flex items-center justify-center text-[#fbbf24] mx-auto mb-4 border border-[#fbbf24]/20">
            <Star size={32} />
          </div>

          <h3 className="text-xl font-bold text-white mb-2">How was your experience?</h3>
          <p className="text-[#94a3b8] mb-6 text-sm">
            Please rate your experience with <strong>{ratingPurchase?.listings?.name}</strong>.
          </p>

          <div className="flex justify-center gap-2 mb-6">
            {[1, 2, 3, 4, 5].map((star) => (
              <button key={star} type="button" className="focus:outline-none" onClick={() => setRatingValue(star)}>
                <Star
                  size={32}
                  fill={star <= ratingValue ? '#fbbf24' : 'transparent'}
                  className={star <= ratingValue ? 'text-[#fbbf24]' : 'text-[#6B7280] hover:text-[#94a3b8] transition-colors'}
                />
              </button>
            ))}
          </div>

          <textarea
            className="w-full bg-[#141828] border border-white/[0.08] rounded-xl px-4 py-3 text-white text-sm mb-6 focus:outline-none focus:border-[#E2B340]/40"
            rows="3"
            placeholder="Write a brief review (optional)..."
            value={ratingBody}
            onChange={(e) => setRatingBody(e.target.value)}
          />

          <div className="flex flex-col gap-3">
            <Button className="w-full h-12 text-base font-bold" onClick={submitRating} disabled={isSubmittingRating}>
              {isSubmittingRating ? (
                <><Loader2 className="animate-spin mr-2" size={18}/> Submitting...</>
              ) : (
                'Submit Rating'
              )}
            </Button>
            <Button variant="ghost" className="w-full h-12 text-[#64748b] hover:text-white" onClick={() => setShowRatingModal(false)} disabled={isSubmittingRating}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </motion.div>
  );
};
