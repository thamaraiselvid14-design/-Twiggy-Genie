import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Utensils,
  MessageSquare,
  Store,
  Package,
  Plus,
  Send,
  LogOut,
  Loader2,
  AlertCircle,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { apiRequest, streamAgentChat } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import RestaurantBrowser from '../components/RestaurantBrowser.jsx';
import OrdersPanel from '../components/OrdersPanel.jsx';
import SidePanel from '../components/SidePanel.jsx';

const STARTER_PROMPTS = [
  'Find vegetarian food under ₹500',
  'Show me the menu for R001',
  'What is in my cart right now?',
  'Preview my order',
];

export default function CustomerWorkspace() {
  const navigate = useNavigate();
  const { token, profile, allergens, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('chat');

  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [pendingPreview, setPendingPreview] = useState(null);
  const [toolActivity, setToolActivity] = useState([]);
  const [latestMetrics, setLatestMetrics] = useState(null);

  const [cart, setCart] = useState(null);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamStatus, setStreamStatus] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [appError, setAppError] = useState('');
  const [ordersTick, setOrdersTick] = useState(0);

  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamStatus]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const refreshCart = async (tok = token) => {
    if (!tok) return;
    const data = await apiRequest('/api/cart', { token: tok });
    setCart(data);
  };

  const loadConversationDetail = async (convId, tok = token) => {
    if (!convId || !tok) return;
    const detail = await apiRequest(`/api/agent/conversations/${convId}`, { token: tok });
    setActiveConvId(detail.id);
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
      const mRes = await apiRequest(`/api/agent/conversations/${convId}/metrics`, { token: tok });
      const arr = mRes.metrics || [];
      setLatestMetrics(arr.length > 0 ? arr[arr.length - 1] : null);
    } catch {
      setLatestMetrics(null);
    }
  };

  const createNewConversation = async (tok = token) => {
    const created = await apiRequest('/api/agent/conversations', {
      method: 'POST',
      token: tok,
      body: { title: 'Genie Order Chat' },
    });
    setConversations((prev) => [created, ...prev]);
    setActiveConvId(created.id);
    setMessages([]);
    setPendingPreview(null);
    setToolActivity([]);
    setLatestMetrics(null);
    setActiveTab('chat');
    return created.id;
  };

  useEffect(() => {
    if (!token) return;
    let active = true;
    setAppError('');
    Promise.all([
      apiRequest('/api/agent/conversations', { token }),
      apiRequest('/api/cart', { token }),
    ])
      .then(async ([convList, cartData]) => {
        if (!active) return;
        setCart(cartData);
        const list = convList.conversations || [];
        setConversations(list);
        if (list.length > 0) {
          await loadConversationDetail(list[0].id, token);
        } else {
          await createNewConversation(token);
        }
      })
      .catch((err) => {
        if (active) setAppError(err.message);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleAddToCart = async (dishId, quantity = 1, mode = 'add') => {
    setAppError('');
    const updated = await apiRequest('/api/cart/items', {
      method: 'POST',
      token,
      body: { dish_id: dishId, quantity, mode },
    });
    setCart(updated);
    setPendingPreview(null);
  };

  const handleUpdateQty = async (dishId, nextQty) => {
    setBusyAction(true);
    setAppError('');
    try {
      await handleAddToCart(dishId, Math.max(0, nextQty), 'set');
    } catch (err) {
      setAppError(err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handlePreviewOrder = async () => {
    setBusyAction(true);
    setAppError('');
    try {
      const preview = await apiRequest('/api/orders/preview', { method: 'POST', token });
      setPendingPreview(preview);
      setToolActivity((prev) => [
        ...prev,
        { name: 'preview_order', args: {}, is_error: false, result: preview, status: 'REST' },
      ]);
    } catch (err) {
      setAppError(err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmAndPlace = async (confirmHighValue) => {
    if (!pendingPreview) return;
    setBusyAction(true);
    setAppError('');
    try {
      const cid = pendingPreview.confirmation_id;
      if (activeConvId) {
        await apiRequest(`/api/agent/conversations/${activeConvId}/confirm`, {
          method: 'POST',
          token,
          body: { confirm_high_value: Boolean(confirmHighValue) },
        });
      } else {
        await apiRequest(`/api/orders/confirmations/${cid}/approve`, {
          method: 'POST',
          token,
        });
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
      setOrdersTick((t) => t + 1);
      setMessages((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          role: 'assistant',
          content: `Order ${order.id} placed successfully for ₹${order.total}. ETA: ${order.eta_minutes} minutes.`,
          tool_calls: [],
        },
      ]);
      setActiveTab('orders');
    } catch (err) {
      setAppError(err.message);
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
    setAppError('');
    setActiveTab('chat');

    let convId = activeConvId;
    if (!convId) {
      convId = await createNewConversation();
    }

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: text, tool_calls: [] },
      { id: assistantMsgId, role: 'assistant', content: '', tool_calls: [] },
    ]);

    setStreaming(true);
    setStreamStatus('Connecting to MCP server…');

    try {
      await streamAgentChat(convId, text, token, (event, data) => {
        if (event === 'status') {
          setStreamStatus(data.stage === 'connecting_mcp' ? 'Connecting to /mcp…' : 'Thinking…');
        } else if (event === 'tool_call') {
          setStreamStatus(`Running ${data.name}…`);
          setToolActivity((prev) => [...prev, { name: data.name, args: data.args, status: 'RUN' }]);
        } else if (event === 'tool_result') {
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
          if (data.name === 'add_to_cart' || data.name === 'view_cart') refreshCart();
          if (data.name === 'add_to_cart' && !data.is_error) setPendingPreview(null);
          if (data.name === 'place_order' && !data.is_error) {
            setPendingPreview(null);
            refreshCart();
            setOrdersTick((t) => t + 1);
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
          setAppError(data.message || 'Agent request failed.');
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: data.message || 'Error occurred.' } : m
            )
          );
          if (data.metrics) setLatestMetrics(data.metrics);
        } else if (event === 'done') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: data.reply || m.content } : m
            )
          );
          if (data.pending_preview) setPendingPreview(data.pending_preview);
          if (data.metrics) setLatestMetrics(data.metrics);
        }
      });
    } catch (err) {
      setAppError(err.message);
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMsgId ? { ...m, content: err.message } : m))
      );
    } finally {
      setStreaming(false);
      setStreamStatus('');
      refreshCart();
    }
  };

  return (
    <div className="h-screen flex flex-col bg-brand-cream overflow-hidden">
      <header className="h-14 shrink-0 bg-white border-b border-stone-200 px-4 flex items-center justify-between gap-4">
        <Link to="/dashboard" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-brand-orange to-brand-amber text-white flex items-center justify-center">
            <Utensils className="h-4 w-4" />
          </div>
          <span className="font-display font-extrabold text-brand-ink tracking-tight">
            Twiggy <span className="text-brand-orange">Genie</span>
          </span>
        </Link>

        <nav className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl">
          {[
            { id: 'chat', label: 'Chat', icon: MessageSquare },
            { id: 'browse', label: 'Restaurants', icon: Store },
            { id: 'orders', label: 'Orders', icon: Package },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  activeTab === item.id
                    ? 'bg-white text-brand-orange shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {profile && (
            <div className="hidden md:flex items-center gap-1.5 text-[11px] text-stone-600">
              <span className="px-2 py-0.5 rounded-full bg-stone-100 font-medium">
                {profile.city}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold uppercase">
                {profile.diet}
              </span>
              {allergens.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-medium">
                  No {allergens.join(', ')}
                </span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 hover:bg-stone-100 px-2.5 py-1.5 text-xs font-medium text-stone-700"
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-stone-200 bg-white">
          <div className="p-3 border-b border-stone-100">
            <button
              type="button"
              onClick={() => createNewConversation()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-orange hover:bg-[#e85c10] text-white text-xs font-semibold py-2 transition"
            >
              <Plus className="h-3.5 w-3.5" /> New Chat
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  loadConversationDetail(c.id);
                  setActiveTab('chat');
                }}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs transition truncate ${
                  c.id === activeConvId
                    ? 'bg-orange-50 text-brand-orange font-semibold border border-orange-200'
                    : 'text-stone-600 hover:bg-stone-50'
                }`}
              >
                {c.title || 'Genie Order Chat'}
              </button>
            ))}
          </div>
          <div className="p-3 border-t border-stone-100 text-[10px] text-stone-400">
            Authenticated via opaque Bearer token. Orders require explicit confirmation.
          </div>
        </aside>

        <main className="flex-1 flex flex-col overflow-hidden bg-brand-cream">
          {appError && (
            <div className="mx-4 mt-3 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="flex-1">{appError}</span>
              <button type="button" onClick={() => setAppError('')} className="font-semibold underline">
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'browse' && (
            <RestaurantBrowser
              token={token}
              userCity={profile?.city}
              onAddToCart={handleAddToCart}
            />
          )}

          {activeTab === 'orders' && <OrdersPanel token={token} refreshTick={ordersTick} />}

          {activeTab === 'chat' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 && (
                  <div className="max-w-lg mx-auto my-8 text-center space-y-4">
                    <div className="h-12 w-12 rounded-2xl bg-orange-100 text-brand-orange flex items-center justify-center mx-auto">
                      <Sparkles className="h-6 w-6" />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-brand-ink">What are you craving today?</h2>
                      <p className="text-xs text-brand-muted mt-1">
                        Every recommendation, cart update, and order goes through Twiggy’s
                        authenticated <code>/mcp</code> server with strict safety checks.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {STARTER_PROMPTS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => sendMessage(p)}
                          className="text-left rounded-xl border border-stone-200 bg-white hover:border-brand-orange px-3 py-2.5 text-xs text-brand-ink transition"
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
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed shadow-sm ${
                        m.role === 'user'
                          ? 'bg-brand-orange text-white rounded-br-sm'
                          : 'bg-white border border-stone-200 text-brand-ink rounded-bl-sm'
                      }`}
                    >
                      {m.content || (streaming ? '…' : '')}
                      {m.tool_calls && m.tool_calls.length > 0 && (
                        <div className="mt-2 pt-1.5 border-t border-stone-100 flex flex-wrap gap-1">
                          {m.tool_calls.map((tc, i) => (
                            <span
                              key={i}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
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
                    </div>
                  </div>
                ))}

                {streamStatus && (
                  <div className="flex items-center gap-2 text-xs text-brand-muted pl-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-orange" />
                    <span>{streamStatus}</span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="p-3 bg-white border-t border-stone-200 flex items-center gap-2"
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask Genie (e.g., Find spicy veg food under ₹300)…"
                  disabled={streaming}
                  className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-orange-100"
                />
                <button
                  type="submit"
                  disabled={streaming || !input.trim()}
                  className="inline-flex items-center justify-center rounded-xl bg-brand-orange hover:bg-[#e85c10] disabled:bg-orange-300 text-white px-4 py-2.5 transition"
                >
                  {streaming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </form>
            </div>
          )}
        </main>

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
  );
}
