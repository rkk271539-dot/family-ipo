import { LAKH_PAISE, PAISE_PER_RS } from '../engine/constants.js';

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function fmtPrice(paise) {
  return `${(Number(paise || 0) / PAISE_PER_RS).toFixed(2)} rs`;
}

export function fmtRs(paise) {
  const rs = Math.round(Number(paise || 0) / PAISE_PER_RS);
  return `${rs.toLocaleString('en-IN')} rs`;
}

export function fmtCompactRs(paise) {
  const p = Number(paise || 0);
  const abs = Math.abs(p);
  const sign = p < 0 ? '-' : '';
  if (abs >= 100 * LAKH_PAISE) {
    return `${sign}${(abs / (100 * LAKH_PAISE)).toFixed(2)} Cr`;
  }
  if (abs >= LAKH_PAISE) {
    return `${sign}${(abs / LAKH_PAISE).toFixed(2)} L`;
  }
  if (abs >= 1000 * PAISE_PER_RS) {
    return `${sign}${(abs / (1000 * PAISE_PER_RS)).toFixed(1)}K rs`;
  }
  return `${sign}${Math.round(abs / PAISE_PER_RS)} rs`;
}

export function fmtPct(val, digits = 2) {
  return `${Number(val || 0).toFixed(digits)}%`;
}

export function fmtSignedPct(val, digits = 2) {
  const n = Number(val || 0);
  const prefix = n > 0 ? '+' : '';
  return `${prefix}${n.toFixed(digits)}%`;
}
