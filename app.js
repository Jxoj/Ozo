const DEFAULT_FACE_PACK = {
  format: "ozo-face-pack",
  version: 1,
  id: "ozo-classic",
  name: "Ozo Classic",
  styles: "faces.css",
  faces: [
    { tag: "Idle", expression: "idle", caption: "Here and ready to chat", background: "#0075ff" },
    { tag: "Happy", expression: "happy", caption: "A little extra sunshine", background: "#0075ff" },
    { tag: "Sad", expression: "sad", caption: "Here with you", background: "#0075ff" },
    { tag: "Angry", expression: "angry", caption: "Feeling fired up", background: "#0075ff" },
    { tag: "Anxious", expression: "anxious", caption: "A little on edge", background: "#0075ff" },
    { tag: "Confused", expression: "confused", caption: "Thinking that through", background: "#0075ff" },
    { tag: "Frightened", expression: "frightened", caption: "That caught me off guard", background: "#0075ff" },
    { tag: "Scared", expression: "scared", caption: "A little startled", background: "#0075ff" },
    { tag: "Sweating", expression: "sweating", caption: "Whew, that's a tough one", background: "#0075ff" },
    { tag: "Scrutinizing", expression: "scrutinizing", caption: "Taking a closer look", background: "#0075ff" },
    { tag: "Silly", expression: "silly", caption: "In a playful mood", background: "#0075ff" },
    { tag: "Surprised", expression: "surprised", caption: "Didn't see that coming", background: "#0075ff" },
    { tag: "Whistling", expression: "whistling", caption: "Just humming along", background: "#0075ff" },
    { tag: "Glitchy", expression: "glitchy", caption: "A tiny brain freeze", background: "#0075ff" },
    { tag: "Gaming", expression: "gaming", caption: "Playing Breakblocks", background: "#0075ff" },
    { tag: "Ping Pong", expression: "pingpong", caption: "Playing Ping Pong", background: "#0075ff" },
    { tag: "Intruder", expression: "intruder", caption: "Something feels off", background: "#0075ff" },
    { tag: "Christmas", expression: "christmas", caption: "A little holiday cheer", background: "linear-gradient(116deg, #00ff00 0 48%, #ff0000 48% 100%)" },
    { tag: "Halloween", expression: "halloween", caption: "A spooky little mood", background: "#ff941e" },
    { tag: "Thanksgiving", expression: "thanksgiving", caption: "Feeling thankful", background: "#a85b00" },
  ],
};

function normalizeFaceTag(tag) {
  return tag.toLowerCase().replace(/[\s_-]+/g, "");
}

function indexFacePack(pack) {
  return new Map(pack.faces.map((face) => [normalizeFaceTag(face.tag), face]));
}

function validateFacePack(pack) {
  if (pack?.format !== "ozo-face-pack" || pack.version !== 1) {
    throw new Error("Use an Ozo face-pack manifest with format ozo-face-pack and version 1.");
  }
  if (typeof pack.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pack.id) ||
    typeof pack.name !== "string" || !pack.name.trim()) {
    throw new Error("The pack needs a name and a lowercase, hyphenated id.");
  }
  if (typeof pack.styles !== "string" || !/^[\w.-]+\.css$/i.test(pack.styles)) {
    throw new Error("The manifest must name a CSS file beside it in the pack.");
  }
  if (!Array.isArray(pack.faces) || pack.faces.length < 1 || pack.faces.length > 64) {
    throw new Error("A face pack must define between 1 and 64 faces.");
  }

  const seenTags = new Set();
  const seenExpressions = new Set();
  const faces = pack.faces.map((face) => {
    if (!face || typeof face !== "object" || Array.isArray(face)) {
      throw new Error("Every face definition must be a JSON object.");
    }
    if (typeof face.tag !== "string" || !/^[a-z0-9][a-z0-9 _-]{0,31}$/i.test(face.tag)) {
      throw new Error("Each face needs a short tag using letters, numbers, spaces, hyphens, or underscores.");
    }
    if (typeof face.expression !== "string" || !/^[a-z0-9][a-z0-9-]{0,31}$/i.test(face.expression)) {
      throw new Error(`The ${face.tag} face needs a lowercase CSS expression id.`);
    }
    const tagKey = normalizeFaceTag(face.tag);
    const expressionKey = face.expression.toLowerCase();
    if (seenTags.has(tagKey) || seenExpressions.has(expressionKey)) {
      throw new Error("Face tags and expression ids must be unique within the pack.");
    }
    seenTags.add(tagKey);
    seenExpressions.add(expressionKey);

    const background = face.background ?? pack.background ?? "#0075ff";
    if (typeof background !== "string" || background.length > 200 ||
      /[;{}]|url\s*\(|var\s*\(/i.test(background) || !CSS.supports("background", background)) {
      throw new Error(`The ${face.tag} face has an unsupported background value.`);
    }
    return {
      tag: face.tag,
      expression: face.expression,
      caption: typeof face.caption === "string" ? face.caption : face.tag,
      background,
    };
  });
  return { ...pack, name: pack.name.trim(), faces };
}

const API_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODEL_LIST_URL = "https://openrouter.ai/api/v1/models";
const OPENROUTER_KEY_PREFIX = "sk-or-v1-";

class OpenRouterHttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "OpenRouterHttpError";
    this.status = status;
  }
}

