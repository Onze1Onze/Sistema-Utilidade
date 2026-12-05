import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { SETTINGS_KEY, DEFAULT_SETTINGS, EFFECTS, sanitizeSettings } from "./transition.js";

const root = document.querySelector("#app");
const effectLabels = {
  fade: "Dissolver",
  dissolve: "Dissolução orgânica",
  scan: "Varredura",
  glitch: "Glitch digital",
  radial: "Expansão radial"
};

function optionMarkup(selected) {
  return EFFECTS.map((effect) =>
    '<option value="' + effect + '"' + (selected === effect ? " selected" : "") + '>' + effectLabels[effect] + '</option>'
  ).join("");
}

function render(message) {
  root.innerHTML = '<header><div><span class="eyebrow">SISTEMA DE CENA</span><h1>Cortina Cinematográfica</h1></div><span class="status">MESTRE</span></header>' +
    '<p class="message"' + (message ? "" : " hidden") + '>' + (message || "") + '</p>' +
    '<form id="settings">' +
      '<section><h2>Ao revelar</h2>' +
        '<label>Duração <output id="duration-in-value"></output><input id="duration-in" name="duration-in" type="range" min="100" max="6000" step="50"></label>' +
        '<label>Efeito <select id="effect-in" name="effect-in">' + optionMarkup("dissolve") + '</select></label>' +
        '<div class="preview-row"><div class="sample" id="sample-in">OBJETO</div><button type="button" class="secondary" id="preview-in">Prévia</button></div>' +
      '</section>' +
      '<section><h2>Ao ocultar</h2>' +
        '<label>Duração <output id="duration-out-value"></output><input id="duration-out" name="duration-out" type="range" min="100" max="6000" step="50"></label>' +
        '<label>Efeito <select id="effect-out" name="effect-out">' + optionMarkup("fade") + '</select></label>' +
        '<div class="preview-row"><div class="sample" id="sample-out">OBJETO</div><button type="button" class="secondary" id="preview-out">Prévia</button></div>' +
      '</section>' +
      '<section class="sound-section"><h2>Áudio</h2>' +
        '<label class="check"><input id="sound-enabled" name="sound-enabled" type="checkbox"> Ativar efeitos sonoros</label>' +
        '<label>Volume <output id="volume-value"></output><input id="volume" name="volume" type="range" min="0" max="100" step="1"></label>' +
        '<div class="sound-actions"><button type="button" class="secondary" id="test-hide">Testar ocultar</button><button type="button" class="secondary" id="test-reveal">Testar revelar</button></div>' +
      '</section>' +
      '<button class="save" type="submit">Salvar configurações</button>' +
      '<p class="footnote">As configurações são compartilhadas na sala. Cada participante renderiza o efeito localmente.</p>' +
    '</form>';

  const form = root.querySelector("#settings");
  form.elements["duration-in"].value = currentSettings.durationIn;
  form.elements["duration-out"].value = currentSettings.durationOut;
  form.elements["effect-in"].value = currentSettings.effectIn;
  form.elements["effect-out"].value = currentSettings.effectOut;
  form.elements["sound-enabled"].checked = currentSettings.soundEnabled;
  form.elements.volume.value = Math.round(currentSettings.volume * 100);
  updateOutputs();

  form.addEventListener("input", updateOutputs);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const next = collectSettings();
    try {
      await OBR.room.setMetadata({ [SETTINGS_KEY]: next });
      currentSettings = next;
      root.querySelector(".save").textContent = "Salvo";
      window.setTimeout(() => {
        const button = root.querySelector(".save");
        if (button) button.textContent = "Salvar configurações";
      }, 1500);
    } catch (error) {
      const note = root.querySelector(".message");
      note.hidden = false;
      note.textContent = "Falha ao salvar: " + error.message;
    }
  });

  root.querySelector("#preview-in").addEventListener("click", () => preview("in"));
  root.querySelector("#preview-out").addEventListener("click", () => preview("out"));
  root.querySelector("#test-hide").addEventListener("click", () => testSound("hide"));
  root.querySelector("#test-reveal").addEventListener("click", () => testSound("reveal"));
}

