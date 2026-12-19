import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Loader2, Send, Trash2, Cpu, AlertTriangle, CheckCircle } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';

/**
 * Live chat playground for a rented/purchased model.
 * The server calls Ollama; the browser never talks to Ollama directly.
 */
export const InferencePlayground = ({ model, listingId }) => {
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);

  const id = listingId || model?.id;

  useEffect(() => {
    let cancelled = false;
    const checkStatus = async () => {
      if (!id) return;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
        const res = await fetch(`${apiBase}/inference/status?listing_id=${id}`, {
          headers: { Authorization: `Bearer ${session.access_token}` }
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setStatus(data);
      } catch {
        // status is optional; inference will surface a useful error
      }
    };
    checkStatus();
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const sendMessage = async () => {
    const text = prompt.trim();
    if (!text || loading || !id) return;

    setError('');
    const userMessage = { role: 'user', content: text };
    const nextMessages = [...messages, userMessage].slice(-12);

    setMessages(nextMessages);
    setPrompt('');
    setLoading(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Please sign in again to run the model.');

      const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
      const res = await fetch(`${apiBase}/inference/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ listing_id: id, messages: nextMessages })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'The model did not respond.');

      setMessages((prev) => [...prev, { role: 'assistant', content: data.response || '(empty response)' }]);
      if (data.total_ms) {
        setStatus((prev) => ({ ...(prev || {}), lastRunMs: data.total_ms, registered: true }));
      }
    } catch (err) {
      setError(err.message);
      // Remove the optimistic user message so the conversation stays honest.
      setMessages((prev) => prev.filter((message) => message !== userMessage));
    } finally {
      setLoading(false);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  };

  const clearChat = () => {
    setMessages([]);
    setError('');
    textareaRef.current?.focus();
  };

  return (
    <div className="glass-card-static mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Cpu size={18} className="text-[#E2B340]" /> Model Playground
          </h3>
          <p className="text-xs text-[#6B7280] mt-1">
            Running <span className="text-[#94a3b8]">{model?.name || 'this model'}</span> locally through Ollama.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status && (
            <span className={`text-[11px] px-2 py-1 rounded-full border flex items-center gap-1 ${
              status.ollama
                ? 'text-[#34d399] bg-[#10b981]/10 border-[#10b981]/20'
                : 'text-[#fbbf24] bg-[#f59e0b]/10 border-[#f59e0b]/20'
            }`}>
              {status.ollama ? <CheckCircle size={11} /> : <AlertTriangle size={11} />}
              {status.ollama ? 'Ollama online' : 'Ollama offline'}
            </span>
          )}
          {messages.length > 0 && (
            <button onClick={clearChat} className="text-[#64748b] hover:text-white text-xs flex items-center gap-1 transition-colors">
              <Trash2 size={12} /> Clear
            </button>
          )}
        </div>
      </div>

      <div
        ref={scrollRef}
        className="h-72 overflow-y-auto rounded-xl border border-white/[0.06] bg-[#0C0F1A]/60 p-4 space-y-3 mb-4 custom-scrollbar"
      >
        {messages.length === 0 && !loading && (
          <div className="h-full flex flex-col items-center justify-center text-center text-[#64748b] text-sm">
            <Cpu size={28} className="text-[#E2B340]/50 mb-3" />
            <p>Ask this model anything to test it live.</p>
            <p className="text-xs mt-1">The first run may take a little longer while the model loads.</p>
          </div>
        )}

        {messages.map((message, index) => (
          <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
              message.role === 'user'
                ? 'bg-[#E2B340] text-[#0C0F1A] rounded-br-md'
                : 'bg-white/[0.05] text-[#e4e4e7] border border-white/[0.06] rounded-bl-md'
            }`}>
              {message.content}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-white/[0.05] border border-white/[0.06] rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-2 text-sm text-[#94a3b8]">
              <Loader2 size={14} className="animate-spin text-[#E2B340]" /> Generating…
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-3 p-3 rounded-xl bg-[#F87171]/10 border border-[#F87171]/20 text-[#f87171] text-sm flex items-start gap-2">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {error}
        </div>
      )}

      <div className="flex gap-2">
        <textarea
          ref={textareaRef}
          className="flex-1 bg-[#141828] border border-white/[0.1] rounded-xl p-3 text-white text-sm resize-none focus:outline-none focus:border-[#E2B340]/50"
          rows="2"
          placeholder="Ask your model something… (Enter to send, Shift+Enter for a new line)"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
        />
        <Button onClick={sendMessage} disabled={loading || !prompt.trim()} className="self-stretch px-5">
          {loading ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
        </Button>
      </div>
    </div>
  );
};
