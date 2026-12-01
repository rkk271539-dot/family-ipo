import { INDIAN_CULTURES } from '../engine/constants.js';
import {
  BG_STYLES,
  EYE_COLORS,
  FACE_SHAPES,
  FACIAL_HAIR_STYLES,
  FEMALE_ACCESSORIES,
  FEMALE_HAIR_STYLES,
  FEMALE_OUTFITS,
  GLASSES_STYLES,
  HAIR_COLORS,
  LIP_COLORS_FEMALE,
  MALE_HAIR_STYLES,
  MALE_OUTFITS,
  OUTFIT_COLORS,
  SKIN_TONES,
  deriveTraitsFromSeed,
  renderPortraitHTML,
} from '../portrait/faceGen.js';
import { esc } from './format.js';

function prettyLabel(str) {
  return String(str)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Downscale and center-crop uploaded image file into a clean 160x160 JPEG DataURL
 * so portraits look sharp and fit easily inside localStorage saves.
 */
function cropImageFileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function createDefaultSetupModel() {
  return {
    seed: `2080-${Math.floor(1000 + Math.random() * 9000)}`,
    includeDaughter: true,
    activeCharTab: 'player', // 'player' | 'wife' | 'daughter'
    player: {
      name: 'Aarav Mehta',
      age: 37,
      culture: INDIAN_CULTURES[0],
      traits: deriveTraitsFromSeed('player_default', 'male'),
      photo: null,
    },
    wife: {
      name: 'Meera Mehta',
      age: 35,
      culture: INDIAN_CULTURES[0],
      traits: deriveTraitsFromSeed('wife_default', 'female'),
      photo: null,
    },
    daughter: {
      name: 'Ananya Mehta',
      age: 22,
      traits: deriveTraitsFromSeed('daughter_default', 'female'),
      photo: null,
    },
  };
}

export function mountSetupView(container, model, { hasSave, onLoadSave, onStartGame }) {
  const render = () => {
    const activeKey =
      model.activeCharTab === 'daughter' && !model.includeDaughter
        ? 'player'
        : model.activeCharTab;
    model.activeCharTab = activeKey;

    const char = model[activeKey];
    const isFemale = activeKey !== 'player';
    const t = char.traits;

    const selectRow = (label, field, options, isIndexList = false) => {
      const optsHtml = options
        .map((opt, idx) => {
          const val = isIndexList ? idx : opt;
          const text = isIndexList ? opt.name : prettyLabel(opt);
          const selected = String(t[field]) === String(val) ? 'selected' : '';
          return `<option value="${val}" ${selected}>${esc(text)}</option>`;
        })
        .join('');
      return `
        <label class="field-box">
          <span>${label}</span>
          <select data-trait-field="${field}" data-is-index="${isIndexList ? '1' : '0'}">${optsHtml}</select>
        </label>
      `;
    };

    container.innerHTML = `
      <div class="setup-shell">
        <header class="setup-hero">
          <div class="hero-top-row">
            <span class="badge badge-gold">STAKE LAW 2080</span>
            <span class="badge badge-danger">HARD · HIGH-IQ AI</span>
          </div>
          <h1>Family IPO <span class="accent-text">2080</span></h1>
        </header>

        <div class="setup-grid">
          <!-- Left: Household & Global Setup -->
          <section class="card setup-card">
            <h2 class="card-title">1. Household & World Setup</h2>

            <div class="household-choices">
              <button type="button" class="choice-card ${!model.includeDaughter ? 'active' : ''}" data-household="wife">
                <div class="choice-title">Option A: Wife Only</div>
                <div class="choice-desc">1 IPO in Week 7 (~25L target). Balanced hard challenge.</div>
              </button>
              <button type="button" class="choice-card ${model.includeDaughter ? 'active' : ''}" data-household="both">
                <div class="choice-title">Option B: Wife + Daughter (18+)</div>
                <div class="choice-desc">2 IPOs (~25L + ~75L). Severe cash pressure & elite AI rivalry.</div>
              </button>
            </div>

            <div class="setup-family-strip">
              <div class="mini-char ${activeKey === 'player' ? 'active' : ''}" data-select-char="player">
                <div class="avatar-ring">${renderPortraitHTML({ gender: 'male', seed: 'p', traits: model.player.traits, customPhoto: model.player.photo, size: 54 })}</div>
                <div>
                  <div class="mini-name">${esc(model.player.name)}</div>
                  <div class="mini-role">You · Age ${model.player.age}</div>
                </div>
              </div>
              <div class="mini-char ${activeKey === 'wife' ? 'active' : ''}" data-select-char="wife">
                <div class="avatar-ring">${renderPortraitHTML({ gender: 'female', seed: 'w', traits: model.wife.traits, customPhoto: model.wife.photo, size: 54 })}</div>
                <div>
                  <div class="mini-name">${esc(model.wife.name)}</div>
                  <div class="mini-role">Wife · Age ${model.wife.age}</div>
                </div>
              </div>
              ${
                model.includeDaughter
                  ? `<div class="mini-char ${activeKey === 'daughter' ? 'active' : ''}" data-select-char="daughter">
                      <div class="avatar-ring">${renderPortraitHTML({ gender: 'female', seed: 'd', traits: model.daughter.traits, customPhoto: model.daughter.photo, size: 54 })}</div>
                      <div>
                        <div class="mini-name">${esc(model.daughter.name)}</div>
                        <div class="mini-role">Daughter · Age ${model.daughter.age}</div>
                      </div>
                    </div>`
                  : ''
              }
            </div>

            <div class="seed-row">
              <label class="field-box flex-1">
                <span>World Seed</span>
                <input type="text" id="setup-seed" value="${esc(model.seed)}" />
              </label>
              <button type="button" class="btn btn-secondary" id="btn-rand-seed">New Seed</button>
            </div>

            <div class="setup-cta-row">
              <button type="button" class="btn btn-primary btn-lg flex-1" id="btn-start-game">
                Enter 2080 Economy →
              </button>
              ${
                hasSave
                  ? `<button type="button" class="btn btn-accent btn-lg" id="btn-load-save">Resume Saved Run</button>`
                  : ''
              }
            </div>
          </section>

          <!-- Right: Character Portrait & Photo Studio -->
          <section class="card setup-card">
            <div class="studio-header">
              <h2 class="card-title">2. Character & Face Studio</h2>
              <div class="pill-tabs">
                <button type="button" class="pill-btn ${activeKey === 'player' ? 'active' : ''}" data-select-char="player">You</button>
                <button type="button" class="pill-btn ${activeKey === 'wife' ? 'active' : ''}" data-select-char="wife">Wife</button>
                ${
                  model.includeDaughter
                    ? `<button type="button" class="pill-btn ${activeKey === 'daughter' ? 'active' : ''}" data-select-char="daughter">Daughter</button>`
                    : ''
                }
              </div>
            </div>

            <div class="studio-preview-row">
              <div class="studio-portrait-frame">
                ${renderPortraitHTML({
                  gender: isFemale ? 'female' : 'male',
                  seed: activeKey,
                  traits: char.traits,
                  customPhoto: char.photo,
                  size: 120,
                })}
              </div>
              <div class="studio-identity-fields">
                <label class="field-box">
                  <span>Full Name</span>
                  <input type="text" id="char-name-input" value="${esc(char.name)}" maxlength="30" />
                </label>
                <label class="field-box">
                  <span>Age (${activeKey === 'daughter' ? '18–26' : activeKey === 'wife' ? '24–46' : '24–58'})</span>
                  <input type="number" id="char-age-input" value="${char.age}" min="${activeKey === 'daughter' ? 18 : 24}" max="${activeKey === 'daughter' ? 26 : 58}" />
                </label>
                ${
                  activeKey !== 'daughter'
                    ? `<label class="field-box">
                        <span>Indian Heritage / Culture</span>
                        <select id="char-culture-select">
                          ${INDIAN_CULTURES.map(
                            (c) => `<option value="${esc(c)}" ${char.culture === c ? 'selected' : ''}>${esc(c)}</option>`
                          ).join('')}
                        </select>
                      </label>`
                    : ''
                }
                <div class="photo-btn-row">
                  <label class="btn btn-secondary btn-sm upload-label">
                    Upload Photo
                    <input type="file" id="char-photo-input" accept="image/*" hidden />
                  </label>
                  ${
                    char.photo
                      ? `<button type="button" class="btn btn-danger-ghost btn-sm" id="btn-clear-photo">Use Face Gen</button>`
                      : `<button type="button" class="btn btn-accent btn-sm" id="btn-rand-face">Randomize Face</button>`
                  }
                </div>
              </div>
            </div>

            <div class="traits-grid ${char.photo ? 'traits-disabled' : ''}">
              ${selectRow('Skin Tone', 'skinTone', SKIN_TONES, true)}
              ${selectRow('Face Shape', 'faceShape', FACE_SHAPES, false)}
              ${selectRow('Hair Style', 'hairStyle', isFemale ? FEMALE_HAIR_STYLES : MALE_HAIR_STYLES, false)}
              ${selectRow('Hair Color', 'hairColor', HAIR_COLORS, true)}
              ${selectRow('Eye Color', 'eyeColor', EYE_COLORS, true)}
              ${
                isFemale
                  ? selectRow('Lip Shade', 'lipColor', LIP_COLORS_FEMALE, true)
                  : selectRow('Facial Hair', 'facialHair', FACIAL_HAIR_STYLES, false)
              }
              ${selectRow('Glasses', 'glasses', GLASSES_STYLES, false)}
              ${
                isFemale
                  ? selectRow('Jewelry', 'accessory', FEMALE_ACCESSORIES, false)
                  : ''
              }
              ${selectRow('Outfit', 'outfit', isFemale ? FEMALE_OUTFITS : MALE_OUTFITS, false)}
              ${selectRow('Outfit Color', 'outfitColor', OUTFIT_COLORS, true)}
              ${selectRow('Backdrop', 'bgStyle', BG_STYLES, true)}
            </div>
          </section>
        </div>
      </div>
    `;

    // Wire events
    container.querySelectorAll('[data-household]').forEach((btn) => {
      btn.addEventListener('click', () => {
        model.includeDaughter = btn.dataset.household === 'both';
        render();
      });
    });

    container.querySelectorAll('[data-select-char]').forEach((el) => {
      el.addEventListener('click', () => {
        model.activeCharTab = el.dataset.selectChar;
        render();
      });
    });

    const seedInp = container.querySelector('#setup-seed');
    seedInp.addEventListener('input', (e) => {
      model.seed = e.target.value;
    });
    container.querySelector('#btn-rand-seed').addEventListener('click', () => {
      model.seed = `2080-${Math.floor(1000 + Math.random() * 9000)}`;
      render();
    });

    container.querySelector('#char-name-input').addEventListener('input', (e) => {
      char.name = e.target.value;
      // Update mini card live without full re-render
      const mini = container.querySelector(`.mini-char[data-select-char="${activeKey}"] .mini-name`);
      if (mini) mini.textContent = e.target.value || 'Unnamed';
    });

    container.querySelector('#char-age-input').addEventListener('change', (e) => {
      const min = activeKey === 'daughter' ? 18 : 24;
      const max = activeKey === 'daughter' ? 26 : 58;
      char.age = Math.max(min, Math.min(max, Number(e.target.value) || min));
      render();
    });

    container.querySelector('#char-culture-select')?.addEventListener('change', (e) => {
      char.culture = e.target.value;
    });

    container.querySelector('#btn-rand-face')?.addEventListener('click', () => {
      char.traits = deriveTraitsFromSeed(
        `${activeKey}_${Date.now()}_${Math.random()}`,
        isFemale ? 'female' : 'male'
      );
      render();
    });

    container.querySelector('#btn-clear-photo')?.addEventListener('click', () => {
      char.photo = null;
      render();
    });

    container.querySelector('#char-photo-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        char.photo = await cropImageFileToDataUrl(file);
        render();
      } catch (err) {
        console.error('Photo upload failed', err);
      }
    });

    container.querySelectorAll('[data-trait-field]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const field = sel.dataset.traitField;
        const isIdx = sel.dataset.isIndex === '1';
        char.traits[field] = isIdx ? Number(e.target.value) : e.target.value;
        render();
      });
    });

    container.querySelector('#btn-start-game').addEventListener('click', () => {
      onStartGame({
        seed: model.seed.trim() || `2080-${Date.now()}`,
        includeDaughter: model.includeDaughter,
        playerName: model.player.name.trim() || 'Aarav Mehta',
        playerAge: model.player.age,
        playerCulture: model.player.culture,
        playerTraits: { ...model.player.traits },
        playerPhoto: model.player.photo,
        wifeName: model.wife.name.trim() || 'Meera Mehta',
        wifeAge: model.wife.age,
        wifeCulture: model.wife.culture,
        wifeTraits: { ...model.wife.traits },
        wifePhoto: model.wife.photo,
        daughterName: model.daughter.name.trim() || 'Ananya Mehta',
        daughterAge: model.daughter.age,
        daughterTraits: { ...model.daughter.traits },
        daughterPhoto: model.daughter.photo,
      });
    });

    container.querySelector('#btn-load-save')?.addEventListener('click', () => {
      onLoadSave();
    });
  };

  render();
}
