// Lightweight markdown detection and safe rendering without external deps.

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeUrl(href: string): boolean {
  try {
    const u = new URL(href, "http://x");
    return ["http:", "https:", "mailto:", "tel:"].includes(u.protocol);
  } catch {
    return false;
  }
}

export function looksLikeMarkdown(text: string): boolean {
  const t = text || "";
  let signals = 0;
  if (/^#{1,6}\s/m.test(t)) signals++;
  if (/```/.test(t)) signals++;
  if (/\n\s*[-*+]\s+\S/.test(t)) signals++;
  if (/\n\s*\d+\.\s+\S/.test(t)) signals++;
  if (/\[(.*?)\]\((.*?)\)/.test(t)) signals++;
  if (/`[^`]+`/.test(t)) signals++;
  if (/^>\s/m.test(t)) signals++;
  if (/\|.*\|/.test(t)) signals++; // tables
  return signals >= 2; // need at least two signals to reduce false positives
}

export function renderMarkdownSafe(src: string): string {
  // Escape entire text first for safety
  let safe = escapeHtml(src.replace(/\r\n?/g, "\n"));

  // Fenced code blocks: ```lang?\n...```
  safe = safe.replace(/```(\w+)?\n([\s\S]*?)```/g, (_m, lang, code) => {
    const cls = lang ? ` class=\"language-${lang}\"` : "";
    return `<pre><code${cls}>${code}</code></pre>`;
  });

  // Block-level parsing: headings, lists, blockquotes, paragraphs
  const lines = safe.split("\n");
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  let inPara = false;

  const flushPara = () => { if (inPara) { out.push("</p>"); inPara = false; } };
  const closeLists = () => {
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flushPara(); closeLists(); continue; }

    // Headings
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushPara(); closeLists();
      const level = h[1].length;
      out.push(`<h${level}>${h[2]}</h${level}>`);
      continue;
    }

    // Blockquote
    const bq = line.match(/^&gt;\s?(.*)$/); // '&gt;' because escaped already
    if (bq) {
      flushPara(); closeLists();
      out.push(`<blockquote>${bq[1]}</blockquote>`);
      continue;
    }

    // Unordered list
    const ul = line.match(/^\s*(?:[-*+])\s+(.*)$/);
    if (ul) {
      flushPara();
      if (!inUl) { closeLists(); out.push("<ul>"); inUl = true; }
      out.push(`<li>${ul[1]}</li>`);
      continue;
    }

    // Ordered list
    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ol) {
      flushPara();
      if (!inOl) { closeLists(); out.push("<ol>"); inOl = true; }
      out.push(`<li>${ol[1]}</li>`);
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(line.trim())) {
      flushPara(); closeLists();
      out.push("<hr>");
      continue;
    }

    // Paragraph (open if not already)
    if (!inPara) { closeLists(); out.push("<p>"); inPara = true; }
    out.push(line);
  }
  flushPara(); closeLists();

  let html = out.join("\n");

  // Protect fenced code blocks from inline transforms
  const codeStore: string[] = [];
  html = html.replace(/<pre><code[^>]*>[\s\S]*?<\/code><\/pre>/g, (m) => {
    const token = `\u0001CODEBLOCK_${codeStore.length}\u0002`;
    codeStore.push(m);
    return token;
  });

  // Inline transformations (outside protected code blocks)
  // Inline code: `code`
  html = html.replace(/(^|[^`])`([^`]+)`/g, (_m, p1, code) => `${p1}<code>${code}</code>`);
  // Bold: **text** or __text__
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/__(.+?)__/g, "<strong>$1</strong>");
  // Italic: *text* or _text_
  html = html.replace(/(^|\W)\*(?!\*)([^*]+)\*(?=\W|$)/g, "$1<em>$2</em>");
  html = html.replace(/(^|\W)_(?!_)([^_]+)_(?=\W|$)/g, "$1<em>$2</em>");
  // Images ![alt](url)
  html = html.replace(/!\[(.*?)\]\((.*?)\)/g, (_m, alt, href) => {
    const url = href;
    if (!isSafeUrl(url)) return alt;
    return `<img src="${url}" alt="${alt}">`;
  });
  // Links [text](url)
  html = html.replace(/\[(.*?)\]\((.*?)\)/g, (_m, text, href) => {
    const url = href;
    if (!isSafeUrl(url)) return text;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  });

  // Restore code blocks
  html = html.replace(/\u0001CODEBLOCK_(\d+)\u0002/g, (_m, idx) => codeStore[Number(idx)] || "");

  return html;
}
