import { PAISE_PER_RS } from '../engine/constants.js';
import { resolvePendingIpos } from '../engine/turnEngine.js';
import { computeAppeal } from '../engine/worth.js';
import { renderPortraitHTML } from '../portrait/faceGen.js';
import { esc, fmtCompactRs, fmtPrice } from './format.js';

/**
 * Interactive Book-Building IPO Auction Modal (Week 7 Family IPO & New Woman IPOs).
 */
export function openIpoModal(state, { onResolved }) {
  const bidsByWoman = {};
  for (const wid of state.pendingIpoWomanIds) {
    const w = state.womenById[wid];
    if (w) {
      bidsByWoman[wid] = {
        qty: 0,
        maxPriceRs: Number((w.ipoPrice / PAISE_PER_RS).toFixed(2)),
      };
    }
  }

  let results = null;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  document.body.appendChild(overlay);

  const render = () => {
    const player = state.men[0];

    if (results) {
      overlay.innerHTML = `
        <div class="modal-card modal-lg">
          <div class="modal-header">
            <div>
              <span class="badge badge-gold">AUCTION CLEARED · WEEK ${state.week}</span>
              <h2 class="modal-title">IPO Allocation Results</h2>
            </div>
          </div>
          <div class="modal-body">
            ${results
              .map((r) => {
                const w = state.womenById[r.womanId];
                const pMan = r.primaryId ? state.menById[r.primaryId] : null;
                const playerWin = r.winners.find((x) => x.manId === player.id);
                return `
                  <div class="subcard mb-12">
                    <div class="ipo-res-head">
                      <div class="ipo-res-who">
                        <div class="avatar-ring">
                          ${renderPortraitHTML({
                            gender: 'female',
                            seed: w.portraitSeed,
                            traits: w.portraitTraits,
                            customPhoto: w.customPhoto,
                            size: 52,
                          })}
                        </div>
                        <div>
                          <strong>${esc(w.name)}</strong>
                          <div class="tiny-muted">Indicative ${fmtPrice(r.ipoPrice)} → Clearing <strong>${fmtPrice(r.clearingPrice)}</strong></div>
                        </div>
                      </div>
                      <div class="ipo-res-primary">
                        ${
                          pMan?.isPlayer
                            ? `<span class="badge badge-green">YOU KEPT PRIMARY!</span>`
                            : `<span class="badge badge-danger">LIVES WITH: ${esc(pMan?.name || 'None')}</span>`
                        }
                      </div>
                    </div>
                    <div class="ipo-res-stats">
                      <span>Your Allocation: <strong>${playerWin ? playerWin.qty.toLocaleString() : 0}</strong> shares (${playerWin ? fmtCompactRs(playerWin.costPaise) : '0 rs'})</span>
                      <span>Top Winner: <strong>${esc(r.winners[0]?.name || '—')}</strong> (${r.winners[0]?.qty.toLocaleString() || 0})</span>
                    </div>
                  </div>
                `;
              })
              .join('')}
            <button type="button" class="btn btn-primary btn-lg w-full" id="btn-ipo-done">Continue to Open Market →</button>
          </div>
        </div>
      `;
      overlay.querySelector('#btn-ipo-done').addEventListener('click', () => {
        overlay.remove();
        onResolved();
      });
      return;
    }

    const totalCommittedPaise = Object.entries(bidsByWoman).reduce((sum, [wid, b]) => {
      return sum + Math.floor(b.qty || 0) * Math.round((b.maxPriceRs || 0) * PAISE_PER_RS);
    }, 0);

    overlay.innerHTML = `
      <div class="modal-card modal-lg">
        <div class="modal-header">
          <div>
            <span class="badge badge-danger">BOOK-BUILDING AUCTION · WEEK ${state.week}</span>
            <h2 class="modal-title">Stake IPO Auction Window</h2>
            <div class="tiny-muted">Authority retains 30%. 70% goes to highest bidders at uniform clearing price.</div>
          </div>
          <div class="ipo-cash-pill">
            <div class="tiny-muted">Your Free Cash</div>
            <strong>${fmtCompactRs(player.cash)}</strong>
          </div>
        </div>

        <div class="modal-body">
          ${state.pendingIpoWomanIds
            .map((wid) => {
              const w = state.womenById[wid];
              const floatShares = Math.round(w.totalShares * 0.70);
              const bid = bidsByWoman[wid];
              const bidCost = Math.floor(bid.qty || 0) * Math.round((bid.maxPriceRs || 0) * PAISE_PER_RS);
              return `
                <div class="subcard mb-12">
                  <div class="ipo-woman-head">
                    <div class="ipo-res-who">
                      <div class="avatar-ring">
                        ${renderPortraitHTML({
                          gender: 'female',
                          seed: w.portraitSeed,
                          traits: w.portraitTraits,
                          customPhoto: w.customPhoto,
                          size: 56,
                          attributes: w.attributes,
                        })}
                      </div>
                      <div>
                        <div class="badge-row">
                          ${w.role === 'WIFE' ? '<span class="badge badge-gold">YOUR WIFE</span>' : ''}
                          ${w.role === 'DAUGHTER' ? '<span class="badge badge-purple">YOUR DAUGHTER</span>' : ''}
                          <span class="badge badge-slate">Appeal ${computeAppeal(w).toFixed(0)}</span>
                        </div>
                        <h3>${esc(w.name)} (${w.age})</h3>
                        <div class="tiny-muted">
                          Valuation: <strong>${fmtCompactRs(w.valuationWorthPaise)}</strong> ·
                          Total: ${w.totalShares.toLocaleString()} sh ·
                          70% Float: <strong>${floatShares.toLocaleString()}</strong> sh ·
                          IPO Price: <strong>${fmtPrice(w.ipoPrice)}</strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div class="ipo-bid-grid">
                    <label class="field-box">
                      <span>Bid Shares Qty</span>
                      <input type="number" step="1000" min="0" max="${floatShares}" data-ipo-qty="${wid}" value="${bid.qty}" />
                    </label>
                    <label class="field-box">
                      <span>Max Bid Price (rs/sh)</span>
                      <input type="number" step="0.10" min="0.5" data-ipo-price="${wid}" value="${bid.maxPriceRs}" />
                    </label>
                  </div>

                  <div class="quick-pcts">
                    <button type="button" class="mini-pill" data-ipo-preset="${wid}:0">Skip (0)</button>
                    <button type="button" class="mini-pill" data-ipo-preset="${wid}:0.05">5% Stake</button>
                    <button type="button" class="mini-pill" data-ipo-preset="${wid}:0.15">15% Stake</button>
                    <button type="button" class="mini-pill" data-ipo-preset="${wid}:0.26">26% Primary Run</button>
                    <button type="button" class="mini-pill" data-ipo-max="${wid}">Max Affordable</button>
                  </div>

                  <div class="tiny-muted mt-8">
                    Max Bid Commitment: <strong>${fmtCompactRs(bidCost)}</strong>
                    ${bidCost > player.cash ? '<span class="neg"> (Exceeds your free cash!)</span>' : ''}
                  </div>
                </div>
              `;
            })
            .join('')}

          <div class="ipo-footer-bar">
            <div>
              Total Bid Commitment: <strong class="${totalCommittedPaise > player.cash ? 'neg' : 'pos'}">${fmtCompactRs(totalCommittedPaise)}</strong>
              / ${fmtCompactRs(player.cash)}
            </div>
            <button type="button" class="btn btn-primary btn-lg" id="btn-clear-ipo" ${totalCommittedPaise > player.cash ? 'disabled' : ''}>
              Submit Bids & Clear Auction →
            </button>
          </div>
        </div>
      </div>
    `;

    overlay.querySelectorAll('[data-ipo-qty]').forEach((inp) =>
      inp.addEventListener('input', (e) => {
        bidsByWoman[inp.dataset.ipoQty].qty = Math.max(0, Math.floor(Number(e.target.value) || 0));
        render();
      })
    );
    overlay.querySelectorAll('[data-ipo-price]').forEach((inp) =>
      inp.addEventListener('change', (e) => {
        bidsByWoman[inp.dataset.ipoPrice].maxPriceRs = Math.max(0.5, Number(e.target.value) || 1);
        render();
      })
    );
    overlay.querySelectorAll('[data-ipo-preset]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const [wid, pctStr] = btn.dataset.ipoPreset.split(':');
        const w = state.womenById[wid];
        bidsByWoman[wid].qty = Math.round(w.totalShares * Number(pctStr));
        render();
      })
    );
    overlay.querySelectorAll('[data-ipo-max]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const wid = btn.dataset.ipoMax;
        const w = state.womenById[wid];
        const maxP = Math.round((bidsByWoman[wid].maxPriceRs || 1) * PAISE_PER_RS);
        const otherCost = Object.entries(bidsByWoman).reduce((s, [id, b]) => {
          if (id === wid) return s;
          return s + Math.floor(b.qty || 0) * Math.round((b.maxPriceRs || 0) * PAISE_PER_RS);
        }, 0);
        const avail = Math.max(0, player.cash - otherCost);
        bidsByWoman[wid].qty = Math.min(
          Math.round(w.totalShares * 0.70),
          Math.floor(avail / Math.max(10, maxP))
        );
        render();
      })
    );

    overlay.querySelector('#btn-clear-ipo').addEventListener('click', () => {
      const formatted = {};
      for (const [wid, b] of Object.entries(bidsByWoman)) {
        if (b.qty > 0) {
          formatted[wid] = [
            {
              qty: Math.floor(b.qty),
              maxPricePaise: Math.round(b.maxPriceRs * PAISE_PER_RS),
            },
          ];
        }
      }
      const out = resolvePendingIpos(state, formatted);
      results = out.results;
      render();
    });
  };

  render();
}