function normalizeOpenRouterKey(key) {
  const suffix = key.trim().replace(/^sk-or-v1-/i, "");
  return `${OPENROUTER_KEY_PREFIX}${suffix}`;
}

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
const keyFileInput = document.querySelector("#key-file");
const facePackInput = document.querySelector("#face-pack-files");
const facePackStatus = document.querySelector("#face-pack-status");
const facePackStyles = document.querySelector("#face-pack-styles");
const restoreFacePackButton = document.querySelector("#restore-face-pack");
const settingsPageTitle = document.querySelector("#settings-page-title");
const keyFileName = document.querySelector("#key-file-name");
const facePackFileNames = document.querySelector("#face-pack-file-names");
const showRawResponseButton = document.querySelector("#show-raw-response");
const rawResponseOutput = document.querySelector("#raw-response-output");
const settingsTabs = [...document.querySelectorAll("[data-settings-tab]")];
const settingsPages = [...document.querySelectorAll("[data-settings-page]")];
const workspace = document.querySelector(".workspace");

let apiKey = "";
let conversation = [];
let latestRawResponse = "";
let faceSequenceTimer;
let busy = false;
let activeFacePack = DEFAULT_FACE_PACK;
let faceTagMap = indexFacePack(DEFAULT_FACE_PACK);
let importedStylesUrl = "";
let thinkingGameIndex = 0;

function setConnectionStatus(text, state = "pending") {
  connectionStatus.textContent = text;
  connectionStatus.closest(".connection-status").dataset.state = state;
}

function showSettingsPage(name) {
  settingsTabs.forEach((tab) => {
    const active = tab.dataset.settingsTab === name;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-pressed", String(active));
  });
  settingsPages.forEach((page) => {
    page.hidden = page.dataset.settingsPage !== name;
  });
  settingsPageTitle.textContent = {
    connection: "Connection",
    faces: "Face pack",
    developer: "Developer mode",
  }[name] ?? "Connection";
}

function getFaceDefinition(tag) {
  return faceTagMap.get(normalizeFaceTag(tag));
}

function getDefaultFaceTag() {
  return getFaceDefinition("Idle")?.tag ?? activeFacePack.faces[0]?.tag;
}

function getThinkingFaceTag() {
  const gameTags = ["Ping Pong", "Gaming"]
    .map((tag) => getFaceDefinition(tag)?.tag)
    .filter(Boolean);
  if (!gameTags.length) return getDefaultFaceTag();
  const tag = gameTags[thinkingGameIndex % gameTags.length];
  thinkingGameIndex += 1;
  return tag;
}

function createSystemPrompt() {
  const availableTags = activeFacePack.faces.map((face) => `[${face.tag}]`).join(", ");
  const gameGuidance = [
    getFaceDefinition("Gaming") && "[Gaming] means playing Breakblocks",
    getFaceDefinition("Ping Pong") && "[Ping Pong] means playing table tennis",
  ].filter(Boolean).join(" and ");
  return `You are Ozo, the first AI with a face. Control your face with the exact bracket tags listed below. Put matching tags naturally in your response, for example: "Hey, I'm happy[Happy]!" A face tag also selects that face's app background. Choose expressions that fit what you are saying and never explain the tags. ${gameGuidance ? `${gameGuidance}. ` : ""}Reply in Markdown and keep responses short unless the user asks for detail. Use exactly one appropriate face tag in a short reply. Longer replies may use up to five appropriate tags, but never more than five. Available tags: ${availableTags}.`;
}

