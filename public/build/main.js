// src/parser.ts
function parseJSONL(input) {
  const lines = input.split(/\r?\n/);
  const records = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed)
      continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch (err) {
      console.warn("Skipping invalid JSONL line", err);
    }
  }
  return records;
}
function extractChatMessages(records) {
  const messages = [];
  for (const rec of records) {
    if (rec?.type === "message") {
      const m = rec;
      const parts = (m.content || []).map((c) => contentItemToText(c)).filter(Boolean);
      const text = parts.join(`

`).trim();
      if (!text)
        continue;
      const role = m.role === "user" || m.role === "assistant" ? m.role : "system";
      messages.push({
        id: m.id || crypto.randomUUID(),
        role,
        text,
        timestamp: m.timestamp,
        raw: rec
      });
    }
  }
  return messages;
}
function contentItemToText(item) {
  if (!item || typeof item !== "object")
    return null;
  if (typeof item.text === "string" && item.text.trim())
    return item.text;
  if (typeof item.content === "string" && item.content.trim())
    return item.content;
  if (Array.isArray(item.content)) {
    const inner = item.content.map((x) => typeof x === "string" ? x : "").filter(Boolean).join(`
`);
    if (inner.trim())
      return inner;
  }
  return null;
}

// src/markdown.ts
function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function isSafeUrl(href) {
  try {
    const u = new URL(href, "http://x");
    return ["http:", "https:", "mailto:", "tel:"].includes(u.protocol);
  } catch {
    return false;
  }
}
function looksLikeMarkdown(text) {
  const t = text || "";
  let signals = 0;
  if (/^#{1,6}\s/m.test(t))
    signals++;
  if (/```/.test(t))
    signals++;
  if (/\n\s*[-*+]\s+\S/.test(t))
    signals++;
  if (/\n\s*\d+\.\s+\S/.test(t))
    signals++;
  if (/\[(.*?)\]\((.*?)\)/.test(t))
    signals++;
  if (/`[^`]+`/.test(t))
    signals++;
  if (/^>\s/m.test(t))
    signals++;
  if (/\|.*\|/.test(t))
    signals++;
  return signals >= 2;
}
function renderMarkdownSafe(src) {
  let safe = escapeHtml(src.replace(/\r\n?/g, `
`));
  safe = safe.replace(/```(\w+)?\n([\s\S]*?)```/g, (_m, lang, code) => {
    const cls = lang ? ` class="language-${lang}"` : "";
    return `<pre><code${cls}>${code}</code></pre>`;
  });
  const lines = safe.split(`
`);
  const out = [];
  let inUl = false;
  let inOl = false;
  let inPara = false;
  const flushPara = () => {
    if (inPara) {
      out.push("</p>");
      inPara = false;
    }
  };
  const closeLists = () => {
    if (inUl) {
      out.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      out.push("</ol>");
      inOl = false;
    }
  };
  for (let i = 0;i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      flushPara();
      closeLists();
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushPara();
      closeLists();
      const level = h[1].length;
      out.push(`<h${level}>${h[2]}</h${level}>`);
      continue;
    }
    const bq = line.match(/^&gt;\s?(.*)$/);
    if (bq) {
      flushPara();
      closeLists();
      out.push(`<blockquote>${bq[1]}</blockquote>`);
      continue;
    }
    const ul = line.match(/^\s*(?:[-*+])\s+(.*)$/);
    if (ul) {
      flushPara();
      if (!inUl) {
        closeLists();
        out.push("<ul>");
        inUl = true;
      }
      out.push(`<li>${ul[1]}</li>`);
      continue;
    }
    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ol) {
      flushPara();
      if (!inOl) {
        closeLists();
        out.push("<ol>");
        inOl = true;
      }
      out.push(`<li>${ol[1]}</li>`);
      continue;
    }
    if (/^[-*_]{3,}$/.test(line.trim())) {
      flushPara();
      closeLists();
      out.push("<hr>");
      continue;
    }
    if (!inPara) {
      closeLists();
      out.push("<p>");
      inPara = true;
    }
    out.push(line);
  }
  flushPara();
  closeLists();
  let html = out.join(`
`);
  const codeStore = [];
  html = html.replace(/<pre><code[^>]*>[\s\S]*?<\/code><\/pre>/g, (m) => {
    const token = `\x01CODEBLOCK_${codeStore.length}\x02`;
    codeStore.push(m);
    return token;
  });
  html = html.replace(/(^|[^`])`([^`]+)`/g, (_m, p1, code) => `${p1}<code>${code}</code>`);
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/__(.+?)__/g, "<strong>$1</strong>");
  html = html.replace(/(^|\W)\*(?!\*)([^*]+)\*(?=\W|$)/g, "$1<em>$2</em>");
  html = html.replace(/(^|\W)_(?!_)([^_]+)_(?=\W|$)/g, "$1<em>$2</em>");
  html = html.replace(/!\[(.*?)\]\((.*?)\)/g, (_m, alt, href) => {
    const url = href;
    if (!isSafeUrl(url))
      return alt;
    return `<img src="${url}" alt="${alt}">`;
  });
  html = html.replace(/\[(.*?)\]\((.*?)\)/g, (_m, text, href) => {
    const url = href;
    if (!isSafeUrl(url))
      return text;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  });
  html = html.replace(/\u0001CODEBLOCK_(\d+)\u0002/g, (_m, idx) => codeStore[Number(idx)] || "");
  return html;
}

// src/main.ts
var chatEl = document.getElementById("chat");
var metaEl = document.getElementById("file-meta");
var fileInput = document.getElementById("file-input");
var openBtn = document.getElementById("open-filepicker");
var dropzone = document.getElementById("dropzone");
var lastPickerId = "codex-session-viewer-picker";
function setBusy(busy) {
  chatEl.setAttribute("aria-busy", busy ? "true" : "false");
}
function clearChat() {
  chatEl.innerHTML = "";
}
function renderChat(messages) {
  clearChat();
  for (const m of messages) {
    const row = document.createElement("div");
    row.className = `row ${m.role}`;
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    const supportsMd = looksLikeMarkdown(m.text);
    const defaultMode = supportsMd ? "markdown" : "plain";
    bubble.dataset.mode = defaultMode;
    bubble.dataset.msgId = m.id;
    applyBubbleContent(bubble, m, defaultMode);
    if (supportsMd) {
      bubble.title = "Click to toggle Markdown/plain";
      bubble.style.cursor = "pointer";
      bubble.addEventListener("click", () => {
        const current = bubble.dataset.mode || "plain";
        const next = current === "markdown" ? "plain" : "markdown";
        bubble.dataset.mode = next;
        applyBubbleContent(bubble, m, next);
      });
    }
    row.appendChild(bubble);
    chatEl.appendChild(row);
    if (m.timestamp) {
      const ts = document.createElement("div");
      ts.className = "timestamp";
      ts.textContent = formatTimestamp(m.timestamp);
      chatEl.appendChild(ts);
    }
  }
  scrollToBottom();
}
function applyBubbleContent(el, msg, mode) {
  if (mode === "markdown") {
    el.classList.add("markdown");
    el.innerHTML = renderMarkdownSafe(msg.text);
  } else {
    el.classList.remove("markdown");
    el.textContent = msg.text;
  }
}
function scrollToBottom() {
  chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: "instant" });
}
function formatTimestamp(ts) {
  if (!ts)
    return "";
  try {
    const d = new Date(ts);
    return d.toLocaleString();
  } catch {
    return ts;
  }
}
async function handleFile(file) {
  setBusy(true);
  metaEl.textContent = `Loading ${file.name}…`;
  try {
    const text = await file.text();
    const raw = parseJSONL(text);
    const messages = extractChatMessages(raw);
    renderChat(messages);
    metaEl.textContent = `${file.name} • ${messages.length} messages`;
  } catch (err) {
    console.error(err);
    metaEl.textContent = `Failed to load ${file.name}`;
  } finally {
    setBusy(false);
  }
}
fileInput.addEventListener("change", () => {
  const f = fileInput.files?.[0];
  if (f)
    handleFile(f);
});
openBtn.addEventListener("click", async () => {
  const supportsPicker = "showOpenFilePicker" in window;
  if (!supportsPicker) {
    fileInput.click();
    return;
  }
  try {
    const handles = await window.showOpenFilePicker({
      id: lastPickerId,
      multiple: false,
      excludeAcceptAllOption: true,
      startIn: "documents",
      types: [
        {
          description: "JSON Lines",
          accept: { "application/json": [".jsonl"], "text/plain": [".jsonl"] }
        }
      ]
    });
    const file = await handles[0].getFile();
    await handleFile(file);
  } catch (err) {
    if (err?.name !== "AbortError") {
      console.warn("File picker failed, falling back to input", err);
      fileInput.click();
    }
  }
});
["dragenter", "dragover"].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.add("dragover");
  });
});
["dragleave", "drop"].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.remove("dragover");
  });
});
dropzone.addEventListener("drop", (e) => {
  const dt = e.dataTransfer;
  if (!dt)
    return;
  const file = dt.files?.[0];
  if (file && file.name.endsWith(".jsonl"))
    handleFile(file);
});
metaEl.textContent = "No file loaded • Choose or drop a .jsonl";