let currentSettings = sanitizeSettings(DEFAULT_SETTINGS);

function collectSettings() {
  const form = root.querySelector("#settings");
  return sanitizeSettings({
    durationIn: form.elements["duration-in"].value,
    durationOut: form.elements["duration-out"].value,
    effectIn: form.elements["effect-in"].value,
    effectOut: form.elements["effect-out"].value,
    soundEnabled: form.elements["sound-enabled"].checked,
    volume: Number(form.elements.volume.value) / 100
  });
}

function updateOutputs() {
  const form = root.querySelector("#settings");
  const durationIn = root.querySelector("#duration-in-value");
  const durationOut = root.querySelector("#duration-out-value");
  const volume = root.querySelector("#volume-value");
  if (durationIn) durationIn.textContent = form.elements["duration-in"].value + " ms";
  if (durationOut) durationOut.textContent = form.elements["duration-out"].value + " ms";
  if (volume) volume.textContent = form.elements.volume.value + "%";
}

function preview(direction) {
  const sample = root.querySelector("#sample-" + direction);
  const settings = collectSettings();
  const effect = direction === "in" ? settings.effectIn : settings.effectOut;
  const duration = direction === "in" ? settings.durationIn : settings.durationOut;
  const entering = direction === "in";
  const keyframes = {
    fade: entering ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
    dissolve: entering ? [{ opacity: 0, filter: "blur(9px)" }, { opacity: 1, filter: "blur(0)" }] : [{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(9px)" }],
    scan: entering ? [{ clipPath: "inset(100% 0 0)" }, { clipPath: "inset(0 0 0)" }] : [{ clipPath: "inset(0 0 0)" }, { clipPath: "inset(0 0 100%)" }],
    glitch: entering ? [{ opacity: 0, transform: "translateX(12px) skewX(4deg)" }, { opacity: 1, transform: "translateX(0) skewX(0)" }] : [{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: "translateX(-12px) skewX(-4deg)" }],
    radial: entering ? [{ clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(75% at 50% 50%)" }] : [{ clipPath: "circle(75% at 50% 50%)" }, { clipPath: "circle(0% at 50% 50%)" }]
  };
  if (sample._animation) sample._animation.cancel();
  sample.style.opacity = entering ? "0" : "1";
  sample.style.clipPath = "none";
  sample._animation = sample.animate(keyframes[effect], {
    duration,
    easing: effect === "glitch" ? "steps(8,end)" : "cubic-bezier(.22,.72,.18,1)",
    fill: "forwards"
  });
}

function testSound(direction) {
  const sounds = { hide: "./assets/audio/whoosh.ogg", reveal: "./assets/audio/reveal.ogg" };
  const audio = new Audio(new URL(sounds[direction], window.location.href).href);
  audio.volume = collectSettings().volume;
  audio.play().catch(() => {
    const note = root.querySelector(".message");
    note.hidden = false;
    note.textContent = "O navegador bloqueou o áudio. Interaja com a extensão e tente novamente.";
  });
}

OBR.onReady(async () => {
  if (!OBR.isAvailable) {
    root.innerHTML = '<p class="message">Abra esta extensão dentro de uma sala do Owlbear Rodeo.</p>';
    return;
  }
  const role = await OBR.player.getRole();
  if (role !== "GM") {
    root.innerHTML = '<p class="message">Somente o Mestre pode configurar as transições.</p>';
    return;
  }
  try {
    const metadata = await OBR.room.getMetadata();
    currentSettings = sanitizeSettings(metadata[SETTINGS_KEY] || DEFAULT_SETTINGS);
    render("");
  } catch (error) {
    render("Não foi possível carregar as configurações: " + error.message);
  }
});