function setFace(face) {
  const definition = getFaceDefinition(face);
  if (!definition) return;
  clearTimeout(faceSequenceTimer);
  faceLabel.textContent = definition.tag;
  stageCaption.textContent = definition.caption;
  faceElement.dataset.facePack = activeFacePack.id;
  faceElement.dataset.expression = definition.expression;
  faceElement.setAttribute("aria-label", `Ozo's ${definition.tag.toLowerCase()} face`);
  document.documentElement.style.setProperty("--ozo-page-background", definition.background);
  document.documentElement.style.setProperty("--ozo-face-background", definition.background);
}

function activateFacePack(pack) {
  activeFacePack = pack;
  faceTagMap = indexFacePack(pack);
  faceElement.dataset.facePack = pack.id;
  facePackStatus.textContent = `${pack.name} is active.`;
  setFace(getFaceDefinition(faceLabel.textContent)?.tag ?? getDefaultFaceTag());
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function renderMarkdown(markdown) {
  const codeBlocks = [];
  let html = escapeHtml(markdown).replace(/```([\w.+-]*)[ \t]*\r?\n([\s\S]*?)```/g, (_match, language, code) => {
    const block = `<pre><code${language ? ` class="language-${language}"` : ""}>${code}</code></pre>`;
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

function parseAssistantResponse(answer) {
  const markers = [];
  const segments = answer.split(/(```[\s\S]*?```|`[^`\n]*`)/g);
  const displayText = segments.map((segment, index) => {
    if (index % 2) return segment;
    return segment.replace(/\[([^\]]+)\]/g, (tag, face) => {
      const definition = getFaceDefinition(face);
      if (!definition) return tag;
      markers.push(definition.tag);
      return "";
    });
  }).join("").trim();
  return { displayText, markers: markers.slice(0, 5) };
}

function addCopyButton(container, text) {
  const button = document.createElement("button");
  button.className = "copy-response";
  button.type = "button";
  button.textContent = "Copy";
  button.setAttribute("aria-label", "Copy response");
  button.addEventListener("click", async () => {
    try {
      const clipboard = navigator.clipboard;
      if (!clipboard?.writeText) throw new Error("Clipboard access is unavailable in this browser.");
      await clipboard.writeText(text);
      button.textContent = "Copied";
      button.setAttribute("aria-label", "Response copied");
      window.setTimeout(() => {
        button.textContent = "Copy";
        button.setAttribute("aria-label", "Copy response");
      }, 1400);
    } catch (error) {
      console.error("Could not copy the Ozo response:", error);
      button.textContent = "Copy failed";
      button.setAttribute("aria-label", "Copy failed");
      window.setTimeout(() => {
        button.textContent = "Copy";
        button.setAttribute("aria-label", "Copy response");
      }, 1800);
    }
  });
  container.append(button);
}

function createMessage(role, text, { typing = false } = {}) {
  workspace.classList.add("has-conversation");
  welcomeMessage.hidden = true;
  const row = document.createElement("div");
  row.className = `message-row ${role}`;
  let body = row;
  if (role === "assistant") {
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = "✦";
    body = document.createElement("div");
    body.className = "assistant-message-body";
    row.append(avatar, body);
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
  body.append(content);
  if (role === "assistant" && !typing) addCopyButton(body, text);
  messages.append(row);
  messages.scrollTop = messages.scrollHeight;
  return { row, content, body };
}

function playFaceSequence(markers) {
  clearTimeout(faceSequenceTimer);
  let index = 0;
  const showNext = () => {
    if (index >= markers.length) {
      faceSequenceTimer = window.setTimeout(() => setFace(getDefaultFaceTag()), 2200);
      return;
    }
    setFace(markers[index++]);
    faceSequenceTimer = window.setTimeout(showNext, 850);
  };
  showNext();
}

function openSettings() {
  settingsError.textContent = "";
  showSettingsPage("connection");
  if (!settingsDialog.open) settingsDialog.showModal();
  window.setTimeout(() => apiKeyInput.focus(), 0);
}

async function loadLocalKey() {
  const errors = [];
  for (const filename of ["./keys.json", "./key.json"]) {
    try {
      const response = await fetch(filename, { cache: "no-store" });
      if (response.status === 404) continue;
      if (!response.ok) throw new Error(`${filename} returned ${response.status}`);
      apiKey = readApiKey(await response.json());
      setConnectionStatus("Key loaded · unverified");
      return;
    } catch (error) {
      errors.push(error.message);
    }
  }
  connectionStatus.textContent = "Add key in Settings";
  if (errors.length) console.warn("Could not load a local OpenRouter key file:", errors.join(" "));
}

let defaultFacePack = DEFAULT_FACE_PACK;

async function loadDefaultFacePack() {
  try {
    const response = await fetch("./face-packs/ozo-classic/pack.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Ozo Classic manifest returned ${response.status}`);
    defaultFacePack = validateFacePack(await response.json());
    if (activeFacePack.id === DEFAULT_FACE_PACK.id) activateFacePack(defaultFacePack);
  } catch (error) {
    console.error("Could not load the Ozo Classic face-pack manifest:", error);
    facePackStatus.textContent = "Could not load Ozo Classic. Check the face-packs folder.";
  }
}

function replaceFacePackStylesheet(href) {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      facePackStyles.removeEventListener("load", onLoad);
      facePackStyles.removeEventListener("error", onError);
      reject(new Error("The face-pack CSS did not finish loading."));
    }, 5000);
    const onLoad = () => {
      window.clearTimeout(timeout);
      facePackStyles.removeEventListener("error", onError);
      resolve();
    };
    const onError = () => {
      window.clearTimeout(timeout);
      facePackStyles.removeEventListener("load", onLoad);
      reject(new Error("The face-pack CSS could not be loaded."));
    };
    facePackStyles.addEventListener("load", onLoad, { once: true });
    facePackStyles.addEventListener("error", onError, { once: true });
    facePackStyles.href = href;
  });
}

