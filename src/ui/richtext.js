// <mde-richtext>: a label box that shows ordinary text with equations drawn as real maths.
// - Type and edit the text anywhere with the cursor, as in any text box.
// - Equations are single "chips" (click one to edit it in the equation editor; Backspace deletes it).
// - Its value is the label string: text with maths between $...$ ($\displaystyle ...$ for display style),
//   so it works with the rest of the app exactly like a plain text box (data-b, input/change events).

import { splitLabel, joinLabel, mathHTML, parseRuns, runsToText } from '../core/mathjax.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Formatted runs as HTML (<b>, <i>, <u>, coloured spans). */
function runsHTML(runs) {
  return runs.map((r) => {
    let h = esc(r.s);
    if (r.i) h = `<i>${h}</i>`;
    if (r.b) h = `<b>${h}</b>`;
    if (r.u) h = `<u>${h}</u>`;
    if (r.c) h = `<font color="${r.c}">${h}</font>`;
    return h;
  }).join('');
}
const toHex = (c) => {
  if (!c) return null;
  if (c.startsWith('#')) return c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}`.toLowerCase() : c.toLowerCase();
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  return m ? `#${m.slice(1, 4).map((v) => (+v).toString(16).padStart(2, '0')).join('')}` : null;
};
/** The formatting an element adds to the text inside it. */
function styleOf(n, st) {
  const s = { ...st }, t = n.tagName, cs = n.style || {};
  if (t === 'B' || t === 'STRONG' || /^(bold|[6-9]00)$/.test(cs.fontWeight || '')) s.b = true;
  if (cs.fontWeight === 'normal' || cs.fontWeight === '400') s.b = false;
  if (t === 'I' || t === 'EM' || cs.fontStyle === 'italic') s.i = true;
  if (t === 'U' || /underline/.test(cs.textDecoration || cs.textDecorationLine || '')) s.u = true;
  const col = (t === 'FONT' && n.getAttribute('color')) || cs.color;
  if (col) { const h = toHex(col); s.c = h === '#000000' ? null : h; }
  return s;
}

export function chipHTML(tex, display = false) {
  return `<span class="rt-eq${display ? ' rt-display' : ''}" contenteditable="false" data-tex="${esc(tex)}" data-display="${display ? 1 : 0}" title="Click to edit this equation">${mathHTML(tex, display)}</span>`;
}

class RichText extends HTMLElement {
  constructor() {
    super();
    this._value = '';
    this._range = null; // last cursor position inside the box
  }

