import { parseJSONL, extractChatMessages } from "./parser";
import type { ChatMessage } from "./types";
import { looksLikeMarkdown, renderMarkdownSafe } from "./markdown";

const chatEl = document.getElementById("chat") as HTMLElement;
const metaEl = document.getElementById("file-meta") as HTMLElement;
const fileInput = document.getElementById("file-input") as HTMLInputElement;
const openBtn = document.getElementById("open-filepicker") as HTMLButtonElement;
const dropzone = document.getElementById("dropzone") as HTMLElement;

let lastPickerId = "codex-session-viewer-picker";

function setBusy(busy: boolean) {
  chatEl.setAttribute("aria-busy", busy ? "true" : "false");
}

function clearChat() {
  chatEl.innerHTML = "";
}

type RenderMode = "plain" | "markdown";

function renderChat(messages: ChatMessage[]) {
  clearChat();
  for (const m of messages) {
    const row = document.createElement("div");
    row.className = `row ${m.role}`;
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    const supportsMd = looksLikeMarkdown(m.text);
    const defaultMode: RenderMode = supportsMd ? "markdown" : "plain";
    bubble.dataset.mode = defaultMode;
    bubble.dataset.msgId = m.id;
    applyBubbleContent(bubble, m, defaultMode);

    if (supportsMd) {
      bubble.title = "Click to toggle Markdown/plain";
      bubble.style.cursor = "pointer";
      bubble.addEventListener("click", () => {
        const current = (bubble.dataset.mode as RenderMode) || "plain";
        const next: RenderMode = current === "markdown" ? "plain" : "markdown";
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

function applyBubbleContent(el: HTMLElement, msg: ChatMessage, mode: RenderMode) {
  if (mode === "markdown") {
    el.classList.add("markdown");
    el.innerHTML = renderMarkdownSafe(msg.text);
  } else {
    el.classList.remove("markdown");
    el.textContent = msg.text;
  }
}

function scrollToBottom() {
  chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: "instant" as ScrollBehavior });
}

function formatTimestamp(ts?: string): string {
  if (!ts) return "";
  try {
    const d = new Date(ts);
    return d.toLocaleString();
  } catch {
    return ts;
  }
}

async function handleFile(file: File) {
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
  if (f) handleFile(f);
});

openBtn.addEventListener("click", async () => {
  // Best-effort File System Access API. We cannot force an absolute path for security reasons.
  // We provide an id to improve persistence of the last used directory.
  const supportsPicker = "showOpenFilePicker" in window;
  if (!supportsPicker) {
    fileInput.click();
    return;
  }
  try {
    // @ts-ignore - TS doesn't know the exact types in all browsers
    const handles: FileSystemFileHandle[] = await window.showOpenFilePicker({
      id: lastPickerId,
      multiple: false,
      excludeAcceptAllOption: true,
      startIn: ("documents" as any), // well-known dir; real absolute paths are not allowed
      types: [
        {
          description: "JSON Lines",
          accept: { "application/json": [".jsonl"], "text/plain": [".jsonl"] },
        },
      ],
    });
    const file = await handles[0].getFile();
    await handleFile(file);
  } catch (err: any) {
    if (err?.name !== "AbortError") {
      console.warn("File picker failed, falling back to input", err);
      fileInput.click();
    }
  }
});

// Drag & drop support
;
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
  const dt = (e as DragEvent).dataTransfer;
  if (!dt) return;
  const file = dt.files?.[0];
  if (file && file.name.endsWith(".jsonl")) handleFile(file);
});

// Initial hint
metaEl.textContent = "No file loaded • Choose or drop a .jsonl";
