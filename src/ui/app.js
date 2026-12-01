import {
  AI_TYPES,
  AI_TYPE_KEYS,
  BOND_PRODUCTS,
  CARE_ACTIONS,
  FD_PRODUCTS,
  FREELANCE_GIG,
  JOBS,
  LOAN_PRODUCTS,
  MAX_WEEKLY_SLOTS,
  PAISE_PER_RS,
  PLAYER_ID,
} from '../engine/constants.js';
import {
  computeAuthorityFinancials,
  computeManFinancials,
  getOwnedShares,
  verifyConservation,
} from '../engine/accounting.js';
import {
  buyAuthorityBond,
  canPerformCare,
  getLoanLimit,
  openFixedDeposit,
  performCareAction,
  performFreelance,
  repayLoanEarly,
  switchJob,
  takeLoan,
  toggleWomanAutoCare,
} from '../engine/careAndFinance.js';
import {
  CHAT_QUICK_OPTIONS,
  canChatWithWoman,
  sendChatMessage,
} from '../engine/chatEngine.js';
import { cancelOrder } from '../engine/orderBook.js';
import {
  advanceWeek,
  simulateWeeksHeadless,
} from '../engine/turnEngine.js';
import { computeAppeal } from '../engine/worth.js';
import { createGameState } from '../engine/worldGen.js';
import { renderPortraitHTML } from '../portrait/faceGen.js';
import { renderLineChartSVG } from './charts.js';
import {
  esc,
  fmtCompactRs,
  fmtPct,
  fmtPrice,
  fmtRs,
  fmtSignedPct,
} from './format.js';
import { openIpoModal } from './ipoModal.js';
import { createDefaultSetupModel, mountSetupView } from './setupView.js';
import { openWomanModal } from './womanModal.js';

const SAVE_KEY = 'family_ipo_2080_save_v1';

export class FamilyIpoApp {
  constructor(rootEl) {
    this.rootEl = rootEl;
    this.state = null;
    this.activeTab = 'dashboard';
    this.careTargetId = null;
    this.marketFilter = 'ALL';
    this.marketSort = 'PINNED';
    this.marketSearch = '';
    this.publicSubTab = 'MEN';
    this.publicSearch = '';
    this.publicTypeFilter = 'ALL';
    this.expandedManId = null;
    this.chatWomanId = null;
    this.showDebug = false;
    this.toastMsg = null;
    this.setupModel = createDefaultSetupModel();
  }

  init() {
    window.addEventListener('resize', () => this.syncTopbarHeight());
    this.renderSetup();
  }

  hasSave() {
    try {
      return Boolean(localStorage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }

  buildCompactSavePayload() {
    const s = this.state;
    // Strip duplicate lookup maps (menById/womenById) and trim bloated histories
    const compactWomen = s.women.map((w) => ({
      ...w,
      priceHistory: (w.priceHistory || []).slice(-90),
      trades: (w.trades || []).slice(-20),
      careLog: (w.careLog || []).slice(-12),
      chatHistory: (w.chatHistory || []).slice(-30),
    }));
    return {
      ...s,
      menById: undefined,
      womenById: undefined,
      women: compactWomen,
      news: (s.news || []).slice(0, 35),
      conservationLog: (s.conservationLog || []).slice(-15),
      marketIndexHistory: (s.marketIndexHistory || []).slice(-120),
      playerNetWorthHistory: (s.playerNetWorthHistory || []).slice(-120),
      authority: {
        ...s.authority,
        cashHistory: (s.authority.cashHistory || []).slice(-120),
        recentActions: (s.authority.recentActions || []).slice(0, 25),
      },
    };
  }

  saveGame(showToastMsg = false) {
    if (!this.state) return;
    try {
      const payload = JSON.stringify(this.buildCompactSavePayload());
      localStorage.removeItem(SAVE_KEY);
      localStorage.setItem(SAVE_KEY, payload);
      if (showToastMsg) this.flashToast('Saved cleanly.', true);
    } catch (e) {
      // Fallback: strip custom base64 photos if user uploaded huge photos and retry
      try {
        const slim = this.buildCompactSavePayload();
        slim.men = slim.men.map((m) => ({ ...m, customPhoto: null }));
        slim.women = slim.women.map((w) => ({ ...w, customPhoto: null, trades: [], priceHistory: (w.priceHistory || []).slice(-30) }));
        localStorage.removeItem(SAVE_KEY);
        localStorage.setItem(SAVE_KEY, JSON.stringify(slim));
        if (showToastMsg) this.flashToast('Saved (compact mode).', true);
      } catch {
        if (showToastMsg) this.flashToast('Browser storage full.', false);
      }
    }
  }

  loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      // Rebuild fast lookup maps
      parsed.menById = {};
      for (const m of parsed.men) parsed.menById[m.id] = m;
      parsed.womenById = {};
      for (const w of parsed.women) parsed.womenById[w.id] = w;
      this.state = parsed;
      this.activeTab = 'dashboard';
      this.renderGame();
      return true;
    } catch (e) {
      this.flashToast('Could not load saved game.', false);
      return false;
    }
  }