async function importFacePack(files) {
  if (files.length !== 2) throw new Error("Choose exactly one JSON manifest and its matching CSS file.");
  const manifestFile = files.find((file) => file.name.toLowerCase().endsWith(".json"));
  const cssFile = files.find((file) => file.name.toLowerCase().endsWith(".css"));
  if (!manifestFile || !cssFile) throw new Error("Choose exactly one .json manifest and one .css file.");
  if (manifestFile.size > 256_000 || cssFile.size > 256_000) {
    throw new Error("Face-pack files must each be smaller than 256 KB.");
  }

  const [manifestText, cssText] = await Promise.all([manifestFile.text(), cssFile.text()]);
  const pack = validateFacePack(JSON.parse(manifestText));
  if (cssFile.name.toLowerCase() !== pack.styles.toLowerCase()) {
    throw new Error(`Choose the CSS file named "${pack.styles}" in the manifest.`);
  }
  if (/@import\b|url\s*\(/i.test(cssText)) {
    throw new Error("Face-pack CSS cannot load external styles or resources.");
  }
  if (!cssText.includes(`[data-face-pack="${pack.id}"]`)) {
    throw new Error(`Scope CSS selectors to [data-face-pack="${pack.id}"].`);
  }
  if (typeof CSSStyleSheet === "function" && CSSStyleSheet.prototype.replaceSync) {
    const stylesheet = new CSSStyleSheet();
    stylesheet.replaceSync(cssText);
    if (!stylesheet.cssRules.length) throw new Error("The CSS file does not contain any styles.");
  }

  const nextStylesUrl = URL.createObjectURL(new Blob([cssText], { type: "text/css" }));
  const previousStylesUrl = facePackStyles.href;
  try {
    await replaceFacePackStylesheet(nextStylesUrl);
  } catch (error) {
    facePackStyles.href = previousStylesUrl;
    URL.revokeObjectURL(nextStylesUrl);
    throw error;
  }
  if (importedStylesUrl) URL.revokeObjectURL(importedStylesUrl);
  importedStylesUrl = nextStylesUrl;
  activateFacePack(pack);
}

async function restoreDefaultFacePack() {
  const defaultStylesHref = "./face-packs/ozo-classic/faces.css";
  if (importedStylesUrl) {
    await replaceFacePackStylesheet(defaultStylesHref);
    URL.revokeObjectURL(importedStylesUrl);
    importedStylesUrl = "";
  }
  activateFacePack(defaultFacePack);
}

function readApiKey(payload) {
  const candidate = typeof payload === "string" ? payload : payload?.apiKey ?? payload?.key;
  if (typeof candidate !== "string" || !candidate.trim()) {
    throw new Error("The JSON file must contain a non-empty apiKey or key string.");
  }
  return normalizeOpenRouterKey(candidate);
}

async function loadKeyFile(file) {
  try {
    if (file.size > 64_000) throw new Error("The key JSON file must be smaller than 64 KB.");
    const key = readApiKey(JSON.parse(await file.text()));
    apiKey = key;
    setConnectionStatus("Key loaded · unverified");
    settingsError.textContent = "";
    keyFileName.textContent = file.name;
    keyFileInput.value = "";
    settingsDialog.close();
  } catch (error) {
    settingsError.textContent = `Could not load that key file. ${error.message}`;
    keyFileInput.value = "";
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
  setFace(getThinkingFaceTag());
  const typing = createMessage("assistant", "", { typing: true });

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${normalizeOpenRouterKey(apiKey)}`,
        "Content-Type": "application/json",
        "HTTP-Referer": window.location.href,
        "X-Title": "Ozo",
      },
      body: JSON.stringify({
        model: modelSelect.value,
        messages: [{ role: "system", content: createSystemPrompt() }, ...conversation],
        temperature: 0.8,
        max_tokens: 700,
      }),
    });
    let result;
    try {
      result = await response.json();
    } catch {
      if (response.ok) throw new Error("OpenRouter returned an unreadable response.");
      result = {};
    }
    if (response.status === 401) {
      setConnectionStatus("401 · key rejected", "rejected");
      throw new OpenRouterHttpError(401, "The key file loaded, but OpenRouter rejected this credential. Check that the key is active and copied exactly in Settings.");
    }
    if (!response.ok) {
      const detail = result?.error?.message || `OpenRouter returned ${response.status}`;
      throw new OpenRouterHttpError(response.status, detail);
    }
    setConnectionStatus("Connected · OpenRouter", "connected");
    const answer = result.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) throw new Error("OpenRouter returned an empty response.");

    conversation.push({ role: "assistant", content: answer });
    latestRawResponse = answer;
    showRawResponseButton.disabled = false;
    if (!rawResponseOutput.hidden) rawResponseOutput.textContent = answer;
    const { displayText, markers } = parseAssistantResponse(answer);
    const visibleText = displayText || "I'm here with you.";
    typing.content.innerHTML = renderMarkdown(visibleText);
    addCopyButton(typing.body, visibleText);
    if (markers.length) playFaceSequence(markers);
    else setFace(getDefaultFaceTag());
  } catch (error) {
    typing.row.remove();
    conversation.pop();
    let title = "I couldn't reach OpenRouter.";
    if (error instanceof OpenRouterHttpError) {
      title = error.status === 401 ? "OpenRouter rejected the key (401)." : `OpenRouter returned ${error.status}.`;
    }
    createMessage("assistant", `**${title}** ${error.message}`);
    setFace(getFaceDefinition("Confused")?.tag ?? getDefaultFaceTag());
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
showRawResponseButton.addEventListener("click", () => {
  const isOpening = rawResponseOutput.hidden;
  if (isOpening) rawResponseOutput.textContent = latestRawResponse;
  rawResponseOutput.hidden = !isOpening;
  showRawResponseButton.textContent = isOpening ? "Hide raw response" : "Show raw response";
  showRawResponseButton.setAttribute("aria-expanded", String(isOpening));
});
settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const candidate = apiKeyInput.value.trim();
  if (!candidate) {
    settingsError.textContent = "Paste your OpenRouter API key to continue.";
    apiKeyInput.focus();
    return;
  }
  apiKey = normalizeOpenRouterKey(candidate);
  setConnectionStatus("Key loaded · unverified");
  apiKeyInput.value = "";
  settingsDialog.close();
  settingsError.textContent = "";
});

keyFileInput.addEventListener("change", () => {
  const [file] = keyFileInput.files;
  if (file) void loadKeyFile(file);
});

settingsTabs.forEach((tab) => {
  tab.addEventListener("click", () => showSettingsPage(tab.dataset.settingsTab));
});

facePackInput.addEventListener("change", async () => {
  const files = [...facePackInput.files];
  if (!files.length) return;
  facePackFileNames.textContent = files.map((file) => file.name).join(" · ");
  facePackStatus.textContent = "Loading face pack...";
  try {
    await importFacePack(files);
  } catch (error) {
    facePackStatus.textContent = `Face pack was not loaded. ${error.message}`;
  } finally {
    facePackInput.value = "";
  }
});

restoreFacePackButton.addEventListener("click", async () => {
  try {
    await restoreDefaultFacePack();
  } catch (error) {
    facePackStatus.textContent = `Could not restore Ozo Classic. ${error.message}`;
  }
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
  latestRawResponse = "";
  showRawResponseButton.disabled = true;
  showRawResponseButton.textContent = "Show raw response";
  showRawResponseButton.setAttribute("aria-expanded", "false");
  rawResponseOutput.hidden = true;
  rawResponseOutput.textContent = "";
  messages.replaceChildren(welcomeMessage);
  welcomeMessage.hidden = false;
  workspace.classList.remove("has-conversation");
  input.value = "";
  input.style.height = "auto";
  setFace(getDefaultFaceTag());
});

void loadLocalKey();
void loadDefaultFacePack();
void loadFreeModels();
