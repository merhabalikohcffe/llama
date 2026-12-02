'use strict';

const form = document.querySelector('#chat-form');
const input = document.querySelector('#message-input');
const sendButton = document.querySelector('#send-button');
const messagesEl = document.querySelector('#messages');
const welcomeEl = document.querySelector('#welcome');
const connectionCard = document.querySelector('#connection-card');
const connectionTitle = document.querySelector('#connection-title');
const connectionCopy = document.querySelector('#connection-copy');
const toast = document.querySelector('#toast');
const history = [];
let waiting = false;
let toastTimer;

function showToast(text) {
  toast.textContent = text;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 4200);
}

function setConnection(state, title, copy) {
  connectionCard.dataset.state = state;
  connectionTitle.textContent = title;
  connectionCopy.textContent = copy;
}

async function refreshStatus() {
  try {
    const response = await fetch('/api/status', { cache: 'no-store' });
    const status = await response.json();
    if (status.configured) {
      setConnection('online', 'Endpoint yapılandırıldı', `${status.model || 'LLaMA'} · OpenAI uyumlu API`);
    } else {
      setConnection('offline', 'Sunucu yapılandırılmamış', 'LLaMA API adresi eklenince sohbet yanıt verir.');
    }
  } catch {
    setConnection('offline', 'Sunucuya ulaşılamıyor', 'Sayfayı yenileyip yeniden deneyin.');
  }
}

function appendMessage(role, content, options = {}) {
  const row = document.createElement('article');
  row.className = `message ${role}${options.error ? ' message-error' : ''}`;
  if (role === 'user') {
    const body = document.createElement('div');
    body.className = 'message-body';
    body.textContent = content;
    row.append(body);
  } else {
    const avatar = document.createElement('span');
    avatar.className = 'message-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = 'L';
    const body = document.createElement('div');
    body.className = 'message-body';
    if (options.typing) {
      body.innerHTML = '<span class="typing-dots" aria-label="Yanıt hazırlanıyor"><span></span><span></span><span></span></span>';
    } else {
      body.textContent = content;
    }
    row.append(avatar, body);
  }
  messagesEl.append(row);
  row.scrollIntoView({ behavior: 'smooth', block: 'end' });
  return row;
}

function resizeInput() {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
  sendButton.disabled = waiting || !input.value.trim();
}

async function sendMessage(text) {
  const cleanText = text.trim();
  if (!cleanText || waiting) return;

  welcomeEl.hidden = true;
  history.push({ role: 'user', content: cleanText });
  appendMessage('user', cleanText);
  input.value = '';
  resizeInput();
  waiting = true;
  sendButton.disabled = true;
  const pending = appendMessage('assistant', '', { typing: true });

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: history }),
    });
    const result = await response.json().catch(() => ({}));
    pending.remove();
    if (!response.ok) {
      const message = result.error || `İstek başarısız oldu (HTTP ${response.status}).`;
      appendMessage('assistant', message, { error: true });
      if (result.code === 'llama_not_configured') {
        setConnection('offline', 'Sunucu yapılandırılmamış', 'LLaMA API adresi eklenince sohbet yanıt verir.');
      }
      return;
    }
    history.push({ role: 'assistant', content: result.reply });
    appendMessage('assistant', result.reply);
  } catch {
    pending.remove();
    appendMessage('assistant', 'Bağlantı kurulamadı. LLaMA sunucusunu ve ağ bağlantını kontrol et.', { error: true });
    setConnection('offline', 'Sunucuya ulaşılamıyor', 'LLaMA API adresini ve sunucu durumunu kontrol et.');
  } finally {
    waiting = false;
    sendButton.disabled = !input.value.trim();
    input.focus();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  sendMessage(input.value);
});

input.addEventListener('input', resizeInput);
input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelectorAll('[data-prompt]').forEach((button) => {
  button.addEventListener('click', () => {
    input.value = button.dataset.prompt || '';
    resizeInput();
    input.focus();
  });
});

document.querySelector('#new-chat').addEventListener('click', () => {
  history.splice(0, history.length);
  messagesEl.replaceChildren();
  welcomeEl.hidden = false;
  input.value = '';
  resizeInput();
  input.focus();
});

document.querySelector('#clear-chat').addEventListener('click', () => {
  history.splice(0, history.length);
  messagesEl.replaceChildren();
  welcomeEl.hidden = false;
  input.value = '';
  resizeInput();
  showToast('Sohbet temizlendi.');
  input.focus();
});

document.querySelector('#connection-help').addEventListener('click', () => {
  showToast('Sunucuya LLAMA_API_URL eklenmeli. API anahtarını tarayıcıya değil, sunucu ortam değişkenine koy.');
});

document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    document.querySelector('#new-chat').click();
  }
});

refreshStatus();
