import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Mic,
  Send,
  Loader2,
  ShoppingBag,
  Package,
  ArrowRight,
  AlertCircle,
  Wrench,
  Clock,
  Star,
  Maximize2,
  CheckCircle2,
  ShieldAlert,
  RotateCcw,
  Utensils,
} from 'lucide-react';
import { apiRequest, streamAgentChat } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { useEnglishVoice } from '../../hooks/useEnglishVoice.js';
import CustomerLayout from '../../components/CustomerLayout.jsx';
import RestaurantCard from '../../components/RestaurantCard.jsx';
import LanguageSelector from '../../components/LanguageSelector.jsx';
import VoiceControls from '../../components/VoiceControls.jsx';
import VoiceToggle from '../../components/VoiceToggle.jsx';
import { TOOL_FRIENDLY_LABELS } from '../../components/SidePanel.jsx';
import { getCuisineImage } from '../../utils/foodMedia.js';

const SUGGESTED_PROMPTS = [
  'Find vegetarian food',
  'Find food under ₹500',
  'Find restaurants near me',
  'Suggest healthy meals',
  'Find Jain food',
  'Recommend something spicy',
];

export default function DashboardPage() {
  const navigate = useNavigate();
  const { token, profile, allergens } = useAuth();
  const { cart, refreshCart } = useCart();
  const { pushToast } = useToast();
  const { voiceMuted, languageCode, currentLanguage, autoDetectSpokenLanguage } = useLanguage();

  // Discovery data (real PostgreSQL)
  const [restaurants, setRestaurants] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Inline AI Genie text + voice chat state
  const [prompt, setPrompt] = useState('');
  const [inputMode, setInputMode] = useState('text'); // text | voice
  const [showVoiceBar, setShowVoiceBar] = useState(false);
  const [convId, setConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [pendingPreview, setPendingPreview] = useState(null);
  const [hvChecked, setHvChecked] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [streamStatus, setStreamStatus] = useState('');
  const [chatError, setChatError] = useState('');
  const [lastFailed, setLastFailed] = useState('');
  const [busyConfirm, setBusyConfirm] = useState(false);

  const threadEndRef = useRef(null);

  // Real Web Speech API hook — requests mic permission strictly on tap, OFF by default.
  const voice = useEnglishVoice({
    voiceLang: currentLanguage?.bcp47 || 'en-IN',
    muted: voiceMuted,
    hasPendingPreview: Boolean(pendingPreview),
    onFinalTranscript: (transcript) => {
      setPrompt(transcript);
      setShowVoiceBar(true);
    },
  });

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, streamStatus]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('twiggy_genie_recent_restaurants') || '[]');
      if (Array.isArray(saved)) setRecentlyViewed(saved.slice(0, 4));
    } catch {
      setRecentlyViewed([]);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      apiRequest('/api/restaurants?open_only=true', { token }),
      apiRequest('/api/orders', { token }),
    ])
      .then(([restRes, ordRes]) => {
        if (!active) return;
        setRestaurants(restRes.restaurants || []);
        setRecentOrders((ordRes.orders || []).slice(0, 3));
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const ensureConversation = async () => {
    if (convId) return convId;
    const created = await apiRequest('/api/agent/conversations', {
      method: 'POST',
      token,
      body: { title: 'Home Genie Chat' },
    });
    setConvId(created.id);
    return created.id;
  };

  const sendGenieMessage = async (textOverride) => {
    const text = (textOverride ?? prompt).trim();
    if (!text || streaming) return;
    setPrompt('');
    setChatError('');
    setLastFailed('');
    voice.clearTranscript();

    const uId = `u-${Date.now()}`;
    const aId = `a-${Date.now()}`;
    const turnTools = [];

    setMessages((prev) => [
      ...prev,
      { id: uId, role: 'user', content: text, tool_calls: [] },
      { id: aId, role: 'assistant', content: '', tool_calls: [] },
    ]);

    setStreaming(true);
    setStreamStatus('Connecting to authenticated /mcp…');
    voice.stopSpeaking();

    try {
      const id = await ensureConversation();
      await streamAgentChat(
        id,
        text,
        token,
        (event, data) => {
        if (event === 'status') {
          setStreamStatus(data.stage === 'connecting_mcp' ? 'Connecting to /mcp…' : 'Thinking…');
        } else if (event === 'tool_call') {
          setStreamStatus(`${TOOL_FRIENDLY_LABELS[data.name] || data.name}…`);
        } else if (event === 'tool_result') {
          turnTools.push(data);
          setMessages((prev) =>
            prev.map((m) => (m.id === aId ? { ...m, tool_calls: [...turnTools] } : m))
          );
          if (data.name === 'add_to_cart' || data.name === 'view_cart') refreshCart();
          if (data.name === 'add_to_cart' && !data.is_error) {
            setPendingPreview(null);
            setHvChecked(false);
          }
          if (data.name === 'place_order' && !data.is_error) {
            setPendingPreview(null);
            refreshCart();
            pushToast(`Order ${data.result?.id || ''} placed!`, 'success');
          }
        } else if (event === 'preview') {
          setPendingPreview(data);
          setHvChecked(false);
        } else if (event === 'text_delta') {
          setMessages((prev) =>
            prev.map((m) => (m.id === aId ? { ...m, content: (m.content || '') + data.text } : m))
          );
        } else if (event === 'error') {
          setChatError(data.message || 'Genie encountered an error.');
          setLastFailed(text);
          setMessages((prev) =>
            prev.map((m) => (m.id === aId ? { ...m, content: data.message || 'Request failed.' } : m))
          );
        } else if (event === 'done') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === aId ? { ...m, content: data.reply || m.content, tool_calls: [...turnTools] } : m
            )
          );
          if (data.pending_preview) {
            setPendingPreview(data.pending_preview);
            setHvChecked(false);
          }
          if (data.reply) voice.speak(data.reply);
        }
      },
      { language: languageCode, autoDetectLanguage: autoDetectSpokenLanguage }
      );
    } catch (err) {
      setChatError(err.message);
      setLastFailed(text);
      setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, content: err.message } : m)));
    } finally {
      setStreaming(false);
      setStreamStatus('');
      refreshCart();
    }
  };

  const handleConfirmOrder = async () => {
    if (!pendingPreview) return;
    setBusyConfirm(true);
    setChatError('');
    try {
      const cid = pendingPreview.confirmation_id;
      const activeId = await ensureConversation();
      await apiRequest(`/api/agent/conversations/${activeId}/confirm`, {
        method: 'POST',
        token,
        body: { confirm_high_value: Boolean(pendingPreview.requires_high_value_confirm && hvChecked) },
      });
      const order = await apiRequest('/api/orders', {
        method: 'POST',
        token,
        body: { confirmation_id: cid },
      });
      setPendingPreview(null);
      await refreshCart();
      pushToast(`Order ${order.id} placed successfully!`, 'success');
      navigate('/orders');
    } catch (err) {
      setChatError(err.message);
    } finally {
      setBusyConfirm(false);
    }
  };

  const cuisines = Array.from(new Set(restaurants.map((r) => r.cuisine))).sort();
  const popular = [...restaurants].sort((a, b) => b.rating - a.rating).slice(0, 3);
  const nearYou = [...restaurants]
    .sort((a, b) => a.estimated_eta_minutes - b.estimated_eta_minutes)
    .slice(0, 3);
  const recommended = [...restaurants]
    .filter((r) => r.safe_matching_dish_count > 0)
    .sort((a, b) => b.safe_matching_dish_count - a.safe_matching_dish_count)
    .slice(0, 3);

  return (
    <CustomerLayout>
      <div className="space-y-8">
        {/* 1. PROMINENT AI GENIE SECTION (Dark midnight hero + subtle electric-purple AI glow) */}
        <section className="rounded-3xl bg-brand-dark text-white p-5 sm:p-8 shadow-card border border-ai-border/60 relative overflow-hidden">
          <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand-orange/20 blur-3xl pointer-events-none" />
          <div className="absolute -left-20 -bottom-24 h-72 w-72 rounded-full bg-ai-purple/25 blur-3xl pointer-events-none" />

          <div className="relative z-10 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ai-glow">
                  <Sparkles className="h-3.5 w-3.5" />
                  Your AI-powered food ordering companion
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold">
                  Hey {profile?.full_name || (profile?.is_eval_user ? 'Evaluator' : 'there')} —
                  let’s find something safe &amp; delicious
                </h1>
                <p className="text-xs sm:text-sm text-stone-300">
                  {profile?.city} · {profile?.diet?.toUpperCase()}
                  {allergens.length > 0 ? ` · Avoiding ${allergens.join(', ')}` : ' · No allergies set'}
                  {profile?.default_budget ? ` · Budget ₹${profile.default_budget}` : ''}
                </p>
              </div>
              <Link
                to="/genie"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-2 text-xs font-semibold text-white transition shrink-0"
              >
                <Maximize2 className="h-3.5 w-3.5" /> Full Genie Studio
              </Link>
            </div>

            {/* Large AI Command Bar with subtle electric-purple -> orange rim */}
            <div className="ai-command-rim">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendGenieMessage();
                }}
                className="ai-command-rim-inner text-brand-ink p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <div className="flex items-center gap-2.5 flex-1 px-2">
                  <span className="h-8 w-8 rounded-lg bg-ai-purple/15 text-ai-glow flex items-center justify-center shrink-0">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <input
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    disabled={streaming}
                    placeholder="What would you like to eat today?"
                    className="w-full py-2 text-sm sm:text-base bg-transparent border-0 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-end gap-1.5 shrink-0 px-1 flex-wrap">
                  <LanguageSelector />
                  <VoiceToggle
                    voiceEnabled={voice.voiceEnabled}
                    voiceState={voice.voiceState}
                    isBusy={streaming}
                    onToggle={() => {
                      if (voice.voiceEnabled) {
                        voice.disableVoice();
                        setInputMode('text');
                      } else {
                        setShowVoiceBar(true);
                        setInputMode('voice');
                        voice.enableVoice();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowVoiceBar(true);
                      setInputMode('voice');
                      voice.startListening();
                    }}
                    aria-label="Voice chat"
                    title="Tap to speak in English (asks microphone permission on tap)"
                    className={`inline-flex items-center justify-center h-10 w-10 rounded-xl transition ${
                      voice.voiceState === 'listening'
                        ? 'bg-red-600 text-white ai-orb-glow'
                        : 'bg-theme-accent-soft text-brand-orange hover:bg-brand-orange hover:text-white'
                    }`}
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={streaming || !prompt.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange hover:bg-[#e85c10] disabled:bg-orange-400/50 text-white text-sm font-semibold px-5 py-2.5 transition"
                  >
                    {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Expandable Inline Voice Controls */}
            {showVoiceBar && (
              <div className="text-brand-ink">
                <VoiceControls
                  mode={inputMode}
                  onModeChange={setInputMode}
                  voice={voice}
                  isBusy={streaming}
                  hasPendingPreview={Boolean(pendingPreview)}
                  onSendTranscript={(text) => sendGenieMessage(text)}
                />
              </div>
            )}

            {/* Suggested Prompt Chips */}
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_PROMPTS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => sendGenieMessage(chip)}
                  className="rounded-full bg-white/10 hover:bg-brand-orange border border-white/15 hover:border-brand-orange text-white text-xs font-medium px-3.5 py-1.5 transition"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Inline Live Conversation Thread (expands directly on Home) */}
            {(messages.length > 0 || chatError) && (
              <div className="rounded-2xl bg-brand-cream text-brand-ink p-4 space-y-3 max-h-[380px] overflow-y-auto border border-white/20">
                {chatError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span className="flex-1">{chatError}</span>
                    {lastFailed && (
                      <button
                        type="button"
                        onClick={() => sendGenieMessage(lastFailed)}
                        className="inline-flex items-center gap-1 font-bold underline"
                      >
                        <RotateCcw className="h-3 w-3" /> Retry
                      </button>
                    )}
                  </div>
                )}
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                        m.role === 'user'
                          ? 'bg-brand-orange text-white rounded-br-sm'
                          : 'bg-white border border-stone-200 ai-bubble-accent text-brand-ink rounded-bl-sm'
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{m.content || (streaming ? '…' : '')}</div>
                      {m.tool_calls && m.tool_calls.length > 0 && (
                        <div className="mt-1.5 pt-1.5 border-t border-stone-100 flex flex-wrap gap-1">
                          {m.tool_calls.map((tc, i) => (
                            <span
                              key={i}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono ${
                                tc.is_error
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-stone-100 text-stone-600'
                              }`}
                            >
                              <Wrench className="h-2.5 w-2.5" /> {tc.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {streamStatus && (
                  <div className="inline-flex items-center gap-2 rounded-full bg-brand-dark text-white px-3 py-1 text-xs">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-amber" />
                    {streamStatus}
                  </div>
                )}

                {pendingPreview && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2 text-xs text-amber-950">
                    <div className="flex items-center justify-between font-bold text-amber-900">
                      <span>Preview: {pendingPreview.restaurant_name} · ₹{pendingPreview.total}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {pendingPreview.eta_minutes}m
                      </span>
                    </div>
                    {Array.isArray(pendingPreview.items) && pendingPreview.items.length > 0 && (
                      <ul className="space-y-0.5 text-[11px] text-amber-900 border-t border-amber-200/70 pt-1.5">
                        {pendingPreview.items.map((item) => (
                          <li key={item.dish_id} className="flex justify-between gap-2">
                            <span>{item.quantity} × {item.name}</span>
                            <span className="font-semibold">₹{item.line_total}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {pendingPreview.delivery_address && (
                      <div className="text-[11px] text-amber-900/90">
                        Deliver to: <span className="font-medium">{pendingPreview.delivery_address}</span>
                      </div>
                    )}
                    {pendingPreview.requires_high_value_confirm && (
                      <label className="flex items-center gap-2 text-red-800 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hvChecked}
                          onChange={(e) => setHvChecked(e.target.checked)}
                        />
                        <ShieldAlert className="h-3.5 w-3.5" /> Confirm order above ₹2,000
                      </label>
                    )}
                    <button
                      type="button"
                      disabled={busyConfirm || (pendingPreview.requires_high_value_confirm && !hvChecked)}
                      onClick={handleConfirmOrder}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white font-semibold px-3 py-1.5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Confirm &amp; Place Order
                    </button>
                  </div>
                )}
                <div ref={threadEndRef} />
              </div>
            )}
          </div>
        </section>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Quick Cart & Recent Orders Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            to="/cart"
            className="rounded-2xl bg-white border border-stone-200 p-4 shadow-card hover:border-brand-orange/50 transition flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-orange-50 text-brand-orange flex items-center justify-center">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
                  Current Cart
                </div>
                <div className="font-display font-bold text-sm text-brand-ink">
                  {cart?.item_count > 0
                    ? `${cart.item_count} item${cart.item_count > 1 ? 's' : ''} · ₹${cart.total}`
                    : 'Your cart is empty'}
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-stone-400" />
          </Link>

          <Link
            to="/orders"
            className="rounded-2xl bg-white border border-stone-200 p-4 shadow-card hover:border-brand-orange/50 transition flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Package className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
                  Recent Orders
                </div>
                <div className="font-display font-bold text-sm text-brand-ink">
                  {recentOrders.length > 0
                    ? `${recentOrders[0].status} · ₹${recentOrders[0].total}`
                    : 'No orders placed yet'}
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-stone-400" />
          </Link>
        </div>

        {/* 2. FOOD CATEGORIES WITH IMAGERY */}
        {cuisines.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-brand-ink flex items-center gap-2">
                <Utensils className="h-4 w-4 text-brand-orange" />
                Explore cuisines
              </h2>
              <Link to="/search" className="text-xs font-semibold text-brand-orange hover:underline">
                View all
              </Link>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {cuisines.map((c) => (
                <Link
                  key={c}
                  to={`/search?cuisine=${encodeURIComponent(c)}`}
                  className="shrink-0 w-32 group rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-sm hover:border-brand-orange transition"
                >
                  <div className="h-20 overflow-hidden bg-stone-100">
                    <img
                      src={getCuisineImage(c)}
                      alt={c}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                  </div>
                  <div className="px-2 py-2 text-center text-xs font-semibold text-brand-ink truncate">
                    {c}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 3. POPULAR RESTAURANTS */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-extrabold text-brand-ink">
              Popular restaurants
            </h2>
            <Link to="/search" className="text-xs font-semibold text-brand-orange hover:underline">
              See all →
            </Link>
          </div>
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-64 rounded-2xl bg-white border border-stone-200 animate-pulse" />
              ))}
            </div>
          ) : popular.length === 0 ? (
            <div className="rounded-2xl bg-white border border-stone-200 p-8 text-center text-sm text-brand-muted">
              No open restaurants found in {profile?.city || 'your city'}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {popular.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} />
              ))}
            </div>
          )}
        </section>

        {/* 4. RESTAURANTS NEAR YOU (fastest real ETA) */}
        {!loading && nearYou.length > 0 && (
          <section className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-extrabold text-brand-ink">
                Fastest near you
              </h2>
              <p className="text-xs text-brand-muted">
                Sorted by shortest calculated delivery ETA in {profile?.city}.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {nearYou.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} />
              ))}
            </div>
          </section>
        )}

        {/* 5. RECOMMENDED SAFE MATCHES */}
        {!loading && recommended.length > 0 && (
          <section className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-extrabold text-brand-ink">
                Recommended for your preferences
              </h2>
              <p className="text-xs text-brand-muted">
                Highest safe matching dish count for your diet &amp; declared allergens.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {recommended.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} />
              ))}
            </div>
          </section>
        )}

        {/* 6. RECENTLY VIEWED RESTAURANTS (real local browsing history) */}
        {recentlyViewed.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-xl font-extrabold text-brand-ink">
              Recently viewed
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {recentlyViewed.map((r) => (
                <Link
                  key={r.id}
                  to={`/restaurants/${r.id}`}
                  className="rounded-2xl bg-white border border-stone-200 p-3.5 hover:border-brand-orange transition flex items-center gap-3"
                >
                  <img
                    src={getCuisineImage(r.cuisine)}
                    alt={r.cuisine}
                    className="h-12 w-12 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-xs text-brand-ink truncate">{r.name}</div>
                    <div className="text-[11px] text-brand-muted truncate flex items-center gap-1">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {r.rating} ·{' '}
                      {r.cuisine}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </CustomerLayout>
  );
}
