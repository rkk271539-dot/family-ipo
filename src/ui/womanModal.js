import {
  AUTHORITY_ID,
  CARE_ACTIONS,
  MAX_WEEKLY_SLOTS,
  PAISE_PER_RS,
  PLAYER_ID,
} from '../engine/constants.js';
import { getOwnedShares } from '../engine/accounting.js';
import {
  canPerformCare,
  issueDebtShares,
  performCareAction,
  redeemDebtShares,
  toggleWomanAutoCare,
} from '../engine/careAndFinance.js';
import {
  cancelOrder,
  getBookSummary,
  getCircuitBand,
  placeLimitBuy,
  placeLimitSell,
  placeMarketBuy,
} from '../engine/orderBook.js';
import {
  computeAppeal,
  computeIntrinsicSharePricePaise,
} from '../engine/worth.js';
import { renderPortraitHTML } from '../portrait/faceGen.js';
import { renderLineChartSVG } from './charts.js';
import { esc, fmtCompactRs, fmtPct, fmtPrice, fmtSignedPct } from './format.js';

export function openWomanModal(state, womanId, { onMutate, onClose }) {
  let chartMode = 'price'; // 'price' | 'pct'
  let chartRange = 'ALL'; // '6W' | '24W' | 'ALL'
  let orderTab = 'BUY'; // 'BUY' | 'SELL' | 'DEBT'
  let feedback = null;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  document.body.appendChild(overlay);

  const close = () => {
    overlay.remove();
    if (onClose) onClose();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  const render = () => {
    const woman = state.womenById[womanId];
    if (!woman) return close();
    const prevScroll = overlay.querySelector('.modal-card')?.scrollTop || 0;

    const player = state.men[0];
    const primaryMan = woman.primaryId ? state.menById[woman.primaryId] : null;
    const isPlayerPrimary =
      woman.livingWithId === PLAYER_ID && (!woman.listed || woman.primaryId === PLAYER_ID);

    const appeal = computeAppeal(woman);
    const fairPrice = woman.listed
      ? computeIntrinsicSharePricePaise(woman, state.marketMood)
      : 0;
    const marketCap = woman.listed ? woman.lastPrice * woman.totalShares : 0;

    // Weekly / live price change
    const hist = woman.priceHistory || [];
    const lastHist = hist[hist.length - 1];
    const prevP =
      lastHist && woman.lastPrice !== lastHist.price
        ? lastHist.price
        : hist.length >= 2
        ? hist[hist.length - 2].price
        : woman.ipoPrice || woman.lastPrice;
    const chgPct = woman.listed
      ? ((woman.lastPrice - prevP) / Math.max(10, prevP)) * 100
      : 0;

    // Filter chart points by range
    let slicedHist = hist;
    if (chartRange === '6W' && hist.length > 6) slicedHist = hist.slice(-6);
    else if (chartRange === '24W' && hist.length > 24) slicedHist = hist.slice(-24);

    const chartPoints = slicedHist.map((pt) => ({
      x: pt.week,
      y: chartMode === 'price' ? pt.price / PAISE_PER_RS : pt.primaryPct || 0,
    }));

    // Cap table: collect Authority + all men with > 0 shares
    const holders = [];
    const authOwned = getOwnedShares(state.authority, woman.id);
    if (woman.listed && authOwned > 0) {
      holders.push({
        id: AUTHORITY_ID,
        name: 'Central Bond Authority',
        shares: authOwned,
        isAuthority: true,
        isPrimary: false,
        isPlayer: false,
      });
    }
    for (const m of state.men) {
      const s = getOwnedShares(m, woman.id);
      if (s > 0) {
        holders.push({
          id: m.id,
          name: m.name,
          shares: s,
          isAuthority: false,
          isPrimary: woman.primaryId === m.id,
          isPlayer: m.isPlayer,
        });
      }
    }
    holders.sort((a, b) => b.shares - a.shares);

    // Order book & player pending orders
    const book = woman.listed ? getBookSummary(woman, 5) : null;
    const band = woman.listed ? getCircuitBand(woman) : null;
    const playerHold = player.holdings[woman.id] || { shares: 0, lockedShares: 0 };
    const playerOwned = playerHold.shares + playerHold.lockedShares;
    const playerDebtShares = player.debtShares?.[woman.id] || 0;

    const playerOrders = woman.listed
      ? [
          ...woman.orderBook.buys.filter((o) => o.manId === PLAYER_ID),
          ...woman.orderBook.sells.filter((o) => o.manId === PLAYER_ID),
        ]
      : [];

    // Latest 3 transactions (GDD 7.3 / 8.6)
    const latest3 = (woman.trades || []).slice(-3).reverse();

    const attrEntries = [
      ['Looks', woman.attributes.looks, 'var(--accent-pink)'],
      ['Health', woman.attributes.health, 'var(--accent-green)'],
      ['Education', woman.attributes.education, 'var(--accent-blue)'],
      ['Charm', woman.attributes.charm, 'var(--accent-gold)'],
      ['Talent', woman.attributes.talent, 'var(--accent-purple)'],
      ['Fame', woman.attributes.fame, 'var(--accent-cyan)'],
      ['Fitness', woman.attributes.fitness, 'var(--accent-green)'],
      ['Mood', woman.attributes.mood, 'var(--accent-blue)'],
      ['Loyalty', woman.attributes.loyalty, 'var(--accent-gold)'],
      ['Stress', woman.attributes.stress, 'var(--accent-red)'],
    ];

    overlay.innerHTML = `
      <div class="modal-card modal-lg">
        <div class="modal-header">
          <div class="woman-hero-left">
            <div class="avatar-ring avatar-lg">
              ${renderPortraitHTML({
                gender: 'female',
                seed: woman.portraitSeed,
                traits: woman.portraitTraits,
                customPhoto: woman.customPhoto,
                size: 72,
                attributes: woman.attributes,
              })}
            </div>
            <div>
              <div class="badge-row">
                ${woman.role === 'WIFE' ? '<span class="badge badge-gold">WIFE</span>' : ''}
                ${woman.role === 'DAUGHTER' ? '<span class="badge badge-purple">DAUGHTER</span>' : ''}
                ${isPlayerPrimary ? '<span class="badge badge-green">YOUR PRIMARY</span>' : ''}
                ${woman.culture ? `<span class="badge badge-culture">${esc(woman.culture)}</span>` : ''}
                ${!woman.listed ? `<span class="badge badge-warn">IPO WEEK ${woman.ipoWeek}</span>` : ''}
              </div>
              <h2 class="modal-title">${esc(woman.name)} <span class="muted-age">· Age ${woman.age}</span></h2>
              <div class="woman-subline">
                Appeal <strong>${appeal.toFixed(0)}</strong>
                ${
                  woman.listed
                    ? ` · Cap <strong>${fmtCompactRs(marketCap)}</strong> · Shares <strong>${woman.totalShares.toLocaleString()}</strong>`
                    : ' · Household Prep'
                }
              </div>
            </div>
          </div>
          <div class="woman-hero-right">
            ${
              woman.listed
                ? `<div class="price-big">${fmtPrice(woman.lastPrice)}</div>
                   <div class="${chgPct >= 0 ? 'pos' : 'neg'}">${fmtSignedPct(chgPct)} · Fair ~${fmtPrice(fairPrice)}</div>`
                : `<div class="price-big muted-text">Unlisted</div>`
            }
            <button type="button" class="btn-icon-close" id="btn-close-woman">✕</button>
          </div>
        </div>

        <div class="modal-body">
          ${
            feedback
              ? `<div class="toast-inline ${feedback.ok ? 'ok' : 'err'}">${esc(feedback.msg)}</div>`
              : ''
          }

          <!-- Currently Lives With Banner -->
          <div class="lives-with-banner">
            <div class="lw-label">CURRENTLY LIVES WITH</div>
            ${
              primaryMan
                ? `<div class="lw-person">
                    <div class="avatar-ring">
                      ${renderPortraitHTML({
                        gender: 'male',
                        seed: primaryMan.portraitSeed,
                        traits: primaryMan.portraitTraits,
                        customPhoto: primaryMan.customPhoto,
                        size: 36,
                      })}
                    </div>
                    <div>
                      <strong>${esc(primaryMan.name)}</strong>
                      ${primaryMan.isPlayer ? '<span class="badge badge-green">YOU</span>' : `<span class="badge badge-slate">${esc(primaryMan.type)}</span>`}
                      ${primaryMan.culture ? `<span class="badge badge-culture">${esc(primaryMan.culture)}</span>` : ''}
                      <div class="tiny-muted">
                        With him: <strong>${woman.livingStreakWeeks || 0}w</strong> (since W${woman.primarySinceWeek || 1})
                        ${woman.tookPrimarySurname ? ' · <span class="pos">10W Surname ✓</span>' : ` · 10W Surname (${Math.max(0, 10 - (woman.livingStreakWeeks || 0))}w)`}
                        ${woman.adoptedPrimaryCulture ? ' · <span class="pos">25W Culture ✓</span>' : ` · 25W Culture (${Math.max(0, 25 - (woman.livingStreakWeeks || 0))}w)`}
                      </div>
                    </div>
                  </div>`
                : `<div class="tiny-muted">Bond Authority Custody</div>`
            }
            <div class="lw-stake">
              Your Stake: <strong>${playerOwned.toLocaleString()}</strong>
              ${woman.listed ? `(${fmtPct((playerOwned / woman.totalShares) * 100)})` : ''}
              ${playerDebtShares > 0 ? `<span class="neg"> · Debt: ${playerDebtShares.toLocaleString()}</span>` : ''}
            </div>
          </div>

          <!-- Chart + Attributes Grid -->
          <div class="woman-two-col">
            <div class="subcard">
              <div class="subcard-head">
                <span>${chartMode === 'price' ? 'Share Price Chart' : 'Primary % Ownership'}</span>
                <div class="btn-group">
                  <button type="button" class="mini-pill ${chartMode === 'price' ? 'active' : ''}" data-cmode="price">Price</button>
                  <button type="button" class="mini-pill ${chartMode === 'pct' ? 'active' : ''}" data-cmode="pct">% Own</button>
                  <button type="button" class="mini-pill ${chartRange === '6W' ? 'active' : ''}" data-crange="6W">6W</button>
                  <button type="button" class="mini-pill ${chartRange === '24W' ? 'active' : ''}" data-crange="24W">24W</button>
                  <button type="button" class="mini-pill ${chartRange === 'ALL' ? 'active' : ''}" data-crange="ALL">ALL</button>
                </div>
              </div>
              ${
                woman.listed
                  ? renderLineChartSVG(chartPoints, {
                      color: chartMode === 'price' ? 'auto' : '#eab308',
                      valueFormatter: (v) =>
                        chartMode === 'price' ? `${v.toFixed(2)} rs` : `${v.toFixed(1)}%`,
                      label: chartMode === 'price' ? 'Last Price (rs)' : 'Primary Holder %',
                    })
                  : `<div class="chart-empty">Valuation reveals at end of Week 6; IPO auction in Week 7.</div>`
              }
            </div>

            <div class="subcard">
              <div class="subcard-head"><span>Attributes</span><span class="tiny-muted">Care Velocity: ${(woman.careVelocity || 0).toFixed(2)}</span></div>
              <div class="attr-bars">
                ${attrEntries
                  .map(
                    ([lbl, val, col]) => `
                    <div class="attr-row">
                      <span class="attr-name">${lbl}</span>
                      <div class="attr-track"><div class="attr-fill" style="width:${Math.min(100, val)}%;background:${col}"></div></div>
                      <span class="attr-val">${Math.round(val)}</span>
                    </div>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          ${
            woman.listed
              ? `
          <!-- Trading & Order Book Grid -->
          <div class="woman-two-col">
            <div class="subcard">
              <div class="subcard-head">
                <span>Order Entry</span>
                <span class="tiny-muted">Cash: ${fmtCompactRs(player.cash)}</span>
              </div>
              <div class="pill-tabs compact-tabs">
                <button type="button" class="pill-btn ${orderTab === 'BUY' ? 'active' : ''}" data-otab="BUY">Buy</button>
                <button type="button" class="pill-btn ${orderTab === 'SELL' ? 'active' : ''}" data-otab="SELL">Sell</button>
                <button type="button" class="pill-btn ${orderTab === 'DEBT' ? 'active' : ''}" data-otab="DEBT">Debt Shares</button>
              </div>
              <div class="tiny-muted band-note">
                Weekly +/-5% Band: <strong>${fmtPrice(band.minPrice)}</strong> – <strong>${fmtPrice(band.maxPrice)}</strong>
              </div>

              ${
                orderTab === 'BUY'
                  ? `
                <div class="order-form">
                  <label class="field-box">
                    <span>Limit Price (rs)</span>
                    <input type="number" step="0.05" id="ord-buy-price" value="${((book.bestAsk || woman.lastPrice) / PAISE_PER_RS).toFixed(2)}" />
                  </label>
                  <label class="field-box">
                    <span>Quantity (Free Cash allows ~${Math.floor(player.cash / Math.max(10, (book.bestAsk || woman.lastPrice) * 1.003)).toLocaleString()})</span>
                    <input type="number" step="100" id="ord-buy-qty" value="${Math.min(5000, Math.max(100, Math.floor(player.cash / Math.max(10, woman.lastPrice * 2))))}" />
                  </label>
                  <div class="order-btn-row">
                    <button type="button" class="btn btn-primary flex-1" id="btn-limit-buy">Place Limit Buy</button>
                    <button type="button" class="btn btn-accent" id="btn-market-buy">Market Buy</button>
                  </div>
                </div>`
                  : orderTab === 'SELL'
                  ? `
                <div class="order-form">
                  <div class="tiny-muted">Free Shares: <strong>${playerHold.shares.toLocaleString()}</strong> · Locked: ${playerHold.lockedShares.toLocaleString()}</div>
                  <label class="field-box">
                    <span>Limit Sell Price (rs)</span>
                    <input type="number" step="0.05" id="ord-sell-price" value="${((book.bestBid || woman.lastPrice) / PAISE_PER_RS).toFixed(2)}" />
                  </label>
                  <label class="field-box">
                    <span>Quantity</span>
                    <input type="number" step="100" id="ord-sell-qty" value="${Math.min(playerHold.shares, 1000)}" />
                  </label>
                  <div class="quick-pcts">
                    <button type="button" class="mini-pill" data-sell-pct="0.25">25%</button>
                    <button type="button" class="mini-pill" data-sell-pct="0.50">50%</button>
                    <button type="button" class="mini-pill" data-sell-pct="1.00">100%</button>
                  </div>
                  <button type="button" class="btn btn-danger w-full" id="btn-limit-sell">Place Limit Sell</button>
                </div>`
                  : `
                <div class="order-form">
                  <div class="tiny-muted">Borrow cash against share-indexed Debt Shares (redeemable at market price). Owed: <strong>${playerDebtShares.toLocaleString()}</strong></div>
                  <label class="field-box">
                    <span>Shares Quantity</span>
                    <input type="number" step="100" id="ord-debt-qty" value="1000" />
                  </label>
                  <div class="order-btn-row">
                    <button type="button" class="btn btn-secondary flex-1" id="btn-issue-debt">Issue Debt Shares</button>
                    <button type="button" class="btn btn-primary flex-1" id="btn-redeem-debt">Redeem</button>
                  </div>
                </div>`
              }

              ${
                playerOrders.length > 0
                  ? `<div class="pending-mini-list">
                      <div class="tiny-muted">Your Pending Orders</div>
                      ${playerOrders
                        .map(
                          (o) => `
                        <div class="pending-item">
                          <span class="${o.side === 'BUY' ? 'pos' : 'neg'}">${o.side}</span>
                          <span>${o.remainingQty.toLocaleString()} @ ${fmtPrice(o.pricePaise)}</span>
                          <button type="button" class="mini-pill danger" data-cancel-ord="${o.id}">Cancel</button>
                        </div>`
                        )
                        .join('')}
                    </div>`
                  : ''
              }
            </div>

            <div class="subcard">
              <div class="subcard-head">
                <span>Order Book</span>
                <span class="tiny-muted">Spread: ${book.spread !== null ? fmtPrice(book.spread) : '—'}</span>
              </div>
              <div class="ob-grid">
                <div>
                  <div class="ob-col-head pos">BIDS (${book.totalBidQty.toLocaleString()})</div>
                  ${
                    book.bidLevels.length > 0
                      ? book.bidLevels
                          .map(
                            (l) =>
                              `<div class="ob-row"><span class="pos">${fmtPrice(l.pricePaise)}</span><span>${l.qty.toLocaleString()}</span></div>`
                          )
                          .join('')
                      : '<div class="tiny-muted">No bids</div>'
                  }
                </div>
                <div>
                  <div class="ob-col-head neg">ASKS (${book.totalAskQty.toLocaleString()})</div>
                  ${
                    book.askLevels.length > 0
                      ? book.askLevels
                          .map(
                            (l) =>
                              `<div class="ob-row"><span class="neg">${fmtPrice(l.pricePaise)}</span><span>${l.qty.toLocaleString()}</span></div>`
                          )
                          .join('')
                      : '<div class="tiny-muted">No asks</div>'
                  }
                </div>
              </div>

              <div class="subcard-head mt-12"><span>Latest 3 Transactions</span></div>
              <div class="ledger-list">
                ${
                  latest3.length > 0
                    ? latest3
                        .map(
                          (t) => `
                      <div class="ledger-row">
                        <span>W${t.week} · <strong>${fmtPrice(t.pricePaise)}</strong> × ${t.qty.toLocaleString()}</span>
                        <span class="tiny-muted">${esc(t.buyerName.split(' ')[0])} ← ${esc(t.sellerName.split(' ')[0])}</span>
                      </div>`
                        )
                        .join('')
                    : '<div class="tiny-muted">No trades recorded yet</div>'
                }
              </div>
            </div>
          </div>

          <!-- Cap Table -->
          <div class="subcard mt-12">
            <div class="subcard-head">
              <span>Cap Table & Shareholders (${holders.length})</span>
              <span class="tiny-muted">Authority Band: 10%–30%</span>
            </div>
            <div class="cap-list">
              ${holders
                .slice(0, 12)
                .map((h) => {
                  const pct = (h.shares / woman.totalShares) * 100;
                  return `
                    <div class="cap-row ${h.isPrimary ? 'cap-primary' : ''} ${h.isPlayer ? 'cap-player' : ''}">
                      <div class="cap-name">
                        ${esc(h.name)}
                        ${h.isAuthority ? '<span class="badge badge-slate">AUTHORITY</span>' : ''}
                        ${h.isPrimary ? '<span class="badge badge-gold">PRIMARY</span>' : ''}
                        ${h.isPlayer ? '<span class="badge badge-green">YOU</span>' : ''}
                      </div>
                      <div class="cap-nums">
                        <span>${h.shares.toLocaleString()}</span>
                        <strong>${fmtPct(pct)}</strong>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>`
              : ''
          }

          <!-- Primary-Only Care Actions -->
          <div class="subcard mt-12">
            <div class="subcard-head">
              <span>Care & Boost Actions ${isPlayerPrimary ? `(Slots left: ${MAX_WEEKLY_SLOTS - (player.slotsUsed || 0)}/7)` : '(Primary Holder Only)'}</span>
            </div>
            ${
              isPlayerPrimary
                ? `<div class="care-mini-grid">
                    ${CARE_ACTIONS.filter((a) => !a.postIpoOnly || woman.listed)
                      .map((a) => {
                        const chk = canPerformCare(state, player, woman, a.id);
                        const isAuto = (woman.autoCare || []).includes(a.id);
                        return `
                          <div class="care-card-wrap ${isAuto ? 'auto-active' : ''}">
                            <button type="button" class="care-btn ${chk.ok ? '' : 'disabled'}" data-care-id="${a.id}" ${chk.ok ? '' : 'disabled'}>
                              <div class="care-btn-top"><strong>${esc(a.name)}</strong><span>${a.slots}s · ${fmtCompactRs(a.cashPaise)}</span></div>
                              <div class="care-btn-note">${esc(a.note)}</div>
                            </button>
                            <div class="auto-care-bar">
                              <label class="auto-check-label">
                                <input type="checkbox" data-modal-autocare="${a.id}" ${isAuto ? 'checked' : ''} />
                                Auto every week
                              </label>
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
                : `<div class="tiny-muted">Primary provider: <strong>${esc(primaryMan?.name || 'None')}</strong>${
                    (woman.careLog || []).length > 0
                      ? ` · Recent care: ${woman.careLog
                          .slice(-3)
                          .reverse()
                          .map((c) => {
                            const act = CARE_ACTIONS.find((x) => x.id === c.actionId);
                            return `W${c.week} ${act?.name || c.actionId}`;
                          })
                          .join(', ')}`
                      : ''
                  }</div>`
            }
          </div>
        </div>
      </div>
    `;

    // Restore scroll position smoothly
    const modalCard = overlay.querySelector('.modal-card');
    if (modalCard) modalCard.scrollTop = prevScroll;

    // Wire close
    overlay.querySelector('#btn-close-woman').addEventListener('click', close);

    // Chart controls
    overlay.querySelectorAll('[data-cmode]').forEach((b) =>
      b.addEventListener('click', () => {
        chartMode = b.dataset.cmode;
        render();
      })
    );
    overlay.querySelectorAll('[data-crange]').forEach((b) =>
      b.addEventListener('click', () => {
        chartRange = b.dataset.crange;
        render();
      })
    );

    // Order tabs
    overlay.querySelectorAll('[data-otab]').forEach((b) =>
      b.addEventListener('click', () => {
        orderTab = b.dataset.otab;
        feedback = null;
        render();
      })
    );

    // Quick sell pct
    overlay.querySelectorAll('[data-sell-pct]').forEach((b) =>
      b.addEventListener('click', () => {
        const pct = Number(b.dataset.sellPct);
        const inp = overlay.querySelector('#ord-sell-qty');
        if (inp) inp.value = Math.floor(playerHold.shares * pct);
      })
    );

    // Limit Buy
    overlay.querySelector('#btn-limit-buy')?.addEventListener('click', () => {
      const pRs = Number(overlay.querySelector('#ord-buy-price').value);
      const qty = Number(overlay.querySelector('#ord-buy-qty').value);
      const res = placeLimitBuy(state, PLAYER_ID, woman.id, Math.round(pRs * PAISE_PER_RS), qty);
      feedback = res.ok
        ? { ok: true, msg: `Buy order placed: ${res.filledQty.toLocaleString()} filled, ${res.remainingQty.toLocaleString()} pending.` }
        : { ok: false, msg: res.reason };
      onMutate();
      render();
    });

    // Market Buy
    overlay.querySelector('#btn-market-buy')?.addEventListener('click', () => {
      const qty = Number(overlay.querySelector('#ord-buy-qty').value);
      const res = placeMarketBuy(state, PLAYER_ID, woman.id, qty);
      feedback = res.ok
        ? { ok: true, msg: `Market buy filled ${res.filledQty.toLocaleString()} shares!` }
        : { ok: false, msg: res.reason };
      onMutate();
      render();
    });

    // Limit Sell
    overlay.querySelector('#btn-limit-sell')?.addEventListener('click', () => {
      const pRs = Number(overlay.querySelector('#ord-sell-price').value);
      const qty = Number(overlay.querySelector('#ord-sell-qty').value);
      const res = placeLimitSell(state, PLAYER_ID, woman.id, Math.round(pRs * PAISE_PER_RS), qty);
      feedback = res.ok
        ? { ok: true, msg: `Sell order placed: ${res.filledQty.toLocaleString()} filled, ${res.remainingQty.toLocaleString()} listed.` }
        : { ok: false, msg: res.reason };
      onMutate();
      render();
    });

    // Debt Shares
    overlay.querySelector('#btn-issue-debt')?.addEventListener('click', () => {
      const qty = Number(overlay.querySelector('#ord-debt-qty').value);
      const res = issueDebtShares(state, player, woman.id, qty);
      feedback = res.ok
        ? { ok: true, msg: `Issued ${res.qty.toLocaleString()} debt shares for ${fmtCompactRs(res.proceedsPaise)}.` }
        : { ok: false, msg: res.reason };
      onMutate();
      render();
    });

    overlay.querySelector('#btn-redeem-debt')?.addEventListener('click', () => {
      const qty = Number(overlay.querySelector('#ord-debt-qty').value);
      const res = redeemDebtShares(state, player, woman.id, qty);
      feedback = res.ok
        ? { ok: true, msg: `Redeemed ${res.qty.toLocaleString()} debt shares for ${fmtCompactRs(res.costPaise)}.` }
        : { ok: false, msg: res.reason };
      onMutate();
      render();
    });

    // Cancel pending orders
    overlay.querySelectorAll('[data-cancel-ord]').forEach((b) =>
      b.addEventListener('click', () => {
        cancelOrder(state, woman.id, b.dataset.cancelOrd);
        feedback = { ok: true, msg: 'Order cancelled and funds/shares unlocked.' };
        onMutate();
        render();
      })
    );

    // Care actions
    overlay.querySelectorAll('[data-care-id]').forEach((b) =>
      b.addEventListener('click', () => {
        const res = performCareAction(state, player, woman, b.dataset.careId);
        feedback = res.ok
          ? { ok: true, msg: `Completed ${res.action.name} for ${woman.name}!` }
          : { ok: false, msg: res.reason };
        onMutate();
        render();
      })
    );

    // Auto-care checkboxes
    overlay.querySelectorAll('[data-modal-autocare]').forEach((chk) =>
      chk.addEventListener('change', () => {
        toggleWomanAutoCare(woman, chk.dataset.modalAutocare);
        onMutate();
        render();
      })
    );
  };

  render();
  return { refresh: render, close };
}
