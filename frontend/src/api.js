const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function authHeaders(token, extra = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function parseError(res) {
  try {
    const data = await res.json();
    if (typeof data.detail === 'string') return data.detail;
    if (Array.isArray(data.detail)) {
      return data.detail.map((d) => `${d.loc?.slice(-1)[0] || 'field'}: ${d.msg}`).join('; ');
    }
    return data.message || `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

export async function apiRequest(path, { method = 'GET', token = null, body = undefined } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: authHeaders(token),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = new Error(await parseError(res));
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

export async function streamAgentChat(
  conversationId,
  message,
  token,
  onEvent,
  { language = 'en', autoDetectLanguage = false } = {}
) {
  const res = await fetch(`${BASE_URL}/api/agent/conversations/${conversationId}/chat`, {
    method: 'POST',
    headers: authHeaders(token, { Accept: 'text/event-stream' }),
    body: JSON.stringify({
      message,
      language,
      auto_detect_language: Boolean(autoDetectLanguage),
    }),
  });

  if (!res.ok || !res.body) {
    throw new Error(await parseError(res));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const flushFrame = (frame) => {
    const lines = frame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event: ')) eventName = line.slice(7).trim();
      else if (line.startsWith('data: ')) dataLines.push(line.slice(6));
    }
    if (dataLines.length > 0) {
      try {
        onEvent(eventName, JSON.parse(dataLines.join('\n')));
      } catch {
        // Ignore malformed SSE chunk safely
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() || '';
    for (const part of parts) {
      if (part.trim()) flushFrame(part);
    }
  }
  if (buffer.trim()) flushFrame(buffer);
}
