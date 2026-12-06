import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { SETTINGS_KEY, DEFAULT_SETTINGS, sanitizeSettings } from "./transition.js";

const root = document.querySelector("#app");

function render(message) {
  root.innerHTML = '<header><div><span class="eyebrow">SISTEMA DE CENA</span><h1>Cortina Cinematográfica</h1></div><span class="status">MESTRE</span></header>' +
    '<p class="message"' + (message ? "" : " hidden") + '>' + (message || "") + '</p>' +
    '<form id="settings">' +
      '<section><h2>Ao revelar</h2>' +
        '<label>Duração <output id="duration-in-value"></output><input id="duration-in" name="duration-in" type="range" min="100" max="6000" step="50"></label>' +
      '</section>' +
      '<section><h2>Ao ocultar</h2>' +
        '<label>Duração <output id="duration-out-value"></output><input id="duration-out" name="duration-out" type="range" min="100" max="6000" step="50"></label>' +
      '</section>' +
      '<section class="sound-section"><h2>Áudio</h2>' +
        '<label class="check"><input id="sound-enabled" name="sound-enabled" type="checkbox"> Ativar efeitos sonoros</label>' +
        '<label>Volume <output id="volume-value"></output><input id="volume" name="volume" type="range" min="0" max="100" step="1"></label>' +
        '<div class="sound-actions"><button type="button" class="secondary" id="test-hide">Testar ocultar</button><button type="button" class="secondary" id="test-reveal">Testar revelar</button></div>' +
      '</section>' +
      '<button class="save" type="submit">Salvar configurações</button>' +
      '<p class="footnote">Transição única de opacidade linear. As configurações são compartilhadas na sala.</p>' +
    '</form>';

  const form = root.querySelector("#settings");
  form.elements["duration-in"].value = currentSettings.durationIn;
  form.elements["duration-out"].value = currentSettings.durationOut;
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
      const button = root.querySelector(".save");
      button.textContent = "Salvo";
      window.setTimeout(() => {
        const currentButton = root.querySelector(".save");
        if (currentButton) currentButton.textContent = "Salvar configurações";
      }, 1500);
    } catch (error) {
      const note = root.querySelector(".message");
      note.hidden = false;
      note.textContent = "Falha ao salvar: " + error.message;
    }
  });

  root.querySelector("#test-hide").addEventListener("click", () => testSound("hide"));
  root.querySelector("#test-reveal").addEventListener("click", () => testSound("reveal"));
}

let currentSettings = sanitizeSettings(DEFAULT_SETTINGS);

function collectSettings() {
  const form = root.querySelector("#settings");
  return sanitizeSettings({
    durationIn: form.elements["duration-in"].value,
    durationOut: form.elements["duration-out"].value,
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
