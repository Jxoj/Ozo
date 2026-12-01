const SYSTEM_PROMPT = `You are Ozo, the first AI with a face. You control your animated face through emotion tags in square brackets. Put a matching tag naturally anywhere in your response, for example: "Hey, I'm happy[Happy]!" The matching face is shown to the user as soon as the tag appears. Choose expressions that fit what you are saying; never explain the tags. Reply in Markdown, keep responses short unless the user asks for detail, and include at least five face tags across every response. Available tags: [Idle], [Happy], [Sad], [Angry], [Confused], [Scared], [Sweating], [Scrutinizing], [Silly], [Surprised], [Whistling], [Glitchy], [Gaming], and [Ping Pong].`;

const FACE_TAGS = {
  idle: "Idle",
  happy: "Happy",
  sad: "Sad",
  angry: "Angry",
  confused: "Confused",
  scared: "Scared",
  sweating: "Sweating",
  scrutinizing: "Scrutinizing",
  silly: "Silly",
  surprised: "Surprised",
  whistling: "Whistling",
  glitchy: "Glitchy",
  gaming: "Gaming",
  pingpong: "Ping Pong",
  "ping pong": "Ping Pong",
};

const API_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODEL_LIST_URL = "https://openrouter.ai/api/v1/models";
const faceElement = document.querySelector("#ozo-face");
const faceLabel = document.querySelector("#face-label");
const stageCaption = document.querySelector("#stage-caption-text");
const connectionStatus = document.querySelector("#connection-status span:last-child");
const messages = document.querySelector("#messages");
const welcomeMessage = document.querySelector("#welcome-message");
const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const sendButton = document.querySelector("#send-button");
const modelSelect = document.querySelector("#model-select");
const settingsDialog = document.querySelector("#settings-dialog");
const settingsForm = document.querySelector("#settings-form");
const apiKeyInput = document.querySelector("#api-key");
const settingsError = document.querySelector("#settings-error");

let apiKey = "";
let conversation = [];
let faceSequenceTimer;
let busy = false;

const faceCaptions = {
  Idle: "Here and ready to chat",
  Happy: "A little extra sunshine",
  Sad: "Here with you",
  Angry: "Feeling fired up",
  Confused: "Thinking that through",
  Scared: "A little startled",
  Sweating: "Whew, that's a tough one",
  Scrutinizing: "Taking a closer look",
  Silly: "In a playful mood",
  Surprised: "Didn't see that coming",
  Whistling: "Just humming along",
  Glitchy: "A tiny brain freeze",
  Gaming: "Game face: on",
  "Ping Pong": "Bouncing ideas around",
};

