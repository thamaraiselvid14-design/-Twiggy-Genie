import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Plus,
  Send,
  Loader2,
  AlertCircle,
  RotateCcw,
  Wrench,
  Star,
  Clock,
  ShieldCheck,
  MessageSquare,
  ShoppingCart,
  X,
} from 'lucide-react';
import { apiRequest, streamAgentChat } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { useEnglishVoice } from '../../hooks/useEnglishVoice.js';
import CustomerLayout from '../../components/CustomerLayout.jsx';
import SidePanel, { TOOL_FRIENDLY_LABELS } from '../../components/SidePanel.jsx';
import VoiceControls from '../../components/VoiceControls.jsx';

const STARTER_PROMPTS = [
  'Find vegetarian restaurants under ₹500',
  'Show me the menu for R001',
  'Add one safe veg dish to my cart',
  'Make it less spicy',
  'Preview my order',
];

function InlineToolCards({ toolCalls, onQuickPrompt }) {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0) return null;
  const searchEntries = toolCalls.filter(
    (t) => t.name === 'search_restaurants' && !t.is_error && Array.isArray(t.result?.restaurants)
  );
  const menuEntries = toolCalls.filter(
    (t) => t.name === 'get_menu' && !t.is_error && Array.isArray(t.result?.dishes)
  );

  return (
    <div className="mt-2.5 space-y-2">
      {searchEntries.map((entry, idx) => (
        <div key={`sr-${idx}`} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {entry.result.restaurants.slice(0, 4).map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-stone-200 bg-brand-cream/70 p-2.5 text-xs space-y-1"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-brand-ink truncate">{r.name}</div>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 shrink-0">
                  <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" /> {r.rating}
                </span>
              </div>
              <div className="text-[11px] text-brand-muted flex items-center gap-2">
                <span>{r.cuisine}</span>
                <span className="inline-flex items-center gap-0.5">
                  <Clock className="h-3 w-3" /> {r.estimated_eta_minutes}m
                </span>
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => onQuickPrompt(`Show me the menu for ${r.id}`)}
                  className="text-[10px] font-semibold text-brand-orange hover:underline"
                >
                  Ask Genie for menu
                </button>
                <span className="text-stone-300">·</span>
                <Link
                  to={`/restaurants/${r.id}`}
                  className="text-[10px] font-medium text-brand-muted hover:text-brand-ink"
                >
                  Open page
                </Link>
              </div>
            </div>
          ))}
        </div>
      ))}

      {menuEntries.map((entry, idx) => (
        <div key={`mn-${idx}`} className="space-y-1.5">
          <div className="text-[11px] font-semibold text-brand-muted">
            Menu preview from {entry.result.restaurant?.name} ({entry.result.dishes.length} dishes):
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {entry.result.dishes.slice(0, 6).map((d) => (
              <div
                key={d.id}
                className="rounded-lg border border-stone-200 bg-brand-cream/50 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-brand-ink truncate">{d.name}</div>
                  <div className="text-[10px] text-brand-muted">
                    ₹{d.price} · Spice {d.spice_level}/5 · {d.is_safe_for_user ? 'Safe' : 'Blocked'}
                  </div>
                </div>
                {d.is_safe_for_user && (
                  <button
                    type="button"
                    onClick={() => onQuickPrompt(`Add 1 of ${d.id} (${d.name}) to my cart`)}
                    className="shrink-0 rounded-md bg-brand-orange text-white text-[10px] font-semibold px-2 py-1"
                  >
                    Add
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function GeniePage() {
  const navigate = useNavigate();
  const { token, profile, allergens } = useAuth();
  const { cart, modifyCart, refreshCart } = useCart();
  const { pushToast } = useToast();
  const { voiceMuted, languageCode, currentLanguage, autoDetectSpokenLanguage } = useLanguage();

  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [activeRestaurantId, setActiveRestaurantId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [pendingPreview, setPendingPreview] = useState(null);
  const [toolActivity, setToolActivity] = useState([]);
  const [latestMetrics, setLatestMetrics] = useState(null);

  const [input, setInput] = useState('');
  const [inputMode, setInputMode] = useState('text'); // text | voice
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamStatus, setStreamStatus] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState('');

  const [showMobileChats, setShowMobileChats] = useState(false);
  const [showMobilePanel, setShowMobilePanel] = useState(false);

  const chatEndRef = useRef(null);

  // Real Web Speech API hook — asks for mic permission ONLY when Mic/Voice ON is tapped.
  const voice = useEnglishVoice({
    voiceLang: currentLanguage?.bcp47 || 'en-IN',
    muted: voiceMuted,
    hasPendingPreview: Boolean(pendingPreview),
    onFinalTranscript: (transcript) => {
      setInput(transcript);
    },
  });

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamStatus]);

  const loadConversation = async (convId) => {
    const detail = await apiRequest(`/api/agent/conversations/${convId}`, { token });
    setActiveConvId(detail.id);
    setActiveRestaurantId(detail.active_restaurant_id || null);
    setMessages(detail.messages || []);
    setPendingPreview(detail.pending_preview || null);

    const savedTools = [];
    for (const m of detail.messages || []) {
      for (const t of m.tool_calls || []) {
        savedTools.push(t);
      }
    }
    setToolActivity(savedTools);

    try {
      const mRes = await apiRequest(`/api/agent/conversations/${convId}/metrics`, { token });
      const arr = mRes.metrics || [];
      setLatestMetrics(arr.length > 0 ? arr[arr.length - 1] : null);
    } catch {
      setLatestMetrics(null);
    }
  };

  const createConversation = async () => {
    const created = await apiRequest('/api/agent/conversations', {
      method: 'POST',
      token,
      body: { title: 'Genie Order Chat' },
    });
    setConversations((prev) => [created, ...prev]);
    setActiveConvId(created.id);
    setActiveRestaurantId(null);
    setMessages([]);
    setPendingPreview(null);
    setToolActivity([]);
    setLatestMetrics(null);
    setError('');
    setShowMobileChats(false);
    return created.id;
  };

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest('/api/agent/conversations', { token })
      .then(async (res) => {
        if (!active) return;
        const list = res.conversations || [];
        setConversations(list);
        if (list.length > 0) {
          await loadConversation(list[0].id);
        } else {
          await createConversation();
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleUpdateQty = async (dishId, nextQty) => {
    setBusyAction(true);
    setError('');
    try {
      await modifyCart(dishId, Math.max(0, nextQty), 'set');
      setPendingPreview(null);
    } catch (err) {
      setError(err.message);
      pushToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handlePreviewOrder = async () => {
    setBusyAction(true);
    setError('');
    try {
      const preview = await apiRequest('/api/orders/preview', { method: 'POST', token });
      setPendingPreview(preview);
      setToolActivity((prev) => [
        ...prev,
        { name: 'preview_order', args: {}, is_error: false, result: preview, status: 'REST' },
      ]);
      pushToast('Preview ready. Please confirm to place your order.', 'info');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmAndPlace = async (confirmHighValue) => {
    if (!pendingPreview) return;
    setBusyAction(true);
    setError('');
    try {
      const cid = pendingPreview.confirmation_id;
      if (activeConvId) {
        await apiRequest(`/api/agent/conversations/${activeConvId}/confirm`, {
          method: 'POST',
          token,
          body: { confirm_high_value: Boolean(confirmHighValue) },
        });
      } else {
        await apiRequest(`/api/orders/confirmations/${cid}/approve`, { method: 'POST', token });
        if (confirmHighValue) {
          await apiRequest(`/api/orders/confirmations/${cid}/confirm-high-value`, {
            method: 'POST',
            token,
            body: { confirmed_total: pendingPreview.total },
          });
        }
      }
      const order = await apiRequest('/api/orders', {
        method: 'POST',
        token,
        body: { confirmation_id: cid },
      });
      setPendingPreview(null);
      await refreshCart();
      setMessages((prev) => [
        ...prev,
        {
          id: `ok-${Date.now()}`,
          role: 'assistant',
          content: `Order ${order.id} placed successfully for ₹${order.total}. Estimated delivery: ${order.eta_minutes} minutes.`,
          tool_calls: [],
        },
      ]);
      pushToast(`Order ${order.id} placed!`, 'success');
      navigate('/orders');
    } catch (err) {
      setError(err.message);
      pushToast(err.message, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelPreview = async () => {
    setPendingPreview(null);
    if (activeConvId) {
      try {
        await apiRequest(`/api/agent/conversations/${activeConvId}/cancel-preview`, {
          method: 'POST',
          token,
        });
      } catch {
        // Ignore clear error
      }
    }
  };

  const sendMessage = async (textOverride) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;
    setInput('');
    setError('');
    setLastFailedPrompt('');
    voice.clearTranscript();

    let convId = activeConvId;
    if (!convId) {
      convId = await createConversation();
    }

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;
    const turnTools = [];

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: text, tool_calls: [] },
      { id: assistantMsgId, role: 'assistant', content: '', tool_calls: [] },
    ]);

    setStreaming(true);
    setStreamStatus('Connecting to authenticated /mcp server…');
    voice.stopSpeaking();

    try {
      await streamAgentChat(
        convId,
        text,
        token,
        (event, data) => {
        if (event === 'status') {
          setStreamStatus(
            data.stage === 'connecting_mcp' ? 'Connecting to /mcp…' : 'Genie is thinking…'
          );
        } else if (event === 'tool_call') {
          setStreamStatus(`${TOOL_FRIENDLY_LABELS[data.name] || `Running ${data.name}`}…`);
          setToolActivity((prev) => [...prev, { name: data.name, args: data.args, status: 'RUN' }]);
        } else if (event === 'tool_result') {
          turnTools.push(data);
          setToolActivity((prev) => {
            const copy = [...prev];
            for (let i = copy.length - 1; i >= 0; i--) {
              if (copy[i].name === data.name && copy[i].status === 'RUN') {
                copy[i] = data;
                return copy;
              }
            }
            copy.push(data);
            return copy;
          });
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, tool_calls: [...turnTools] } : m
            )
          );
          if (data.name === 'add_to_cart' || data.name === 'view_cart') refreshCart();
          if (data.name === 'add_to_cart' && !data.is_error) setPendingPreview(null);
          if (data.name === 'preview_order' && !data.is_error) {
            setStreamStatus('Waiting for your confirmation…');
          }
          if (data.name === 'place_order' && !data.is_error) {
            setPendingPreview(null);
            refreshCart();
            pushToast(`Order ${data.result?.id || ''} placed!`, 'success');
          }
        } else if (event === 'preview') {
          setPendingPreview(data);
        } else if (event === 'text_delta') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: (m.content || '') + data.text } : m
            )
          );
        } else if (event === 'error') {
          setError(data.message || 'Genie encountered an error.');
          setLastFailedPrompt(text);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: data.message || 'Request failed.' } : m
            )
          );
          if (data.metrics) setLatestMetrics(data.metrics);
        } else if (event === 'done') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, content: data.reply || m.content, tool_calls: [...turnTools] }
                : m
            )
          );
          if (data.active_restaurant_id) setActiveRestaurantId(data.active_restaurant_id);
          if (data.pending_preview) setPendingPreview(data.pending_preview);
          if (data.metrics) setLatestMetrics(data.metrics);
          if (data.reply) voice.speak(data.reply);
        }
      },
      { language: languageCode, autoDetectLanguage: autoDetectSpokenLanguage }
      );
    } catch (err) {
      setError(err.message);
      setLastFailedPrompt(text);
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMsgId ? { ...m, content: err.message } : m))
      );
    } finally {
      setStreaming(false);
      setStreamStatus('');
      refreshCart();
    }
  };

  const convListContent = (
    <div className="h-full flex flex-col bg-brand-dark text-white">
      <div className="p-3.5 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-display font-bold text-sm">
          <Sparkles className="h-4 w-4 text-brand-amber" />
          Conversations
        </div>
        <button
          type="button"
          onClick={() => setShowMobileChats(false)}
          className="xl:hidden p-1 rounded text-stone-400 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={createConversation}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-orange hover:bg-[#e85c10] text-white text-xs font-semibold py-2.5 transition"
        >
          <Plus className="h-3.5 w-3.5" /> New Chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 space-y-1">
        {conversations.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              loadConversation(c.id);
              setShowMobileChats(false);
            }}
            className={`w-full text-left px-3 py-2.5 rounded-xl text-xs transition ${
              c.id === activeConvId
                ? 'bg-brand-dark-soft border border-brand-amber/40 text-white font-semibold'
                : 'text-stone-300 hover:bg-white/5'
            }`}
          >
            <div className="truncate">{c.title || 'Genie Order Chat'}</div>
            {c.active_restaurant_id && (
              <div className="text-[10px] text-brand-amber mt-0.5">
                Active: {c.active_restaurant_id}
              </div>
            )}
          </button>
        ))}
      </div>

      <div className="p-3 border-t border-white/10 text-[10px] text-stone-400 space-y-1">
        <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
          <ShieldCheck className="h-3.5 w-3.5" />
          Exact 8 MCP tools active
        </div>
        <div>Orders always require explicit confirmation.</div>
      </div>
    </div>
  );

  return (
    <CustomerLayout fullWidth>
      <div className="h-[calc(100vh-3.5rem)] lg:h-screen flex overflow-hidden relative">
        {/* Dark Conversations Rail (xl+) */}
        <div className="hidden xl:block w-60 shrink-0 border-r border-white/10">
          {convListContent}
        </div>

        {/* Mobile Conversations Drawer */}
        {showMobileChats && (
          <div className="fixed inset-0 z-50 xl:hidden flex">
            <div className="fixed inset-0 bg-black/50" onClick={() => setShowMobileChats(false)} />
            <div className="relative w-64 max-w-[82vw] h-full">{convListContent}</div>
          </div>
        )}

        {/* Center AI Studio */}
        <div className="flex-1 min-w-0 flex flex-col bg-brand-cream overflow-hidden">
          {/* Futuristic dark studio header */}
          <div className="shrink-0 bg-brand-dark text-white px-4 py-3 flex items-center justify-between gap-3 border-b border-white/10">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setShowMobileChats(true)}
                className="xl:hidden p-1.5 rounded-lg bg-white/10 hover:bg-white/15"
                title="Conversations"
              >
                <MessageSquare className="h-4 w-4" />
              </button>
              <div className="h-9 w-9 rounded-full bg-gradient-to-br from-ai-purple to-brand-orange flex items-center justify-center shrink-0 ai-orb-glow">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="font-display font-bold text-sm flex items-center gap-2 truncate">
                  AI Genie Studio
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-ai-purple/20 border border-ai-border text-ai-glow">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    /mcp live
                  </span>
                </div>
                <div className="text-[11px] text-stone-300 truncate">
                  {profile?.city} · {profile?.diet?.toUpperCase()}
                  {allergens.length > 0 ? ` · Avoiding ${allergens.join(', ')}` : ''}
                  {activeRestaurantId ? ` · Restaurant ${activeRestaurantId}` : ''}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowMobilePanel(true)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg bg-brand-orange text-white text-xs font-semibold px-3 py-1.5 shrink-0"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              {cart?.item_count || 0}
            </button>
          </div>

          {error && (
            <div className="mx-4 mt-3 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="flex-1">{error}</span>
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => sendMessage(lastFailedPrompt)}
                  className="inline-flex items-center gap-1 font-bold underline shrink-0"
                >
                  <RotateCcw className="h-3 w-3" /> Retry
                </button>
              )}
            </div>
          )}

          {/* Chat Canvas */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {messages.length === 0 && (
              <div className="max-w-xl mx-auto my-8 text-center space-y-5">
                <div className="h-14 w-14 rounded-2xl bg-brand-dark text-brand-amber flex items-center justify-center mx-auto shadow-card">
                  <Sparkles className="h-7 w-7" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-extrabold text-brand-ink">
                    Order safely with your AI Genie
                  </h2>
                  <p className="text-sm text-brand-muted mt-1 leading-relaxed">
                    Genie executes real MCP tools over Streamable HTTP against PostgreSQL. Every
                    diet rule, allergen check, and order confirmation is enforced on the server.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {STARTER_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => sendMessage(p)}
                      className="rounded-full border border-stone-200 bg-white hover:border-brand-orange hover:text-brand-orange px-4 py-2 text-xs font-medium text-brand-ink shadow-sm transition"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role !== 'user' && (
                  <div className="h-7 w-7 rounded-full bg-gradient-to-br from-ai-purple to-brand-dark text-ai-glow flex items-center justify-center shrink-0 mt-0.5 border border-ai-border">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                    m.role === 'user'
                      ? 'bg-brand-orange text-white rounded-br-sm'
                      : 'bg-white border border-stone-200 ai-bubble-accent text-brand-ink rounded-bl-sm'
                  }`}
                >
                  <div className="whitespace-pre-wrap">
                    {m.content || (streaming ? 'Thinking…' : '')}
                  </div>
                  {m.role !== 'user' && (
                    <>
                      <InlineToolCards toolCalls={m.tool_calls} onQuickPrompt={sendMessage} />
                      {m.tool_calls && m.tool_calls.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-stone-100 flex flex-wrap gap-1">
                          {m.tool_calls.map((tc, i) => (
                            <span
                              key={i}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono ${
                                tc.is_error
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-stone-100 text-stone-600'
                              }`}
                            >
                              <Wrench className="h-2.5 w-2.5" />
                              {tc.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}

            {streamStatus && (
              <div className="flex items-center gap-2.5 pl-9">
                <div className="inline-flex items-center gap-2 rounded-full bg-brand-dark text-white px-3.5 py-1.5 text-xs shadow-sm">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-amber" />
                  <span>{streamStatus}</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Voice & Multilingual Controls + Text Input Dock */}
          <div className="shrink-0 p-3 sm:p-4 bg-white border-t border-stone-200 space-y-2.5">
            <VoiceControls
              mode={inputMode}
              onModeChange={setInputMode}
              voice={voice}
              isBusy={streaming}
              hasPendingPreview={Boolean(pendingPreview)}
              onSendTranscript={(text) => sendMessage(text)}
            />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex items-center gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  inputMode === 'voice'
                    ? 'Speak above or type your order message…'
                    : 'Ask Genie (e.g., Find vegetarian food in Chennai under ₹500)…'
                }
                disabled={streaming}
                className="flex-1 rounded-xl border border-stone-300 bg-brand-cream/40 px-4 py-2.5 text-sm focus:border-brand-orange focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="inline-flex items-center justify-center rounded-xl bg-brand-orange hover:bg-[#e85c10] disabled:bg-orange-300 text-white px-4 py-2.5 transition shadow-sm"
              >
                {streaming ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Persistent Right Panel (Desktop lg+) */}
        <div className="hidden lg:block w-[340px] shrink-0 border-l border-stone-200">
          <SidePanel
            cart={cart}
            pendingPreview={pendingPreview}
            toolActivity={toolActivity}
            latestMetrics={latestMetrics}
            busyAction={busyAction}
            onUpdateQty={handleUpdateQty}
            onPreviewOrder={handlePreviewOrder}
            onConfirmAndPlace={handleConfirmAndPlace}
            onCancelPreview={handleCancelPreview}
          />
        </div>

        {/* Mobile Right Panel Drawer */}
        {showMobilePanel && (
          <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
            <div className="fixed inset-0 bg-black/50" onClick={() => setShowMobilePanel(false)} />
            <div className="relative w-[340px] max-w-[90vw] h-full flex flex-col bg-white">
              <div className="p-3 border-b border-stone-200 flex items-center justify-between">
                <span className="font-display font-bold text-sm">Cart &amp; MCP Tools</span>
                <button
                  type="button"
                  onClick={() => setShowMobilePanel(false)}
                  className="p-1 rounded-lg hover:bg-stone-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <SidePanel
                  cart={cart}
                  pendingPreview={pendingPreview}
                  toolActivity={toolActivity}
                  latestMetrics={latestMetrics}
                  busyAction={busyAction}
                  onUpdateQty={handleUpdateQty}
                  onPreviewOrder={handlePreviewOrder}
                  onConfirmAndPlace={handleConfirmAndPlace}
                  onCancelPreview={handleCancelPreview}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
