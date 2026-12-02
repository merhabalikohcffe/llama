'use strict';

const MODEL_ID = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
const MODEL_LABEL = 'Llama 3.2 1B';
const WEBLLM_MODULE = 'https://esm.run/@mlc-ai/web-llm@0.2.89';
const SYSTEM_MESSAGE = 'Yardımcı ve açık bir asistansın. Kullanıcının yazdığı dilde yanıt ver. Bilmediğin konuda bunu dürüstçe belirt.';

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
let engine;
let enginePromise;
let webGpuAvailable = false;

function showToast(text) {
  toast.textContent = text;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 5200);
}

function setConnection(state, title, copy) {
  connectionCard.dataset.state = state;
  connectionTitle.textContent = title;
  connectionCopy.textContent = copy;
}

async function refreshStatus() {
  if (!window.isSecureContext) {
    setConnection('offline', 'Güvenli bağlantı gerekli', 'WebGPU için HTTPS veya localhost üzerinden açın.');
    return false;
  }
  if (!navigator.gpu) {
    setConnection('offline', 'WebGPU desteklenmiyor', 'Güncel Chrome/Edge ve WebGPU destekli bir cihaz deneyin.');
    return false;
  }

  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      setConnection('offline', 'Uyumlu GPU bulunamadı', 'Tarayıcıda WebGPU ve donanım hızlandırmayı etkinleştirin.');
      return false;
    }
    webGpuAvailable = true;
    setConnection('online', 'WebGPU hazır', `${MODEL_LABEL} ilk mesajda bu cihazda yüklenecek.`);
    return true;
  } catch {
    setConnection('offline', 'WebGPU başlatılamadı', 'Tarayıcı veya cihaz bu modeli çalıştıramıyor.');
    return false;
  }
}

function updateLoadProgress(progress) {
  const ratio = Number(progress?.progress);
  const message = Number.isFinite(ratio)
    ? `İlk kullanımda model indiriliyor: ${Math.max(0, Math.min(100, Math.round(ratio * 100)))}%.`
    : 'İlk kullanımda model hazırlanıyor; indirme biraz sürebilir.';
  setConnection('checking', `${MODEL_LABEL} hazırlanıyor`, message);
}

async function getEngine() {
  if (engine) return engine;
  if (!webGpuAvailable) {
    const supported = await refreshStatus();
    if (!supported) throw new Error('Bu cihazda WebGPU kullanılamıyor. Güncel Chrome veya Edge ile WebGPU destekli bir cihaz deneyin.');
  }

  if (!enginePromise) {
    enginePromise = (async () => {
      setConnection('checking', 'WebLLM başlatılıyor', 'Tarayıcı içi yapay zekâ motoru yükleniyor.');
      const webllm = await import(WEBLLM_MODULE);
      return webllm.CreateMLCEngine(MODEL_ID, {
        initProgressCallback: updateLoadProgress,
      });
    })();
  }

  try {
    engine = await enginePromise;
    setConnection('online', `${MODEL_LABEL} hazır`, 'Model bu cihazda çalışıyor; sohbet mesajların uygulama sunucusuna gönderilmez.');
    return engine;
  } catch (error) {
    enginePromise = undefined;
    const details = String(error?.message || '').trim();
    setConnection('offline', 'Model yüklenemedi', 'İnternet bağlantısını, tarayıcı desteğini ve cihaz belleğini kontrol edin.');
    throw new Error(details ? `WebLLM modeli başlatılamadı: ${details}` : 'WebLLM modeli başlatılamadı. İnternet bağlantısını ve cihaz desteğini kontrol edin.');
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

function chunkText(chunk) {
  const content = chunk?.choices?.[0]?.delta?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((part) => typeof part === 'string' ? part : (part?.text || '')).join('');
  return '';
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
  const pendingBody = pending.querySelector('.message-body');
  let reply = '';

  try {
    const model = await getEngine();
    const messages = [
      { role: 'system', content: SYSTEM_MESSAGE },
      ...history.slice(-18),
    ];
    const stream = await model.chat.completions.create({
      model: MODEL_ID,
      messages,
      temperature: 0.7,
      max_tokens: 512,
      stream: true,
    });

    for await (const chunk of stream) {
      reply += chunkText(chunk);
      if (reply) pendingBody.textContent = reply;
    }

    if (!reply.trim()) throw new Error('Model boş yanıt döndürdü. Yeniden deneyin.');
    pending.remove();
    history.push({ role: 'assistant', content: reply });
    appendMessage('assistant', reply);
  } catch (error) {
    pending.remove();
    const message = error?.message || 'WebLLM yanıt üretemedi. Biraz sonra yeniden deneyin.';
    appendMessage('assistant', message, { error: true });
    if (!webGpuAvailable) {
      setConnection('offline', 'WebGPU kullanılamıyor', 'Güncel, WebGPU destekli bir tarayıcı ve cihaz deneyin.');
    }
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
  showToast('WebLLM, Llama modelini WebGPU ile bu tarayıcıda çalıştırır. Güncel Chrome/Edge, desteklenen GPU ve ilk indirme için internet gerekir.');
});

document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    document.querySelector('#new-chat').click();
  }
});

refreshStatus();