function setFace(face) {
  const tag = Object.entries(FACE_TAGS).find(([, label]) => label === face)?.[0];
  if (!tag) return;
  clearTimeout(faceSequenceTimer);
  faceLabel.textContent = face;
  stageCaption.textContent = faceCaptions[face] ?? "Here and ready to chat";
  faceElement.dataset.expression = tag.replaceAll(" ", "");
  faceElement.setAttribute("aria-label", `Ozo's ${face.toLowerCase()} face`);
  faceElement.classList.remove("is-listening");
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function renderMarkdown(markdown) {
  const codeBlocks = [];
  let html = escapeHtml(markdown).replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_match, language, code) => {
    const block = `<pre><code${language ? ` class="language-${language}"` : ""}>${code.trimEnd()}</code></pre>`;
    codeBlocks.push(block);
    return `\u0000${codeBlocks.length - 1}\u0000`;
  });
  const inlineCode = [];
  html = html.replace(/`([^`\n]+)`/g, (_match, code) => {
    inlineCode.push(`<code>${code}</code>`);
    return `\u0001${inlineCode.length - 1}\u0001`;
  });

  const lines = html.split("\n");
  const output = [];
  let listType = "";
  const closeList = () => {
    if (listType) output.push(`</${listType}>`);
    listType = "";
  };
  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const listItem = line.match(/^\s*([-*]|\d+\.)\s+(.+)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      output.push(`<h${level}>${heading[2]}</h${level}>`);
    } else if (listItem) {
      const type = /^\s*\d/.test(line) ? "ol" : "ul";
      if (listType && listType !== type) closeList();
      if (!listType) {
        listType = type;
        output.push(`<${type}>`);
      }
      output.push(`<li>${listItem[2]}</li>`);
    } else {
      closeList();
      if (!line.trim()) output.push("");
      else if (/^\u0000\d+\u0000$/.test(line)) output.push(line);
      else if (/^&gt;\s?/.test(line)) output.push(`<blockquote>${line.replace(/^&gt;\s?/, "")}</blockquote>`);
      else output.push(`<p>${line}</p>`);
    }
  }
  closeList();

  html = output.join("\n")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/~~(.+?)~~/g, "<del>$1</del>")
    .replace(/\u0001(\d+)\u0001/g, (_match, index) => inlineCode[Number(index)])
    .replace(/\u0000(\d+)\u0000/g, (_match, index) => codeBlocks[Number(index)]);
  return html;
}

function createMessage(role, text, { typing = false } = {}) {
  welcomeMessage.hidden = true;
  const row = document.createElement("div");
  row.className = `message-row ${role}`;
  if (role === "assistant") {
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = "✦";
    row.append(avatar);
  }
  const content = document.createElement("div");
  content.className = "message-content";
  if (typing) {
    content.innerHTML = '<div class="typing-dots" aria-label="Ozo is thinking"><span></span><span></span><span></span></div>';
  } else if (role === "assistant") {
    content.innerHTML = renderMarkdown(text);
  } else {
    content.textContent = text;
  }
  row.append(content);
  messages.append(row);
  messages.scrollTop = messages.scrollHeight;
  return { row, content };
}

function playFaceSequence(markers) {
  clearTimeout(faceSequenceTimer);
  let index = 0;
  const showNext = () => {
    if (index >= markers.length) {
      faceSequenceTimer = window.setTimeout(() => setFace("Idle"), 2200);
      return;
    }
    setFace(markers[index++]);
    faceSequenceTimer = window.setTimeout(showNext, 850);
  };
  showNext();
}

function openSettings() {
  settingsError.textContent = "";
  if (!settingsDialog.open) settingsDialog.showModal();
  window.setTimeout(() => apiKeyInput.focus(), 0);
}

async function loadLocalKey() {
  try {
    const response = await fetch("./keys.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`keys.json returned ${response.status}`);
    const credentials = await response.json();
    if (typeof credentials.apiKey !== "string" || !credentials.apiKey.trim()) {
      throw new Error("keys.json must contain a non-empty apiKey string.");
    }
    apiKey = credentials.apiKey.trim();
    connectionStatus.textContent = "Connected · OpenRouter";
  } catch (error) {
    console.warn("Could not load a local OpenRouter key; use API settings to enter one.", error);
  }
}

async function loadFreeModels() {
  try {
    const response = await fetch(MODEL_LIST_URL);
    if (!response.ok) throw new Error(`Model list returned ${response.status}`);
    const { data } = await response.json();
    const freeModels = data
      .filter((model) => model.id.endsWith(":free"))
      .sort((a, b) => {
        const score = (model) => Number(model.benchmarks?.artificial_analysis?.intelligence_index) || 0;
        const arenaScore = (model) => Number(model.benchmarks?.design_arena?.find((item) => item.arena === "models")?.elo) || 0;
        return score(b) - score(a) || arenaScore(b) - arenaScore(a) || b.created - a.created;
      })
      .slice(0, 80);
    const autoOption = modelSelect.options[0];
    const options = freeModels.map((model) => {
      const option = document.createElement("option");
      option.value = model.id;
      option.textContent = model.name.replace(/: Free$/i, "");
      return option;
    });
    modelSelect.replaceChildren(autoOption, ...options);
  } catch (error) {
    console.warn("Could not load the current free model list; keeping OpenRouter Auto.", error);
  }
}

async function sendMessage() {
  const text = input.value.trim();
  if (!text || busy) return;
  if (!apiKey) {
    openSettings();
    settingsError.textContent = "Add your key to send this message.";
    return;
  }

  conversation.push({ role: "user", content: text });
  createMessage("user", text);
  input.value = "";
  input.style.height = "auto";
  busy = true;
  sendButton.disabled = true;
  faceElement.classList.add("is-listening");
  stageCaption.textContent = "Ozo is thinking...";
  const typing = createMessage("assistant", "", { typing: true });

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": window.location.href,
        "X-Title": "Ozo",
      },
      body: JSON.stringify({
        model: modelSelect.value,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...conversation],
        temperature: 0.8,
        max_tokens: 700,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      const detail = result.error?.message || `OpenRouter returned ${response.status}`;
      throw new Error(detail);
    }
    const answer = result.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) throw new Error("OpenRouter returned an empty response.");

    conversation.push({ role: "assistant", content: answer });
    const markers = [...answer.matchAll(/\[([^\]]+)\]/g)]
      .map((match) => FACE_TAGS[match[1].trim().toLowerCase()])
      .filter(Boolean);
    const displayText = answer.replace(/\[([^\]]+)\]/g, (tag, face) =>
      FACE_TAGS[face.trim().toLowerCase()] ? "" : tag,
    ).trim();
    typing.content.innerHTML = renderMarkdown(displayText || "I'm here with you.");
    if (markers.length) playFaceSequence(markers);
    else setFace("Idle");
  } catch (error) {
    typing.row.remove();
    conversation.pop();
    createMessage("assistant", `**I couldn't reach OpenRouter.** ${error.message}`);
    setFace("Confused");
    stageCaption.textContent = "Let's try that again";
  } finally {
    busy = false;
    sendButton.disabled = false;
    input.focus();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void sendMessage();
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelector("#settings-open").addEventListener("click", openSettings);
document.querySelector("#settings-close").addEventListener("click", () => settingsDialog.close());
settingsDialog.addEventListener("click", (event) => {
  if (event.target === settingsDialog) settingsDialog.close();
});
settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const candidate = apiKeyInput.value.trim();
  if (!candidate) {
    settingsError.textContent = "Paste your OpenRouter API key to continue.";
    apiKeyInput.focus();
    return;
  }
  apiKey = candidate;
  connectionStatus.textContent = "Connected · OpenRouter";
  apiKeyInput.value = "";
  settingsDialog.close();
  settingsError.textContent = "";
});

document.querySelectorAll(".suggestion").forEach((button) => {
  button.addEventListener("click", () => {
    input.value = button.textContent.trim();
    input.dispatchEvent(new Event("input"));
    if (!apiKey) openSettings();
    else form.requestSubmit();
    input.focus();
  });
});

document.querySelector("#new-chat").addEventListener("click", () => {
  conversation = [];
  messages.replaceChildren(welcomeMessage);
  welcomeMessage.hidden = false;
  input.value = "";
  input.style.height = "auto";
  setFace("Idle");
});

void loadLocalKey();
void loadFreeModels();