  connectedCallback() {
    if (this._ready) return;
    this._ready = true;
    this.contentEditable = 'true';
    this.spellcheck = false;
    this.tabIndex = 0;
    if (this.hasAttribute('data-value')) this.value = this.getAttribute('data-value');
    this.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      // text boxes: Enter starts a new line; other labels: Enter just confirms
      if (this.hasAttribute('data-multiline')) { this._clearDefault(); document.execCommand('insertLineBreak'); this._save(); }
      else this.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // click anywhere in the box (not just on a letter) to put the cursor there – and drag from there to
    // highlight text, even if the drag starts in the empty space around the words
    this.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.detail > 1 || e.shiftKey || e.target.closest?.('.rt-eq')) return;
      const all = document.createRange(); all.selectNodeContents(this);
      const onText = [...all.getClientRects()].some((rc) => e.clientX >= rc.left && e.clientX <= rc.right && e.clientY >= rc.top && e.clientY <= rc.bottom);
      if (onText) return; // on the words themselves the browser does it all
      e.preventDefault();
      this.focus();
      const start = this._caretAt(e.clientX, e.clientY);
      const s = window.getSelection();
      s.removeAllRanges(); s.addRange(start); this._range = start.cloneRange();
      const move = (ev) => {
        const r = this._caretAt(ev.clientX, ev.clientY);
        try { s.setBaseAndExtent(start.startContainer, start.startOffset, r.startContainer, r.startOffset); } catch { /* outside */ }
      };
      const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); this._save(); };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
    // paste as plain text only
    this.addEventListener('paste', (e) => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData('text/plain').replace(/\s*\n\s*/g, ' ');
      if (t.includes('$')) this.insertLabel(t); else document.execCommand('insertText', false, t);
    });
    this.addEventListener('input', () => { this._sync(); this._placeholder(); });
    this.addEventListener('focus', () => {
      this._focusValue = this.value;
      // the starting text "Text" is selected, so typing replaces it
      if (this._isDefault()) requestAnimationFrame(() => { if (!this._isDefault() || document.activeElement !== this) return; const r = document.createRange(); r.selectNodeContents(this); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); this._range = r.cloneRange(); });
    });
    this.addEventListener('blur', () => { this._save(); if (this.value !== this._focusValue) this.dispatchEvent(new Event('change', { bubbles: true })); });
    for (const ev of ['keyup', 'mouseup']) this.addEventListener(ev, () => this._save());
    // click an equation to edit it
    this.addEventListener('click', (e) => {
      const chip = e.target.closest('.rt-eq');
      if (!chip || !this.contains(chip)) return;
      e.preventDefault();
      // put the cursor just after the equation, so "insert" lands in the right place if the user starts again
      const r = document.createRange(); r.setStartAfter(chip); r.collapse(true); this._range = r;
      this.dispatchEvent(new CustomEvent('mde-editeq', { bubbles: true, detail: { chip, box: this, tex: chip.dataset.tex, display: chip.dataset.display === '1' } }));
    });
  }

  /** The label string. */
  get value() { return this._serialize(); }
  set value(v) {
    this._value = String(v ?? '');
    this.innerHTML = splitLabel(this._value).map((p) => (p.math ? chipHTML(p.s, p.display) : runsHTML(parseRuns(p.s)))).join('');
    this._placeholder();
  }
  // so code written for <input> works (e.g. "type to replace the label")
  get selectionStart() { return this.value.length; }
  setSelectionRange() { this.caretToEnd(); }
  caretToEnd() {
    const r = document.createRange(); r.selectNodeContents(this); r.collapse(false);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); this._range = r.cloneRange();
  }

  _serialize() {
    // text is collected as formatted runs (bold / italic / underline / colour), equations as maths
    const parts = [];
    const nl = this.hasAttribute('data-multiline') ? '\n' : ' ';
    const text = (s, st) => {
      const last = parts[parts.length - 1];
      if (!last || last.math) parts.push({ math: false, runs: [] });
      const runs = parts[parts.length - 1].runs, lr = runs[runs.length - 1];
      if (lr && lr.b === st.b && lr.i === st.i && lr.u === st.u && lr.c === st.c) lr.s += s; else runs.push({ s, ...st });
    };
    const walk = (node, st) => {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { const s = n.nodeValue.replace(/\u00a0/g, ' ').replace(/\u200b/g, ''); if (s) text(s, st); }
        else if (n.nodeType !== 1) continue;
        else if (n.classList.contains('rt-eq')) parts.push({ math: true, s: n.dataset.tex, display: n.dataset.display === '1' });
        else if (n.tagName === 'BR') text(nl, st);
        else {
          if ((n.tagName === 'DIV' || n.tagName === 'P') && parts.length) text(nl, st);
          walk(n, styleOf(n, st));
        }
      }
    };
    walk(this, { b: false, i: false, u: false, c: null });
    const merged = parts.map((p) => (p.math ? p : { math: false, s: runsToText(p.runs) })).filter((p) => p.math || p.s);
    // a trailing line break the browser adds to show an empty last line
    const out = joinLabel(merged.filter((p) => p.math || p.s));
    return out.endsWith('\n') && !out.endsWith('\n\n') && this.lastChild?.nodeName === 'BR' ? out.slice(0, -1) : out;
  }
  _isDefault() { return this.value.trim() === 'Text'; }
  /** Replace the starting text "Text" when something is typed or inserted. */
  _clearDefault() { if (this._isDefault()) { this.innerHTML = ''; this._range = null; this._restore(); } }
  /** A collapsed range at the text position nearest a screen point (clamped into the box). */
  _caretAt(x, y) {
    const box = this.getBoundingClientRect();
    const all = document.createRange(); all.selectNodeContents(this);
    const rects = [...all.getClientRects()];
    if (!rects.length) { const r = document.createRange(); r.selectNodeContents(this); r.collapse(false); return r; }
    // nearest line, then clamp x into that line
    const line = rects.reduce((b, rc) => { const d = y < rc.top ? rc.top - y : y > rc.bottom ? y - rc.bottom : 0; return !b || d < b.d ? { d, rc } : b; }, null).rc;
    const cy = Math.min(Math.max(y, line.top + 1), line.bottom - 1);
    const lineRects = rects.filter((rc) => cy >= rc.top && cy <= rc.bottom);
    const left = Math.min(...lineRects.map((rc) => rc.left)), right = Math.max(...lineRects.map((rc) => rc.right));
    const cx = Math.min(Math.max(x, left + 0.5), Math.min(right - 0.5, box.right - 2));
    let r = null;
    if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(cx, cy);
    else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(cx, cy); if (p) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); } }
    if (!r || !this.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(this); r.collapse(x > (left + right) / 2 ? false : true); }
    // at the far right of a line, put the cursor after the last letter
    if (x >= right) { const e2 = document.caretRangeFromPoint?.(right - 0.5, cy); if (e2 && this.contains(e2.startContainer)) { const n = e2.startContainer; if (n.nodeType === 3) e2.setStart(n, n.length); r = e2; r.collapse(true); } }
    return r;
  }
  /** Cursor at the end of the line nearest the pointer (clicks in empty space to the right or below). */
  _caretByLine(x, y) {
    const r = document.caretRangeFromPoint?.(Math.min(x, this.getBoundingClientRect().right - 12), y);
    if (r && this.contains(r.startContainer)) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); this._range = r.cloneRange(); }
    else this.caretToEnd();
  }
  _sync() { this._value = this._serialize(); }
  _placeholder() { this.classList.toggle('empty', !this.textContent.trim() && !this.querySelector('.rt-eq')); }
  _save() {
    const s = window.getSelection();
    if (s.rangeCount && this.contains(s.getRangeAt(0).startContainer)) this._range = s.getRangeAt(0).cloneRange();
  }
  _restore() {
    this.focus();
    const s = window.getSelection();
    s.removeAllRanges();
    if (this._range && this.contains(this._range.startContainer)) s.addRange(this._range);
    else this.caretToEnd();
  }
  _changed() {
    this._sync(); this._placeholder();
    this.dispatchEvent(new Event('input', { bubbles: true }));
    this.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Bold / italic / underline / colour for the selected part of the text. */
  format(cmd, value) {
    this._restore();
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(cmd, false, value);
    this._save();
    this._changed();
  }
  /** Insert ordinary text at the cursor. */
  insertText(t) { this._restore(); this._clearDefault(); document.execCommand('insertText', false, t); this._save(); }
  /** Delete the character (or equation) before the cursor. */
  deleteBackward() { this._restore(); document.execCommand('delete'); this._save(); }

  /** Insert an equation at the cursor, or replace an existing equation chip. */
  insertEquation(tex, display = false, chip = null) {
    if (chip && this.contains(chip)) {
      if (!tex) chip.remove();
      else { chip.outerHTML = chipHTML(tex, display); }
      this._changed();
      return;
    }
    if (!tex) return;
    this._restore();
    this._clearDefault();
    const s = window.getSelection(), r = s.getRangeAt(0);
    r.deleteContents();
    const tmp = document.createElement('span');
    tmp.innerHTML = chipHTML(tex, display);
    const node = tmp.firstChild;
    r.insertNode(node);
    // a thin space after it so the cursor can sit after the equation
    const after = document.createTextNode(node.nextSibling?.nodeType === 3 ? '' : ' ');
    node.after(after);
    const r2 = document.createRange(); r2.setStart(after, after.length); r2.collapse(true);
    s.removeAllRanges(); s.addRange(r2); this._range = r2.cloneRange();
    this._changed();
  }
  /** Insert a label string (text with $maths$) at the cursor. */
  insertLabel(str) {
    for (const p of splitLabel(str)) {
      if (p.math) { this.insertEquation(p.s, p.display); continue; }
      // formatted text (bold etc.) and new lines
      this._restore(); this._clearDefault();
      const nl = this.hasAttribute('data-multiline') ? '<br>' : ' ';
      document.execCommand('insertHTML', false, runsHTML(parseRuns(p.s)).replace(/\n/g, nl));
      this._save(); this._changed();
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('mde-richtext')) customElements.define('mde-richtext', RichText);