  flashToast(msg, ok = true) {
    let el = document.querySelector('.global-toast');
    if (!el) {
      el = document.createElement('div');
      document.body.appendChild(el);
    }
    el.className = `global-toast ${ok ? 'ok' : 'err'}`;
    el.textContent = msg;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      el.remove();
    }, 2600);
  }

  getWomanChgPct(w) {
    if (!w.listed) return 0;
    const hist = w.priceHistory || [];
    const lastHist = hist[hist.length - 1];
    const prev =
      lastHist && w.lastPrice !== lastHist.price
        ? lastHist.price
        : hist.length >= 2
        ? hist[hist.length - 2].price
        : w.ipoPrice || w.lastPrice;
    return ((w.lastPrice - prev) / Math.max(10, prev)) * 100;
  }

  syncTopbarHeight() {
    const tb = this.rootEl.querySelector('.topbar');
    if (tb) {
      document.documentElement.style.setProperty('--topbar-h', `${tb.offsetHeight + 4}px`);
    }
  }

  renderSetup() {
    mountSetupView(this.rootEl, this.setupModel, {
      hasSave: this.hasSave(),
      onLoadSave: () => this.loadGame(),
      onStartGame: (cfg) => {
        this.state = createGameState(cfg);
        this.activeTab = 'dashboard';
        this.careTargetId = this.state.women.find((w) => w.role === 'WIFE')?.id || null;
        this.saveGame();
        this.renderGame();
      },
    });
  }

  handleNextWeek() {
    if (!this.state) return;
    const res = advanceWeek(this.state);
    // Replace existing save cleanly every 7 weeks (or when IPO hits)
    if (this.state.week % 7 === 0 || res.pendingIpoWomanIds.length > 0) {
      this.saveGame(false);
    }
    if (res.autoCareExecuted && res.autoCareExecuted.length > 0) {
      const totalCost = res.autoCareExecuted.reduce((s, x) => s + x.costPaise, 0);
      this.flashToast(
        `Auto-Care: ${res.autoCareExecuted.length} actions (-${fmtCompactRs(totalCost)})`,
        true
      );
    }
    if (res.pendingIpoWomanIds.length > 0) {
      if (this.activeWomanModal) {
        this.activeWomanModal.close();
        this.activeWomanModal = null;
      }
      this.renderGame();
      openIpoModal(this.state, {
        onResolved: () => {
          this.saveGame();
          this.renderGame();
        },
      });
      return;
    }
    this.renderGame();
    if (this.activeWomanModal) {
      this.activeWomanModal.refresh();
    }
  }

  renderGame({ resetScroll = false } = {}) {
    const state = this.state;
    if (!state) return this.renderSetup();

    const prevScrollY = resetScroll ? 0 : window.scrollY;
    const player = state.men[0];
    const pFin = computeManFinancials(state, player);
    const slotsLeft = Math.max(0, MAX_WEEKLY_SLOTS - (player.slotsUsed || 0));

    let phaseLabel = 'PREP PHASE';
    let phaseClass = 'badge-warn';
    if (state.phase === 'IPO') {
      phaseLabel = 'IPO AUCTION';
      phaseClass = 'badge-danger';
    } else if (state.phase === 'OPEN_MARKET') {
      phaseLabel = 'OPEN MARKET';
      phaseClass = 'badge-green';
    }

    const prepCountdown =
      state.week <= 6 ? ` · IPO in ${7 - state.week}w` : '';

    const topbarHTML = `
      <div class="topbar-inner">
        <div class="topbar-left">
          <div class="brand-row">
            <span class="brand-logo">IPO<span class="accent-text">2080</span></span>
            <span class="badge ${phaseClass}">W${state.week} · ${phaseLabel}${prepCountdown}</span>
          </div>
          <div class="slot-pips" title="Weekly Action Slots (${slotsLeft}/7 remaining)">
            ${Array.from({ length: MAX_WEEKLY_SLOTS })
              .map(
                (_, i) =>
                  `<span class="pip ${i < slotsLeft ? 'pip-on' : 'pip-off'}"></span>`
              )
              .join('')}
            <span class="pip-label">${slotsLeft}/7</span>
          </div>
        </div>

        <div class="topbar-stats">
          <div class="stat-chip">
            <span class="stat-k">Cash</span>
            <strong class="stat-v">${fmtCompactRs(player.cash)}</strong>
          </div>
          <div class="stat-chip">
            <span class="stat-k">Net Worth</span>
            <strong class="stat-v pos">${fmtCompactRs(pFin.netWorth)}</strong>
          </div>
        </div>

        <div class="topbar-actions">
          <button type="button" class="btn-icon" id="btn-debug-toggle" title="Debug & Sim">⚙</button>
          <button type="button" class="btn-icon" id="btn-new-game" title="New Game">↺</button>
          <button type="button" class="btn btn-primary btn-next-week" id="btn-next-week">
            Next Week →
          </button>
        </div>
      </div>
    `;

    // Keep persistent shell & fixed topbar/bottom-nav intact to eliminate scroll jitter
    let shell = this.rootEl.querySelector('.app-shell');
    if (!shell) {
      this.rootEl.innerHTML = `
        <header class="topbar" id="topbar-host"></header>
        <div class="app-shell">
          <div id="debug-host"></div>
          <main class="main-content" id="main-host"></main>
        </div>
        <nav class="bottom-nav" id="nav-host"></nav>
      `;
      shell = this.rootEl.querySelector('.app-shell');
    }

    this.rootEl.querySelector('#topbar-host').innerHTML = topbarHTML;
    this.rootEl.querySelector('#debug-host').innerHTML = this.showDebug ? this.renderDebugPanel() : '';
    this.rootEl.querySelector('#main-host').innerHTML = this.renderActiveTabContent(pFin);
    this.rootEl.querySelector('#nav-host').innerHTML = [
      ['dashboard', 'Home', '⌂'],
      ['finance', 'Finance', '◈'],
      ['market', 'Market', '▲'],
      ['public', 'Public', '☷'],
      ['authority', 'Authority', '⚖'],
      ['chat', 'Chat', '💬'],
    ]
      .map(
        ([id, lbl, icon]) => `
        <button type="button" class="nav-btn ${this.activeTab === id ? 'active' : ''}" data-tab="${id}">
          <span class="nav-ico">${icon}</span>
          <span class="nav-lbl">${lbl}</span>
        </button>
      `
      )
      .join('');

    this.syncTopbarHeight();
    this.wireGlobalEvents();
    this.wireTabEvents();
    window.scrollTo(0, prevScrollY);
  }

  refreshTopbarOnly() {
    if (!this.state) return;
    const tb = this.rootEl.querySelector('#topbar-host');
    if (!tb) return;
    const player = this.state.men[0];
    const pFin = computeManFinancials(this.state, player);
    const stats = tb.querySelectorAll('.stat-v');
    if (stats[0]) stats[0].textContent = fmtCompactRs(player.cash);
    if (stats[1]) stats[1].textContent = fmtCompactRs(pFin.netWorth);
    const slotsLeft = Math.max(0, MAX_WEEKLY_SLOTS - (player.slotsUsed || 0));
    tb.querySelectorAll('.pip').forEach((p, idx) => {
      p.className = `pip ${idx < slotsLeft ? 'pip-on' : 'pip-off'}`;
    });
    const lbl = tb.querySelector('.pip-label');
    if (lbl) lbl.textContent = `${slotsLeft}/7`;
  }

  renderDebugPanel() {
    const lastCons = this.state.conservationLog[this.state.conservationLog.length - 1];
    const check = verifyConservation(this.state);
    return `
      <section class="debug-drawer">
        <div class="debug-head">
          <strong>Engine Audit & Fast-Sim Panel</strong>
          <span class="badge ${check.ok ? 'badge-green' : 'badge-danger'}">
            Conservation: ${check.ok ? 'EXACT 0 Δ' : `ERR ${check.deltaPaise}`}
          </span>
        </div>
        <div class="debug-meta">
          Seed: <code>${esc(this.state.seed)}</code> ·
          Men: ${this.state.men.length} ·
          Women: ${this.state.women.length} (${this.state.women.filter((w) => w.listed).length} listed) ·
          Total Trades: ${this.state.authority.flowStats.totalTrades} ·
          Last Check: ${lastCons ? (lastCons.ok ? 'PASS' : 'FAIL') : 'INIT'}
        </div>
        <div class="debug-btns">
          <button type="button" class="btn btn-secondary btn-sm" id="dbg-sim-10">Sim +10 Weeks</button>
          <button type="button" class="btn btn-secondary btn-sm" id="dbg-sim-50">Sim +50 Weeks</button>
          <button type="button" class="btn btn-accent btn-sm" id="dbg-save-now">Save Now</button>
        </div>
      </section>
    `;
  }

  renderActiveTabContent(pFin) {
    switch (this.activeTab) {
      case 'finance':
        return this.renderFinanceTab(pFin);
      case 'market':
        return this.renderMarketTab();
      case 'public':
        return this.renderPublicTab();
      case 'authority':
        return this.renderAuthorityTab();
      case 'chat':
        return this.renderChatTab();
      case 'dashboard':
      default:
        return this.renderDashboardTab(pFin);
    }
  }

  /* ==================== TAB 1: DASHBOARD ==================== */
  renderDashboardTab(pFin) {
    const state = this.state;
    const player = state.men[0];
    const familyWomen = state.women.filter((w) => w.isFamily);

    const nwHistory = state.playerNetWorthHistory.map((p) => ({
      x: p.week,
      y: p.netWorth / PAISE_PER_RS,
    }));

    // Pending orders across all listed women
    const myPending = [];
    for (const w of state.women) {
      if (!w.listed) continue;
      for (const o of [...w.orderBook.buys, ...w.orderBook.sells]) {
        if (o.manId === PLAYER_ID) {
          myPending.push({ ...o, womanName: w.name });
        }
      }
    }

    // My listed stakes
    const myStakes = state.women
      .filter((w) => w.listed && getOwnedShares(player, w.id) > 0)
      .map((w) => {
        const s = getOwnedShares(player, w.id);
        return {
          woman: w,
          shares: s,
          pct: (s / w.totalShares) * 100,
          val: s * w.lastPrice,
          isPrimary: w.primaryId === PLAYER_ID,
        };
      })
      .sort((a, b) => b.val - a.val);

    return `
      <div class="tab-grid">
        <!-- Net Worth Headline & Graph -->
        <section class="card span-2">
          <div class="nw-hero">
            <div>
              <div class="tiny-muted">TOTAL NET WORTH</div>
              <div class="nw-big">${fmtCompactRs(pFin.netWorth)}</div>
              <div class="nw-breakdown">
                Cash <strong>${fmtCompactRs(pFin.totalCash)}</strong> ·
                Stakes <strong>${fmtCompactRs(pFin.holdingsValue)}</strong> ·
                Assets <strong>${fmtCompactRs(pFin.assetsValue)}</strong> ·
                Debt <strong class="neg">-${fmtCompactRs(pFin.liabilitiesValue)}</strong>
              </div>
            </div>
            <div class="player-badge-box">
              <div class="avatar-ring">
                ${renderPortraitHTML({
                  gender: 'male',
                  seed: player.portraitSeed,
                  traits: player.portraitTraits,
                  customPhoto: player.customPhoto,
                  size: 52,
                })}
              </div>
              <div>
                <strong>${esc(player.name)}</strong> ${player.culture ? `<span class="badge badge-culture">${esc(player.culture)}</span>` : ''}
                <div class="tiny-muted">${esc(player.job.title)} · <span class="pos">+${fmtCompactRs(player.job.weeklySalaryPaise)}/wk</span></div>
                ${
                  player.stats?.lastWeekUpkeepPaise
                    ? `<div class="tiny-muted">Last Wk Upkeep: <span class="neg">-${fmtCompactRs(player.stats.lastWeekUpkeepPaise)}</span> · Care: <span class="neg">-${fmtCompactRs(player.stats.lastWeekCarePaise || 0)}</span></div>`
                    : ''
                }
              </div>
            </div>
          </div>
          ${renderLineChartSVG(nwHistory, {
            color: 'auto',
            valueFormatter: (v) => fmtCompactRs(v * PAISE_PER_RS),
            label: 'Net Worth Trajectory',
            emptyText: 'Advance weeks to plot your Net Worth trajectory',
          })}
        </section>

        <!-- House View (Rooms) -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">House View · ${esc(player.house.name)}</h2>
            <span class="tiny-muted">${pFin.primaryCount} Primaries Held</span>
          </div>
          <div class="rooms-grid">
            ${familyWomen
              .map((w) => {
                const atHome = w.livingWithId === PLAYER_ID;
                const primaryMan = w.primaryId ? state.menById[w.primaryId] : null;
                return `
                  <div class="room-card ${atHome ? 'occupied' : 'empty'} clickable" data-open-woman="${w.id}">
                    <div class="room-header">
                      <span class="badge ${w.role === 'WIFE' ? 'badge-gold' : 'badge-purple'}">${w.role}</span>
                      <span class="badge ${atHome ? 'badge-green' : 'badge-danger'}">${atHome ? 'AT HOME' : 'ABSENT'}</span>
                    </div>
                    <div class="room-body">
                      ${
                        atHome
                          ? `<div class="avatar-ring">
                              ${renderPortraitHTML({
                                gender: 'female',
                                seed: w.portraitSeed,
                                traits: w.portraitTraits,
                                customPhoto: w.customPhoto,
                                size: 60,
                                attributes: w.attributes,
                              })}
                            </div>
                            <div class="room-info">
                              <strong>${esc(w.name)}</strong>
                              <div class="tiny-muted">Mood ${Math.round(w.attributes.mood)} · Health ${Math.round(w.attributes.health)}</div>
                              <div class="tiny-muted">${w.listed ? `Price ${fmtPrice(w.lastPrice)}` : `IPO in Week ${w.ipoWeek}`}</div>
                            </div>`
                          : `<div class="empty-room-icon">⌂</div>
                            <div class="room-info">
                              <strong>${esc(w.name)} (Room Empty)</strong>
                              <div class="neg tiny-muted">Living with ${esc(primaryMan?.name || 'Other Primary')}</div>
                              <div class="tiny-muted">Price ${fmtPrice(w.lastPrice)} · Tap to trade back</div>
                            </div>`
                      }
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </section>

        <!-- Holdings & Pending Orders -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">Portfolio & Open Orders</h2>
            <span class="tiny-muted">${myStakes.length} positions</span>
          </div>
          ${
            myStakes.length > 0
              ? `<div class="compact-list">
                  ${myStakes
                    .slice(0, 6)
                    .map(
                      (st) => `
                    <div class="list-row clickable" data-open-woman="${st.woman.id}">
                      <div>
                        <strong>${esc(st.woman.name)}</strong>
                        ${st.isPrimary ? '<span class="badge badge-gold">PRIMARY</span>' : ''}
                        <div class="tiny-muted">${st.shares.toLocaleString()} sh (${fmtPct(st.pct)})</div>
                      </div>
                      <div class="text-right">
                        <strong>${fmtCompactRs(st.val)}</strong>
                        <div class="tiny-muted">${fmtPrice(st.woman.lastPrice)}</div>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
              : `<div class="empty-note">No listed shares held yet. Explore Market tab or prepare cash for Week 7 IPO.</div>`
          }

          ${
            myPending.length > 0
              ? `<div class="mt-12">
                  <div class="tiny-muted mb-6">Pending Orders (${myPending.length})</div>
                  ${myPending
                    .map(
                      (o) => `
                    <div class="pending-item">
                      <span><strong class="${o.side === 'BUY' ? 'pos' : 'neg'}">${o.side}</strong> ${esc(o.womanName)}</span>
                      <span>${o.remainingQty.toLocaleString()} @ ${fmtPrice(o.pricePaise)}</span>
                      <button type="button" class="mini-pill danger" data-dash-cancel="${o.womanId}:${o.id}">Cancel</button>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
              : ''
          }
        </section>

        <!-- News Feed -->
        <section class="card span-2">
          <div class="card-head">
            <h2 class="card-title">2080 Market & Authority Wire</h2>
            <span class="tiny-muted">Mood: ${(state.marketMood * 100).toFixed(0)}</span>
          </div>
          <div class="news-feed">
            ${state.news
              .slice(0, 12)
              .map(
                (n) => `
              <div class="news-item ${n.womanId ? 'clickable' : ''}" ${n.womanId ? `data-open-woman="${n.womanId}"` : ''}>
                <div class="news-top">
                  <span class="badge badge-slate">W${n.week} · ${esc(n.category)}</span>
                  <strong>${esc(n.title)}</strong>
                </div>
                <div class="news-body">${esc(n.body)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </section>
      </div>
    `;
  }

  /* ==================== TAB 2: FINANCE & ACTIONS ==================== */
  renderFinanceTab(pFin) {
    const state = this.state;
    const player = state.men[0];

    const careEligible = state.women.filter(
      (w) => w.livingWithId === PLAYER_ID && (!w.listed || w.primaryId === PLAYER_ID)
    );
    if (!careEligible.some((w) => w.id === this.careTargetId)) {
      this.careTargetId = careEligible[0]?.id || null;
    }
    const targetWoman = this.careTargetId ? state.womenById[this.careTargetId] : null;
    const slotsLeft = Math.max(0, MAX_WEEKLY_SLOTS - (player.slotsUsed || 0));

    return `
      <div class="tab-grid">
        <!-- Care & Boost Actions -->
        <section class="card span-2">
          <div class="card-head">
            <div>
              <h2 class="card-title">Care Actions</h2>
              <div class="tiny-muted">${slotsLeft}/7 slots available</div>
            </div>
            <button type="button" class="btn btn-accent btn-sm ${slotsLeft < FREELANCE_GIG.slots ? 'disabled' : ''}" id="btn-freelance" ${slotsLeft < FREELANCE_GIG.slots ? 'disabled' : ''}>
              + Freelance (${FREELANCE_GIG.slots}s → +${fmtCompactRs(FREELANCE_GIG.payoutPaise)})
            </button>
          </div>

          ${
            careEligible.length > 0
              ? `
            <div class="target-pills">
              ${careEligible
                .map(
                  (w) => `
                <button type="button" class="pill-btn ${w.id === targetWoman?.id ? 'active' : ''}" data-care-target="${w.id}">
                  ${esc(w.name)} (${w.isFamily ? w.role : 'PRIMARY'})
                </button>
              `
                )
                .join('')}
            </div>

            ${(() => {
              const autoIds = targetWoman?.autoCare || [];
              let autoSlots = 0;
              let autoCost = 0;
              for (const id of autoIds) {
                const def = CARE_ACTIONS.find((x) => x.id === id);
                if (def) {
                  autoSlots += def.slots;
                  autoCost += def.cashPaise;
                }
              }
              return `
                <div class="auto-plan-summary">
                  <span><strong>Auto-Care (${esc(targetWoman?.name || '')}):</strong> ${autoIds.length} ticked · ${autoSlots}/7 slots · ${fmtCompactRs(autoCost)}/wk</span>
                  <span class="tiny-muted">Runs automatically on Next Week</span>
                </div>
              `;
            })()}

            <div class="care-grid mt-12">
              ${CARE_ACTIONS.map((a) => {
                const chk = canPerformCare(state, player, targetWoman, a.id);
                const isAuto = (targetWoman?.autoCare || []).includes(a.id);
                const effStr = Object.entries(a.effects)
                  .map(([k, v]) => `${k} ${v > 0 ? `+${v}` : v}`)
                  .join(' · ');
                return `
                  <div class="care-card-wrap ${isAuto ? 'auto-active' : ''}">
                    <button type="button" class="care-card ${chk.ok ? '' : 'disabled'}" data-fin-care="${a.id}" ${chk.ok ? '' : 'disabled'}>
                      <div class="care-card-head">
                        <strong>${esc(a.name)}</strong>
                        <span class="badge badge-slate">${a.slots}s · ${fmtCompactRs(a.cashPaise)}</span>
                      </div>
                      <div class="care-card-eff pos">${effStr}</div>
                      <div class="tiny-muted">${esc(a.note)}</div>
                      ${!chk.ok ? `<div class="neg tiny-muted mt-4">${esc(chk.reason)}</div>` : ''}
                    </button>
                    <div class="auto-care-bar">
                      <label class="auto-check-label">
                        <input type="checkbox" data-fin-autocare="${a.id}" ${isAuto ? 'checked' : ''} />
                        Auto every week
                      </label>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `
              : `<div class="empty-note">No woman currently lives with you as Primary. Win back control in the Market tab to unlock care actions!</div>`
          }
        </section>

        <!-- Bank: Loans, FDs, Bonds -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">Central Bank & Credit</h2>
            <span class="tiny-muted">Free Cash: ${fmtCompactRs(player.cash)}</span>
          </div>

          <div class="bank-section">
            <h3>Loans (Borrow Cash)</h3>
            ${LOAN_PRODUCTS.map((lp) => {
              const limit = getLoanLimit(state, player, lp.id);
              const quickAmt = Math.min(limit, 2_00_000 * PAISE_PER_RS);
              return `
                <div class="bank-row">
                  <div>
                    <strong>${esc(lp.name)}</strong>
                    <div class="tiny-muted">${(lp.weeklyRate * 100).toFixed(2)}%/wk · ${lp.termWeeks}w · Limit: ${fmtCompactRs(limit)}</div>
                  </div>
                  <div class="btn-group">
                    <button type="button" class="btn btn-secondary btn-sm" data-take-loan="${lp.id}:${Math.min(limit, 1_00_000 * PAISE_PER_RS)}" ${limit < 10_000 * PAISE_PER_RS ? 'disabled' : ''}>+1L</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-take-loan="${lp.id}:${quickAmt}" ${quickAmt < 10_000 * PAISE_PER_RS ? 'disabled' : ''}>+Max/2L</button>
                  </div>
                </div>
              `;
            }).join('')}

            ${
              player.loans.length > 0
                ? `<div class="mt-12">
                    <div class="tiny-muted">Active Loans (${player.loans.length})</div>
                    ${player.loans
                      .map(
                        (ln) => `
                      <div class="bank-row">
                        <div>
                          <strong>${esc(ln.name)}</strong>
                          <div class="tiny-muted">Bal: ${fmtCompactRs(ln.remainingPrincipalPaise)} · ${ln.remainingWeeks}w left · ${(ln.weeklyRate * 100).toFixed(2)}%/wk</div>
                        </div>
                        <button type="button" class="btn btn-primary btn-sm" data-repay-loan="${ln.id}">Pay Off</button>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>

          <div class="bank-section mt-16">
            <h3>Fixed Deposits & Bonds</h3>
            ${FD_PRODUCTS.map(
              (fd) => `
              <div class="bank-row">
                <div>
                  <strong>${esc(fd.name)}</strong>
                  <div class="tiny-muted">${(fd.weeklyRate * 100).toFixed(2)}%/wk compounded</div>
                </div>
                <button type="button" class="btn btn-accent btn-sm" data-open-fd="${fd.id}:${1_00_000 * PAISE_PER_RS}" ${player.cash < 1_00_000 * PAISE_PER_RS ? 'disabled' : ''}>Deposit 1L</button>
              </div>
            `
            ).join('')}
            ${BOND_PRODUCTS.map(
              (b) => `
              <div class="bank-row">
                <div>
                  <strong>${esc(b.name)}</strong>
                  <div class="tiny-muted">Unit: ${fmtCompactRs(b.unitPricePaise)} · ${(b.couponRate * 100).toFixed(2)}%/wk coupon</div>
                </div>
                <button type="button" class="btn btn-accent btn-sm" data-buy-bond="${b.id}" ${player.cash < b.unitPricePaise ? 'disabled' : ''}>Buy 1 Unit</button>
              </div>
            `
            ).join('')}
          </div>
        </section>

        <!-- Jobs Ladder -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">Career & Income Ladder</h2>
            <span class="tiny-muted">Net Worth: ${fmtCompactRs(pFin.netWorth)}</span>
          </div>
          <div class="compact-list">
            ${JOBS.map((j) => {
              const isCur = player.job.id === j.id;
              const qualified = state.week >= j.minWeek && pFin.netWorth >= j.minNetWorthPaise;
              return `
                <div class="bank-row ${isCur ? 'row-highlight' : ''}">
                  <div>
                    <strong>${esc(j.title)}</strong> ${isCur ? '<span class="badge badge-green">CURRENT</span>' : ''}
                    <div class="tiny-muted">${fmtRs(j.weeklySalaryPaise)}/wk · Req: W${j.minWeek}+ & ${fmtCompactRs(j.minNetWorthPaise)} NW</div>
                  </div>
                  ${
                    isCur
                      ? ''
                      : `<button type="button" class="btn btn-secondary btn-sm" data-switch-job="${j.id}" ${qualified ? '' : 'disabled'}>Apply</button>`
                  }
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>
    `;
  }

  /* ==================== TAB 3: MARKET ==================== */
  renderMarketTab() {
    const state = this.state;
    const player = state.men[0];

    let list = state.women.filter((w) => w.listed || w.isFamily);

    if (this.marketFilter === 'FAMILY') list = list.filter((w) => w.isFamily);
    else if (this.marketFilter === 'HOLDINGS')
      list = list.filter((w) => getOwnedShares(player, w.id) > 0);
    else if (this.marketFilter === 'PRIMARIES')
      list = list.filter((w) => w.primaryId === PLAYER_ID);

    if (this.marketSearch.trim()) {
      const q = this.marketSearch.trim().toLowerCase();
      list = list.filter((w) => w.name.toLowerCase().includes(q));
    }

    const getChg = (w) => this.getWomanChgPct(w);

    list.sort((a, b) => {
      if (this.marketSort === 'PINNED') {
        if (a.isFamily !== b.isFamily) return a.isFamily ? -1 : 1;
        return b.lastPrice * b.totalShares - a.lastPrice * a.totalShares;
      }
      if (this.marketSort === 'PRICE_DESC') return b.lastPrice - a.lastPrice;
      if (this.marketSort === 'CHG_DESC') return getChg(b) - getChg(a);
      if (this.marketSort === 'APPEAL') return computeAppeal(b) - computeAppeal(a);
      return 0;
    });

    return `
      <div class="market-toolbar card mb-12">
        <input type="search" id="mkt-search" class="search-input" placeholder="Search woman by name..." value="${esc(this.marketSearch)}" />
        <div class="toolbar-filters">
          <div class="btn-group">
            ${[
              ['ALL', 'All'],
              ['FAMILY', 'Family'],
              ['HOLDINGS', 'My Stakes'],
              ['PRIMARIES', 'My Primaries'],
            ]
              .map(
                ([k, lbl]) =>
                  `<button type="button" class="mini-pill ${this.marketFilter === k ? 'active' : ''}" data-mfilter="${k}">${lbl}</button>`
              )
              .join('')}
          </div>
          <select id="mkt-sort" class="compact-select">
            <option value="PINNED" ${this.marketSort === 'PINNED' ? 'selected' : ''}>Sort: Family + Cap</option>
            <option value="CHG_DESC" ${this.marketSort === 'CHG_DESC' ? 'selected' : ''}>Sort: Top Gainers</option>
            <option value="PRICE_DESC" ${this.marketSort === 'PRICE_DESC' ? 'selected' : ''}>Sort: Highest Price</option>
            <option value="APPEAL" ${this.marketSort === 'APPEAL' ? 'selected' : ''}>Sort: Top Appeal</option>
          </select>
        </div>
      </div>

      <div class="market-grid">
        ${list
          .map((w) => {
            const chg = getChg(w);
            const cap = w.listed ? w.lastPrice * w.totalShares : 0;
            const myShares = getOwnedShares(player, w.id);
            const primary = w.primaryId ? state.menById[w.primaryId] : null;
            return `
              <div class="market-card clickable ${w.isFamily ? 'card-pinned' : ''}" data-open-woman="${w.id}">
                <div class="mkt-card-top">
                  <div class="mkt-who">
                    <div class="avatar-ring">
                      ${renderPortraitHTML({
                        gender: 'female',
                        seed: w.portraitSeed,
                        traits: w.portraitTraits,
                        customPhoto: w.customPhoto,
                        size: 46,
                        attributes: w.attributes,
                      })}
                    </div>
                    <div>
                      <div class="badge-row">
                        ${w.role === 'WIFE' ? '<span class="badge badge-gold">WIFE</span>' : ''}
                        ${w.role === 'DAUGHTER' ? '<span class="badge badge-purple">DAUGHTER</span>' : ''}
                        ${w.primaryId === PLAYER_ID ? '<span class="badge badge-green">PRIMARY</span>' : ''}
                      </div>
                      <strong>${esc(w.name)}</strong> <span class="tiny-muted">${w.age}y</span>
                      <div class="tiny-muted">Lives: ${esc(primary?.name?.split(' ')[0] || 'Prep')} · App ${computeAppeal(w).toFixed(0)}</div>
                    </div>
                  </div>
                  <div class="text-right">
                    ${
                      w.listed
                        ? `<div class="mkt-price">${fmtPrice(w.lastPrice)}</div>
                           <div class="${chg >= 0 ? 'pos' : 'neg'}">${fmtSignedPct(chg)}</div>
                           <div class="tiny-muted">Cap ${fmtCompactRs(cap)}</div>`
                        : `<div class="badge badge-warn">IPO W${w.ipoWeek}</div>`
                    }
                  </div>
                </div>
                ${
                  myShares > 0 && w.listed
                    ? `<div class="mkt-my-stake">Your Stake: ${myShares.toLocaleString()} sh (${fmtPct((myShares / w.totalShares) * 100)})</div>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  /* ==================== TAB 4: PUBLIC ==================== */
  renderPublicTab() {
    const state = this.state;

    if (this.publicSubTab === 'WOMEN') {
      const women = state.women.filter((w) =>
        !this.publicSearch.trim()
          ? true
          : w.name.toLowerCase().includes(this.publicSearch.trim().toLowerCase())
      );
      return `
        <div class="card mb-12">
          <div class="toolbar-row">
            <div class="pill-tabs">
              <button type="button" class="pill-btn" data-pub-sub="MEN">Men Registry (${state.men.length})</button>
              <button type="button" class="pill-btn active" data-pub-sub="WOMEN">Women Directory (${state.women.length})</button>
            </div>
            <input type="search" id="pub-search" class="search-input" placeholder="Filter by name..." value="${esc(this.publicSearch)}" />
          </div>
        </div>
        <div class="market-grid">
          ${women
            .map((w) => {
              const primary = w.primaryId ? state.menById[w.primaryId] : null;
              return `
                <div class="market-card clickable" data-open-woman="${w.id}">
                  <div class="mkt-who">
                    <div class="avatar-ring">
                      ${renderPortraitHTML({
                        gender: 'female',
                        seed: w.portraitSeed,
                        traits: w.portraitTraits,
                        customPhoto: w.customPhoto,
                        size: 46,
                      })}
                    </div>
                    <div>
                      <div class="badge-row">
                        <strong>${esc(w.name)}</strong> <span class="tiny-muted">${w.age}y</span>
                        ${w.culture ? `<span class="badge badge-culture">${esc(w.culture)}</span>` : ''}
                      </div>
                      <div class="tiny-muted">Primary: <strong>${esc(primary?.name || 'Unlisted')}</strong> (${w.livingStreakWeeks || 0}w)</div>
                      <div class="tiny-muted">Worth: ${w.listed ? fmtCompactRs(w.lastPrice * w.totalShares) : `IPO W${w.ipoWeek}`} · Appeal ${computeAppeal(w).toFixed(0)}</div>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    // Men Registry ranked by live Net Worth (GDD 7.4, 8.4)
    const enriched = state.men.map((m) => ({
      man: m,
      fin: computeManFinancials(state, m),
    }));
    enriched.sort((a, b) => b.fin.netWorth - a.fin.netWorth);

    let filtered = enriched;
    if (this.publicTypeFilter !== 'ALL') {
      filtered = filtered.filter((x) => x.man.type === this.publicTypeFilter);
    }
    if (this.publicSearch.trim()) {
      const q = this.publicSearch.trim().toLowerCase();
      filtered = filtered.filter((x) => x.man.name.toLowerCase().includes(q));
    }

    return `
      <div class="card mb-12">
        <div class="toolbar-row">
          <div class="pill-tabs">
            <button type="button" class="pill-btn active" data-pub-sub="MEN">Men Registry (${state.men.length})</button>
            <button type="button" class="pill-btn" data-pub-sub="WOMEN">Women Directory (${state.women.length})</button>
          </div>
          <input type="search" id="pub-search" class="search-input" placeholder="Search man..." value="${esc(this.publicSearch)}" />
          <select id="pub-type" class="compact-select">
            <option value="ALL">All Types</option>
            <option value="PLAYER" ${this.publicTypeFilter === 'PLAYER' ? 'selected' : ''}>Player</option>
            ${AI_TYPE_KEYS.map(
              (k) =>
                `<option value="${k}" ${this.publicTypeFilter === k ? 'selected' : ''}>${AI_TYPES[k].label}</option>`
            ).join('')}
          </select>
        </div>
      </div>

      <div class="men-list">
        ${filtered
          .slice(0, 80)
          .map(({ man, fin }, idx) => {
            const typeMeta = AI_TYPES[man.type];
            const isExp = this.expandedManId === man.id;
            const heldList = isExp
              ? state.women
                  .filter((w) => w.listed && getOwnedShares(man, w.id) > 0)
                  .slice(0, 8)
              : [];
            return `
              <div class="man-card ${man.isPlayer ? 'card-pinned' : ''}">
                <div class="man-row clickable" data-expand-man="${man.id}">
                  <div class="man-left">
                    <span class="rank-num">#${idx + 1}</span>
                    <div class="avatar-ring">
                      ${renderPortraitHTML({
                        gender: 'male',
                        seed: man.portraitSeed,
                        traits: man.portraitTraits,
                        customPhoto: man.customPhoto,
                        size: 42,
                      })}
                    </div>
                    <div>
                      <div class="badge-row">
                        <strong>${esc(man.name)}</strong>
                        ${man.culture ? `<span class="badge badge-culture">${esc(man.culture)}</span>` : ''}
                        ${
                          man.isPlayer
                            ? '<span class="badge badge-green">YOU</span>'
                            : `<span class="badge" style="background:${typeMeta.color}22;color:${typeMeta.color};border:1px solid ${typeMeta.color}55">${esc(typeMeta.label)}</span>`
                        }
                      </div>
                      <div class="tiny-muted">
                        Primaries: <strong>${fin.primaryCount}</strong> ·
                        Minor Stakes: <strong>${fin.minorStakesCount}</strong> ·
                        Cash: ${fmtCompactRs(fin.totalCash)}
                      </div>
                    </div>
                  </div>
                  <div class="text-right">
                    <div class="nw-small">${fmtCompactRs(fin.netWorth)}</div>
                    <div class="tiny-muted">${esc(man.job?.title || '')}</div>
                  </div>
                </div>
                ${
                  isExp
                    ? `<div class="man-expand">
                        <div class="tiny-muted">Volume: ${fmtCompactRs(man.stats.totalVolume)} · Realized PnL: ${fmtCompactRs(man.stats.realizedPnl)} · Care Spent: ${fmtCompactRs(man.stats.careSpentPaise || 0)} · Debt: ${fmtCompactRs(fin.liabilitiesValue)}</div>
                        <div class="expand-stakes">
                          ${
                            heldList.length > 0
                              ? heldList
                                  .map(
                                    (w) =>
                                      `<button type="button" class="mini-pill" data-open-woman="${w.id}">${esc(w.name.split(' ')[0])} ${w.primaryId === man.id ? '★' : ''} (${fmtPct((getOwnedShares(man, w.id) / w.totalShares) * 100, 1)})</button>`
                                  )
                                  .join('')
                              : '<span class="tiny-muted">No listed holdings</span>'
                          }
                        </div>
                      </div>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  /* ==================== TAB 5: CENTRAL AUTHORITY ==================== */
  renderAuthorityTab() {
    const state = this.state;
    const authFin = computeAuthorityFinancials(state);
    const listed = state.women.filter((w) => w.listed);
    const latestIdx = state.marketIndexHistory[state.marketIndexHistory.length - 1];
    const cons = verifyConservation(state);

    const authCashPts = state.authority.cashHistory.map((p) => ({
      x: p.week,
      y: p.cash / PAISE_PER_RS,
    }));
    const idxPts = state.marketIndexHistory.map((p) => ({
      x: p.week,
      y: p.indexValue,
    }));

    // Rankings
    const topVolume = [...state.men]
      .sort((a, b) => b.stats.totalVolume - a.stats.totalVolume)
      .slice(0, 5);
    const topProfit = [...state.men]
      .sort((a, b) => b.stats.realizedPnl - a.stats.realizedPnl)
      .slice(0, 5);

    const withChg = listed.map((w) => ({ w, chg: this.getWomanChgPct(w) }));
    const topGainers = [...withChg].sort((a, b) => b.chg - a.chg).slice(0, 5);
    const topLosers = [...withChg].sort((a, b) => a.chg - b.chg).slice(0, 5);

    // Type distribution
    const typeCounts = {};
    for (const m of state.men) {
      typeCounts[m.type] = (typeCounts[m.type] || 0) + 1;
    }

    return `
      <div class="tab-grid">
        <!-- Sovereign Overview -->
        <section class="card span-2">
          <div class="card-head">
            <h2 class="card-title">Central Bond Authority Ledger</h2>
            <span class="badge ${cons.ok ? 'badge-green' : 'badge-danger'}">
              Closed Economy: ${cons.ok ? 'VERIFIED (0 Δ)' : `DRIFT ${cons.deltaPaise}`}
            </span>
          </div>

          <div class="kpi-grid">
            <div class="kpi-box">
              <div class="tiny-muted">Authority Cash</div>
              <strong>${fmtCompactRs(authFin.cash)}</strong>
            </div>
            <div class="kpi-box">
              <div class="tiny-muted">Holdings Value</div>
              <strong>${fmtCompactRs(authFin.holdingsValue)}</strong>
            </div>
            <div class="kpi-box">
              <div class="tiny-muted">Total Market Cap</div>
              <strong>${fmtCompactRs(latestIdx?.totalMarketCap || 0)}</strong>
            </div>
            <div class="kpi-box">
              <div class="tiny-muted">Trades (W${state.week} / Total)</div>
              <strong>${state.authority.flowStats.weeklyTrades} / ${state.authority.flowStats.totalTrades.toLocaleString()}</strong>
            </div>
            <div class="kpi-box">
              <div class="tiny-muted">IPO Proceeds</div>
              <strong>${fmtCompactRs(state.authority.flowStats.ipoProceeds)}</strong>
            </div>
            <div class="kpi-box">
              <div class="tiny-muted">Fees Collected</div>
              <strong>${fmtCompactRs(state.authority.flowStats.feesCollected)}</strong>
            </div>
          </div>

          <div class="woman-two-col mt-12">
            <div class="subcard">
              ${renderLineChartSVG(authCashPts, {
                color: '#38bdf8',
                valueFormatter: (v) => fmtCompactRs(v * PAISE_PER_RS),
                label: 'Authority Cash Reserve',
              })}
            </div>
            <div class="subcard">
              ${renderLineChartSVG(idxPts, {
                color: '#10b981',
                valueFormatter: (v) => v.toFixed(1),
                label: `Market Cap Index (${latestIdx?.indexValue || 100} · Avg ${fmtSignedPct(latestIdx?.avgChangePct || 0)})`,
              })}
            </div>
          </div>
        </section>

        <!-- Authority Stake Monitor (10%-30% Band) & Recent Actions -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">Authority Holdings (10%–30%)</h2>
            <span class="tiny-muted">${listed.length} listed</span>
          </div>
          <div class="compact-list scroll-box">
            ${listed
              .slice(0, 20)
              .map((w) => {
                const aPct = (getOwnedShares(state.authority, w.id) / w.totalShares) * 100;
                return `
                <div class="list-row clickable" data-open-woman="${w.id}">
                  <span>${esc(w.name)}</span>
                  <span class="badge ${aPct >= 10 && aPct <= 30 ? 'badge-slate' : 'badge-danger'}">${fmtPct(aPct, 1)}</span>
                </div>
              `;
              })
              .join('')}
          </div>

          <h3 class="mt-12 tiny-muted">Recent Dumps & Buybacks</h3>
          <div class="compact-list scroll-box">
            ${
              state.authority.recentActions.length > 0
                ? state.authority.recentActions
                    .slice(0, 12)
                    .map(
                      (a) => `
                  <div class="list-row">
                    <span>W${a.week} · <strong class="${a.action === 'BUYBACK' ? 'pos' : 'neg'}">${a.action}</strong> ${esc(a.womanName.split(' ')[0])}</span>
                    <span>${a.qty.toLocaleString()} @ ${fmtPrice(a.pricePaise)}</span>
                  </div>
                `
                    )
                    .join('')
                : '<div class="tiny-muted">No Authority interventions yet</div>'
            }
          </div>
        </section>

        <!-- Rankings & Registry -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">Market Rankings & Registry</h2>
            <span class="tiny-muted">${state.men.length} Men · ${state.women.length} Women</span>
          </div>

          <div class="rankings-split">
            <div>
              <h4 class="tiny-muted">Top Gainers (W${state.week})</h4>
              ${topGainers
                .map(
                  (x) => `
                <div class="list-row clickable" data-open-woman="${x.w.id}">
                  <span>${esc(x.w.name.split(' ')[0])}</span>
                  <span class="pos">${fmtSignedPct(x.chg)}</span>
                </div>`
                )
                .join('')}
            </div>
            <div>
              <h4 class="tiny-muted">Top Losers (W${state.week})</h4>
              ${topLosers
                .map(
                  (x) => `
                <div class="list-row clickable" data-open-woman="${x.w.id}">
                  <span>${esc(x.w.name.split(' ')[0])}</span>
                  <span class="neg">${fmtSignedPct(x.chg)}</span>
                </div>`
                )
                .join('')}
            </div>
          </div>

          <div class="rankings-split mt-12">
            <div>
              <h4 class="tiny-muted">Top Volume Traders</h4>
              ${topVolume
                .map(
                  (m) => `
                <div class="list-row">
                  <span>${esc(m.name.split(' ')[0])}</span>
                  <span>${fmtCompactRs(m.stats.totalVolume)}</span>
                </div>`
                )
                .join('')}
            </div>
            <div>
              <h4 class="tiny-muted">Top Realized Profit</h4>
              ${topProfit
                .map(
                  (m) => `
                <div class="list-row">
                  <span>${esc(m.name.split(' ')[0])}</span>
                  <span class="${m.stats.realizedPnl >= 0 ? 'pos' : 'neg'}">${fmtCompactRs(m.stats.realizedPnl)}</span>
                </div>`
                )
                .join('')}
            </div>
          </div>

          <div class="registry-chips mt-12">
            ${AI_TYPE_KEYS.map(
              (k) => `<span class="badge badge-slate">${AI_TYPES[k].label}: ${typeCounts[k] || 0}</span>`
            ).join('')}
          </div>
        </section>
      </div>
    `;
  }

  /* ==================== TAB 6: MOBILE CHAT (WHATSAPP STYLE) ==================== */
  renderChatTab() {
    const state = this.state;
    const eligible = [];
    let lockedCount = 0;

    for (const w of state.women) {
      const chk = canChatWithWoman(state, w);
      if (chk.ok) {
        eligible.push({ w, pct: chk.pct });
      } else if (w.listed) {
        lockedCount++;
      }
    }

    // Prioritize Family & Higher Stake first
    eligible.sort((a, b) => {
      if (a.w.isFamily !== b.w.isFamily) return a.w.isFamily ? -1 : 1;
      return b.pct - a.pct;
    });

    const activeEntry = eligible.find((e) => e.w.id === this.chatWomanId) || null;
    const activeWoman = activeEntry?.w || null;
    const inThread = Boolean(activeWoman);

    const activePrimary = activeWoman?.primaryId ? state.menById[activeWoman.primaryId] : null;
    const activeAtHome = activeWoman?.livingWithId === PLAYER_ID;

    return `
      <div class="chat-shell ${inThread ? 'in-thread' : ''}">
        <!-- Left / Mobile Home: Contact List -->
        <aside class="chat-contacts">
          <div class="chat-contacts-head">
            <div>
              <strong>Messages</strong>
              <div class="tiny-muted">${eligible.length} unlocked (≥1% stake)</div>
            </div>
            ${lockedCount > 0 ? `<span class="badge badge-slate">${lockedCount} locked</span>` : ''}
          </div>
          <div class="chat-contact-list">
            ${
              eligible.length > 0
                ? eligible
                    .map(({ w, pct }) => {
                      const hist = w.chatHistory || [];
                      const lastMsg = hist[hist.length - 1];
                      const pMan = w.primaryId ? state.menById[w.primaryId] : null;
                      const preview = lastMsg
                        ? lastMsg.text
                        : w.livingWithId === PLAYER_ID
                        ? 'At home with you · Tap to chat'
                        : `Lives with ${pMan?.name?.split(' ')[0] || 'Primary'}`;
                      return `
                        <div class="chat-contact-item ${activeWoman?.id === w.id ? 'active' : ''}" data-chat-select="${w.id}">
                          <div class="avatar-ring">
                            ${renderPortraitHTML({
                              gender: 'female',
                              seed: w.portraitSeed,
                              traits: w.portraitTraits,
                              customPhoto: w.customPhoto,
                              size: 44,
                              attributes: w.attributes,
                            })}
                          </div>
                          <div class="chat-contact-meta">
                            <div class="chat-contact-top">
                              <strong>${esc(w.name)}</strong>
                              <span class="badge ${w.livingWithId === PLAYER_ID ? 'badge-green' : 'badge-gold'}">${pct.toFixed(1)}%</span>
                            </div>
                            <div class="chat-contact-preview">${esc(preview)}</div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
                : `<div class="empty-note">Buy at least <strong>1%</strong> stake in a woman on the Market to unlock chat.</div>`
            }
          </div>
        </aside>

        <!-- Right / Mobile Thread: WhatsApp Conversation -->
        <section class="chat-thread">
          ${
            activeWoman
              ? `
            <div class="chat-thread-head">
              <div class="chat-thread-who">
                <button type="button" class="btn btn-secondary btn-sm chat-back-btn" id="btn-chat-back">←</button>
                <div class="avatar-ring">
                  ${renderPortraitHTML({
                    gender: 'female',
                    seed: activeWoman.portraitSeed,
                    traits: activeWoman.portraitTraits,
                    customPhoto: activeWoman.customPhoto,
                    size: 40,
                    attributes: activeWoman.attributes,
                  })}
                </div>
                <div>
                  <div class="badge-row">
                    <strong>${esc(activeWoman.name)}</strong>
                    ${activeWoman.culture ? `<span class="badge badge-culture">${esc(activeWoman.culture)}</span>` : ''}
                    <span class="badge badge-slate">${activeEntry.pct.toFixed(1)}% Stake</span>
                  </div>
                  <div class="tiny-muted">
                    ${
                      activeAtHome
                        ? `At home · Mood ${Math.round(activeWoman.attributes.mood)} · Stress ${Math.round(activeWoman.attributes.stress)}`
                        : `With ${esc(activePrimary?.name || 'Primary')} (${activePrimary?.culture || ''}) · ${activeWoman.livingStreakWeeks || 0}w`
                    }
                  </div>
                </div>
              </div>
              <button type="button" class="mini-pill" data-open-woman="${activeWoman.id}">Stock ▲</button>
            </div>

            <div class="chat-messages" id="chat-messages-box">
              ${
                (activeWoman.chatHistory || []).length > 0
                  ? activeWoman.chatHistory
                      .map(
                        (m) => `
                    <div class="chat-bubble-row ${m.from === 'ME' ? 'me' : 'her'}">
                      <div class="chat-bubble">${esc(m.text)}</div>
                      <span class="chat-time">W${m.week}${m.from === 'ME' ? ' ✓✓' : ''}</span>
                    </div>
                  `
                      )
                      .join('')
                  : `<div class="empty-note">Say hello or send a message below. Her mood, stress, culture & your stake (${activeEntry.pct.toFixed(1)}%) shape how she replies.</div>`
              }
            </div>

            <div class="chat-composer">
              <div class="chat-quick-prompts">
                ${CHAT_QUICK_OPTIONS.map(
                  (opt) => `
                  <button type="button" class="chat-prompt-chip ${opt.style || ''}" data-chat-quick="${opt.id}">
                    ${esc(opt.label)}
                  </button>
                `
                ).join('')}
              </div>
              <div class="chat-input-row">
                <input type="text" id="chat-custom-input" placeholder="Type a message..." maxlength="160" />
                <button type="button" class="btn btn-primary btn-sm" id="btn-chat-send">Send</button>
              </div>
            </div>
          `
              : `<div class="empty-note" style="margin:auto">Select a woman from your contacts (≥1% stake) to start chatting.</div>`
          }
        </section>
      </div>
    `;
  }

  /* ==================== EVENT WIRING ==================== */
  wireGlobalEvents() {
    this.rootEl.querySelector('#btn-next-week').addEventListener('click', () => {
      this.handleNextWeek();
    });

    this.rootEl.querySelectorAll('.nav-btn').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this.renderGame({ resetScroll: true });
      })
    );

    this.rootEl.querySelector('#btn-debug-toggle').addEventListener('click', () => {
      this.showDebug = !this.showDebug;
      this.renderGame();
    });

    this.rootEl.querySelector('#btn-new-game').addEventListener('click', () => {
      if (confirm('Return to Character Setup to start a new run? Current progress is saved locally.')) {
        this.saveGame();
        this.state = null;
        this.renderSetup();
      }
    });

    if (this.showDebug) {
      this.rootEl.querySelector('#dbg-sim-10')?.addEventListener('click', () => {
        simulateWeeksHeadless(this.state, 10);
        this.saveGame();
        this.renderGame();
        this.flashToast('Simulated +10 weeks cleanly.', true);
      });
      this.rootEl.querySelector('#dbg-sim-50')?.addEventListener('click', () => {
        simulateWeeksHeadless(this.state, 50);
        this.saveGame();
        this.renderGame();
        this.flashToast('Simulated +50 weeks cleanly.', true);
      });
      this.rootEl.querySelector('#dbg-save-now')?.addEventListener('click', () => {
        this.saveGame(true);
      });
    }
  }

  wireTabEvents() {
    const state = this.state;
    const player = state.men[0];

    // Open Woman Modal
    this.rootEl.querySelectorAll('[data-open-woman]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.activeWomanModal) {
          this.activeWomanModal.close();
          this.activeWomanModal = null;
        }
        this.activeWomanModal = openWomanModal(state, el.dataset.openWoman, {
          onMutate: () => {
            this.saveGame();
            this.refreshTopbarOnly();
          },
          onClose: () => {
            this.activeWomanModal = null;
            this.renderGame();
          },
        });
      })
    );

    // Dashboard cancel pending order
    this.rootEl.querySelectorAll('[data-dash-cancel]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const [wid, oid] = btn.dataset.dashCancel.split(':');
        cancelOrder(state, wid, oid);
        this.saveGame();
        this.renderGame();
        this.flashToast('Order cancelled.', true);
      })
    );

    // Finance & Care tab events
    this.rootEl.querySelectorAll('[data-care-target]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.careTargetId = btn.dataset.careTarget;
        this.renderGame();
      })
    );

    this.rootEl.querySelectorAll('[data-fin-care]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const target = state.womenById[this.careTargetId];
        const res = performCareAction(state, player, target, btn.dataset.finCare);
        this.saveGame();
        this.renderGame();
        this.flashToast(
          res.ok ? `${res.action.name} completed for ${target.name}.` : res.reason,
          res.ok
        );
      })
    );

    this.rootEl.querySelectorAll('[data-fin-autocare]').forEach((chk) =>
      chk.addEventListener('change', () => {
        const target = state.womenById[this.careTargetId];
        const added = toggleWomanAutoCare(target, chk.dataset.finAutocare);
        this.saveGame();
        this.renderGame();
        this.flashToast(
          added ? 'Added to weekly Auto-Care.' : 'Removed from Auto-Care.',
          true
        );
      })
    );

    this.rootEl.querySelector('#btn-freelance')?.addEventListener('click', () => {
      const res = performFreelance(state, player);
      this.saveGame();
      this.renderGame();
      this.flashToast(
        res.ok ? `Earned +${fmtCompactRs(res.payoutPaise)} from freelance!` : res.reason,
        res.ok
      );
    });

    this.rootEl.querySelectorAll('[data-take-loan]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const [pid, amtStr] = btn.dataset.takeLoan.split(':');
        const res = takeLoan(state, player, pid, Number(amtStr));
        this.saveGame();
        this.renderGame();
        this.flashToast(
          res.ok ? `Loan approved: +${fmtCompactRs(res.amountPaise)}.` : res.reason,
          res.ok
        );
      })
    );

    this.rootEl.querySelectorAll('[data-repay-loan]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const ln = player.loans.find((l) => l.id === btn.dataset.repayLoan);
        if (!ln) return;
        const res = repayLoanEarly(state, player, ln.id, ln.remainingPrincipalPaise);
        this.saveGame();
        this.renderGame();
        this.flashToast(
          res.ok ? `Repaid ${fmtCompactRs(res.paidPaise)}.` : res.reason,
          res.ok
        );
      })
    );

    this.rootEl.querySelectorAll('[data-open-fd]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const [pid, amtStr] = btn.dataset.openFd.split(':');
        const res = openFixedDeposit(state, player, pid, Number(amtStr));
        this.saveGame();
        this.renderGame();
        this.flashToast(
          res.ok ? `Opened FD for ${fmtCompactRs(res.amountPaise)}.` : res.reason,
          res.ok
        );
      })
    );

    this.rootEl.querySelectorAll('[data-buy-bond]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const res = buyAuthorityBond(state, player, btn.dataset.buyBond, 1);
        this.saveGame();
        this.renderGame();
        this.flashToast(
          res.ok ? `Purchased Authority Bond (${fmtCompactRs(res.costPaise)}).` : res.reason,
          res.ok
        );
      })
    );

    this.rootEl.querySelectorAll('[data-switch-job]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const res = switchJob(state, player, btn.dataset.switchJob);
        this.saveGame();
        this.renderGame();
        this.flashToast(
          res.ok ? `Promoted to ${res.job.title}!` : res.reason,
          res.ok
        );
      })
    );

    // Market tab filters
    const mSearch = this.rootEl.querySelector('#mkt-search');
    if (mSearch) {
      mSearch.addEventListener('input', (e) => {
        this.marketSearch = e.target.value;
        this.renderGame();
        const el = this.rootEl.querySelector('#mkt-search');
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }
    this.rootEl.querySelectorAll('[data-mfilter]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.marketFilter = btn.dataset.mfilter;
        this.renderGame();
      })
    );
    this.rootEl.querySelector('#mkt-sort')?.addEventListener('change', (e) => {
      this.marketSort = e.target.value;
      this.renderGame();
    });

    // Public tab filters
    this.rootEl.querySelectorAll('[data-pub-sub]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.publicSubTab = btn.dataset.pubSub;
        this.renderGame();
      })
    );
    const pSearch = this.rootEl.querySelector('#pub-search');
    if (pSearch) {
      pSearch.addEventListener('input', (e) => {
        this.publicSearch = e.target.value;
        this.renderGame();
        const el = this.rootEl.querySelector('#pub-search');
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }
    this.rootEl.querySelector('#pub-type')?.addEventListener('change', (e) => {
      this.publicTypeFilter = e.target.value;
      this.renderGame();
    });
    this.rootEl.querySelectorAll('[data-expand-man]').forEach((el) =>
      el.addEventListener('click', () => {
        const id = el.dataset.expandMan;
        this.expandedManId = this.expandedManId === id ? null : id;
        this.renderGame();
      })
    );

    // Chat tab wiring
    const chatBox = this.rootEl.querySelector('#chat-messages-box');
    if (chatBox) {
      chatBox.scrollTop = chatBox.scrollHeight;
    }
    this.rootEl.querySelectorAll('[data-chat-select]').forEach((el) =>
      el.addEventListener('click', () => {
        this.chatWomanId = el.dataset.chatSelect;
        this.renderGame();
      })
    );
    this.rootEl.querySelector('#btn-chat-back')?.addEventListener('click', () => {
      this.chatWomanId = null;
      this.renderGame();
    });
    this.rootEl.querySelectorAll('[data-chat-quick]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const opt = CHAT_QUICK_OPTIONS.find((o) => o.id === btn.dataset.chatQuick);
        if (!opt || !this.chatWomanId) return;
        const res = sendChatMessage(state, this.chatWomanId, {
          text: opt.text,
          intent: opt.id,
          costPaise: opt.costPaise || 0,
        });
        if (!res.ok) {
          this.flashToast(res.reason, false);
          return;
        }
        this.renderGame();
      })
    );
    const sendCustom = () => {
      const inp = this.rootEl.querySelector('#chat-custom-input');
      if (!inp || !this.chatWomanId) return;
      const txt = inp.value.trim();
      if (!txt) return;
      const res = sendChatMessage(state, this.chatWomanId, { text: txt });
      if (!res.ok) {
        this.flashToast(res.reason, false);
        return;
      }
      this.renderGame();
      const nextInp = this.rootEl.querySelector('#chat-custom-input');
      if (nextInp) nextInp.focus();
    };
    this.rootEl.querySelector('#btn-chat-send')?.addEventListener('click', sendCustom);
    this.rootEl.querySelector('#chat-custom-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendCustom();
      }
    });
  }
}
