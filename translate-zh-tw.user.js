// ==UserScript==
// @name         網頁翻成繁體中文 (Translate Web to Traditional Chinese)
// @namespace    https://github.com/lucas111-sketch/webpage-translate-zh-tw
// @version      1.0.0
// @description  一鍵把任何網頁（包含 Master.dev / FrontendMasters）翻成繁體中文，可切換回英文，支援雙語模式與動態載入的內容。
// @author       紅柚
// @match        *://*/*
// @exclude      *://translate.google.com/*
// @exclude      *://translate.googleapis.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      translate.googleapis.com
// @run-at       document-idle
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  const TARGET_LANG = 'zh-TW';
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'KBD', 'SAMP', 'TEXTAREA', 'INPUT', 'SELECT', 'NOSCRIPT', 'SVG', 'CANVAS']);
  const cache = new Map(); // 原文 -> 譯文
  const originals = new WeakMap(); // Text node -> 原文
  let translated = false;
  let bilingual = false;
  let translating = false;
  let observer = null;
  let debounceTimer = null;

  // 技術術語：翻完後統一成台灣常用的說法，並保留英文原文方便對照
  const GLOSSARY = [
    ['閉包', '閉包 (closure)'],
    ['提升', '提升 (hoisting)'],
    ['回呼', '回呼 (callback)'],
    ['非同步', '非同步 (async)'],
    ['承諾', 'Promise'],
  ];

  function applyGlossary(text) {
    // 只對短句做術語對照，避免長文被改壞
    if (text.length > 120) return text;
    let out = text;
    for (const [zh, withEn] of GLOSSARY) {
      if (out.includes(zh) && !out.includes(withEn)) out = out.replace(zh, withEn);
    }
    return out;
  }

  // 用 Google 免費翻譯端點，不需要 API Key
  function translateBatch(texts) {
    const uncached = [...new Set(texts.filter(t => !cache.has(t)))];
    if (!uncached.length) {
      return Promise.resolve(texts.map(t => cache.get(t)));
    }
    const joined = uncached.join('\n');
    const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-TW&dt=t&q=' + encodeURIComponent(joined);

    const doFetch = () => fetch(url).then(r => {
      if (!r.ok) throw new Error('翻譯服務回應 ' + r.status);
      return r.json();
    });

    // Tampermonkey 優先用 GM_xmlhttpRequest，比較不會被 CORS 擋
    const doGm = () => new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'undefined') return doFetch().then(resolve, reject);
      GM_xmlhttpRequest({
        method: 'GET', url,
        onload: res => { try { resolve(JSON.parse(res.responseText)); } catch (e) { reject(e); } },
        onerror: () => doFetch().then(resolve, reject),
      });
    });

    return doGm().then(data => {
      const translatedJoined = (data[0] || []).map(s => s[0]).join('');
      const parts = translatedJoined.split('\n');
      // Google 有時會合併或多出換行：以數量對不上的時候，整批用同一段譯文保底
      uncached.forEach((t, i) => cache.set(t, (parts[i] || translatedJoined).trim()));
      return texts.map(t => cache.get(t));
    });
  }

  function collectTextNodes(root) {
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const text = node.nodeValue || '';
        if (!text.trim() || text.trim().length < 2) return NodeFilter.FILTER_REJECT;
        if (!/[a-zA-Z]/.test(text)) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest('code, pre, [translate="no"], .zhtw-ui')) return NodeFilter.FILTER_REJECT;
        if (parent.isContentEditable) return NodeFilter.FILTER_REJECT;
        // 已經翻過的不要重翻
        if (originals.has(node)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) nodes.push(n);
    return nodes;
  }

  function chunk(arr, size) {
    const out = [];
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
  }

  async function translatePage(onProgress) {
    if (translating) return;
    translating = true;
    setStatus('翻譯中…');
    try {
      const nodes = collectTextNodes(document.body);
      const groups = chunk(nodes, 25);
      let done = 0;
      for (const group of groups) {
        const texts = group.map(n => n.nodeValue.trim());
        const results = await translateBatch(texts);
        group.forEach((node, i) => {
          const orig = node.nodeValue;
          originals.set(node, orig);
          const zh = applyGlossary(results[i] || orig);
          node.nodeValue = bilingual && orig.trim().length <= 80
            ? zh + '（' + orig.trim() + '）'
            : zh;
        });
        done += group.length;
        if (onProgress) onProgress(done, nodes.length);
        setStatus('翻譯中 ' + done + ' / ' + nodes.length);
        // 讓頁面喘口氣，也避免一次打太多請求
        await new Promise(r => setTimeout(r, 120));
      }
      // 順便翻標題
      if (document.title && /[a-zA-Z]/.test(document.title) && !originals.has(document.title)) {
        const [zh] = await translateBatch([document.title]);
        if (zh) { document.title = zh; }
      }
      translated = true;
      setStatus('已翻成繁體中文 ✓');
      updateButton();
      startObserver();
    } catch (e) {
      console.error('[翻成繁體中文]', e);
      setStatus('翻譯失敗，請再按一次');
      alert('翻譯失敗了，可能是網路或 Google 翻譯暫時擋住了，等一下再按一次看看。');
    } finally {
      translating = false;
    }
  }

  function restorePage() {
    // Text 節點還原：Tampermonkey 沒有直接列舉所有 Text 節點的 API，
    // 所以用 TreeWalker 再掃一次，把有記錄原文的還原
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      if (originals.has(n)) {
        n.nodeValue = originals.get(n);
        originals.delete(n);
      }
    }
    translated = false;
    setStatus('已還原英文');
    updateButton();
    stopObserver();
  }

  function startObserver() {
    stopObserver();
    observer = new MutationObserver(() => {
      if (!translated || translating) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => translatePage(), 800);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  function stopObserver() {
    if (observer) { observer.disconnect(); observer = null; }
  }

  // ---- 浮動按鈕 ----
  const ui = document.createElement('div');
  ui.className = 'zhtw-ui';
  ui.innerHTML = `
    <button id="zhtw-main" type="button">🌐 翻成繁體中文</button>
    <button id="zhtw-mode" type="button" title="切換雙語 / 單語">雙語：關</button>
    <span id="zhtw-status"></span>
    <button id="zhtw-close" type="button" title="隱藏按鈕（重新整理會再出現）">×</button>
  `;
  const style = document.createElement('style');
  style.textContent = `
    .zhtw-ui { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
      display: flex; gap: 6px; align-items: center;
      background: #fff; border: 1px solid #ddd; border-radius: 999px;
      padding: 6px 8px; box-shadow: 0 4px 16px rgba(0,0,0,.18);
      font-family: system-ui, -apple-system, "PingFang TC", "Microsoft JhengHei", sans-serif; font-size: 13px; }
    .zhtw-ui button { border: 0; background: #111; color: #fff; border-radius: 999px;
      padding: 6px 10px; cursor: pointer; font-size: 13px; white-space: nowrap; }
    .zhtw-ui button#zhtw-mode { background: #eee; color: #111; }
    .zhtw-ui button#zhtw-close { background: transparent; color: #888; padding: 4px 8px; }
    .zhtw-ui span { color: #666; white-space: nowrap; max-width: 140px; overflow: hidden; text-overflow: ellipsis; }
    @media (prefers-color-scheme: dark) { .zhtw-ui { background: #222; border-color: #444; } .zhtw-ui span { color: #bbb; } .zhtw-ui button#zhtw-mode { background: #444; color: #fff; } }
  `;
  document.documentElement.appendChild(style);
  document.body.appendChild(ui);

  const mainBtn = ui.querySelector('#zhtw-main');
  const modeBtn = ui.querySelector('#zhtw-mode');
  const statusEl = ui.querySelector('#zhtw-status');
  function setStatus(t) { statusEl.textContent = t || ''; }
  function updateButton() {
    mainBtn.textContent = translated ? '↩ 還原英文' : '🌐 翻成繁體中文';
  }
  mainBtn.addEventListener('click', () => {
    if (translating) return;
    if (translated) restorePage();
    else translatePage();
  });
  modeBtn.addEventListener('click', () => {
    bilingual = !bilingual;
    modeBtn.textContent = '雙語：' + (bilingual ? '開' : '關');
    if (translated) { restorePage(); translatePage(); }
  });
  ui.querySelector('#zhtw-close').addEventListener('click', () => ui.remove());
  document.addEventListener('keydown', e => {
    if (e.altKey && (e.key === 't' || e.key === 'T')) {
      e.preventDefault();
      mainBtn.click();
    }
  });
})();
