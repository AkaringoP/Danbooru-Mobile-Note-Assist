// ==UserScript==
// @name         MNA Task 6.3 tests
// @namespace    mna-task63-tests
// @version      0.2.0
// @description  Eyedropper and note preview checks for MNA v6 planning. Does nothing until you tap its buttons.
// @match        https://danbooru.donmai.us/posts/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/AkaringoP/Danbooru-Mobile-Note-Assist/claude/practical-mccarthy-80g5ai/tools/task63/mna-task63-tests.user.js
// @downloadURL  https://raw.githubusercontent.com/AkaringoP/Danbooru-Mobile-Note-Assist/claude/practical-mccarthy-80g5ai/tools/task63/mna-task63-tests.user.js
// ==/UserScript==
//
// 폰에서 Task 6.3의 두 시험(스포이드, 서버 미리보기)을 돌리는 유저스크립트. 데스크톱 콘솔 스크립트
// mna-eyedrop-test.js, mna-preview-test.js와 같은 계산을 하고, 결과를 화면의 패널에 보여 준다.
// - 포스트 페이지 왼쪽 아래의 "6.3" 버튼 → 패널. 버튼을 누르기 전에는 아무 요청도 보내지 않는다.
// - Eyedrop: 이미지를 한 번 더 받아(GET) 노트 아래의 색을 읽고 노트의 덮개 색과 비교한다. 로그인 불필요.
// - Preview: 노트 본문을 /notes/preview.json에 하나씩 보낸다(네이티브 Preview 버튼과 같은 요청, 저장하지 않음).
//   로그인 필요. 0.65초 이상 간격, 포스트당 최대 40개, 429면 멈춘다.
// - Copy: 모은 결과를 짧은 형식으로 클립보드에 넣는다. 길면 조각(약 7,000자)으로 나눠 누를 때마다 다음 조각을 넣는다.
//   조각마다 채팅에 붙여 보내면 된다.
// - 0.2.0: 회전된 덮개는 덮개의 각도로도 읽는다(TASK.md 3.3). 임시 기준은 안쪽 30 / 가장자리 40.
// - 돌리는 동안 MNA는 꺼 둔다(떠 있는 버튼 비활성). 다 끝나면 이 스크립트는 지우거나 꺼 둔다.
(() => {
  'use strict';
  const VERSION = '0.2.0';
  const KEY_EYE = 'mna-task63-eyedrop';
  const KEY_PRE = 'mna-task63-preview';
  // eyedropper (TASK.md 3.3)
  const MAX = 96, BAND = 0.12, TOL = 14, WRONG = 12;
  const PROVISIONAL = {inside: 30, edge: 40};
  const CHUNK = 7000;
  // preview
  const MAX_NOTES = 40, GAP_MS = 650, TIMEOUT_MS = 20000;

  const c = document.querySelector('.note-container');
  if (!c) return;

  const load = k => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch (_e) { return {}; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_e) { return false; } };
  const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : null);
  const quant = (arr, p) => {
    if (!arr.length) return null;
    const s = [...arr].sort((a, b) => a - b);
    return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]);
  };
  const browser = () => {
    const ua = navigator.userAgent;
    if (/Firefox\//.test(ua)) return 'Firefox';
    if (/Edg\//.test(ua)) return 'Edge';
    if (/Chrome\//.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua)) return 'Safari';
    return 'other';
  };
  const env = () => {
    const nc = navigator.connection;
    return {
      viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, coarse: matchMedia('(pointer: coarse)').matches,
      zoom: window.visualViewport ? Math.round(visualViewport.scale * 100) / 100 : null, browser: browser(),
      net: nc ? {type: nc.effectiveType, rtt: nc.rtt, down: nc.downlink} : null,
    };
  };
  const articles = () => [...document.querySelectorAll('#notes article')];
  const isEmbed = () => document.querySelector('meta[name="post-has-embedded-notes"]')?.content === 'true';
  const nativeBoxes = () => (isEmbed() ? [...document.querySelectorAll('.note-container > .embedded-notes > .note-box')] : []);

  // ---------------- UI ----------------
  const css = document.createElement('style');
  css.textContent = `
    #mna63-btn { position: fixed; left: 10px; bottom: calc(10px + env(safe-area-inset-bottom)); z-index: 10990; width: 44px; height: 44px;
      border-radius: 22px; border: 2px solid #fff; background: #37474f; color: #fff; font: bold 13px/1 sans-serif; box-shadow: 0 2px 6px rgba(0,0,0,.4);
      padding: 0; cursor: pointer; }
    #mna63-panel { position: fixed; left: 6px; right: 6px; bottom: calc(62px + env(safe-area-inset-bottom)); z-index: 10991; max-height: 62vh;
      display: none; flex-direction: column; background: #1e252b; color: #eceff1; border: 1px solid #546e7a; border-radius: 8px;
      font: 13px/1.4 system-ui, sans-serif; box-shadow: 0 4px 16px rgba(0,0,0,.5); }
    #mna63-panel.show { display: flex; }
    #mna63-panel .mna63-row { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px; border-bottom: 1px solid #37474f; }
    #mna63-panel .mna63-row button { flex: 1 0 auto; min-height: 36px; padding: 0 10px; border: 1px solid #78909c; border-radius: 6px;
      background: #263238; color: #fff; font: 600 13px/1 system-ui, sans-serif; box-shadow: none; cursor: pointer; }
    #mna63-panel .mna63-row button:disabled { opacity: .45; background: #263238; color: #fff; }
    #mna63-panel .mna63-row button.mna63-x { flex: 0 0 40px; }
    #mna63-out { margin: 0; padding: 8px; overflow: auto; white-space: pre-wrap; word-break: break-word; font: 12px/1.45 ui-monospace, monospace; }
    #mna63-copybox { margin: 0 8px 8px; height: 90px; font-size: 16px; display: none; }
    #mna63-copybox.show { display: block; }`;
  document.head.appendChild(css);
  const btn = document.createElement('button');
  btn.id = 'mna63-btn';
  btn.type = 'button';
  btn.textContent = '6.3';
  const panel = document.createElement('div');
  panel.id = 'mna63-panel';
  const row = document.createElement('div');
  row.className = 'mna63-row';
  const mk = (label, fn, cls) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', fn);
    row.appendChild(b);
    return b;
  };
  const out = document.createElement('pre');
  out.id = 'mna63-out';
  const copybox = document.createElement('textarea');
  copybox.id = 'mna63-copybox';
  copybox.readOnly = true;
  panel.append(row, out, copybox);
  document.body.append(btn, panel);
  const log = (...lines) => {
    out.textContent += lines.join('\n') + '\n';
    out.scrollTop = out.scrollHeight;
  };
  let busy = false;
  const runBtns = [];
  let parts = null, partIdx = 0, copyBtn = null;
  const resetParts = () => { parts = null; partIdx = 0; if (copyBtn) copyBtn.textContent = 'Copy'; };
  const guard = fn => async () => {
    if (busy) return;
    busy = true;
    runBtns.forEach(b => (b.disabled = true));
    try { await fn(); } catch (e) { log(`오류: ${e && e.message ? e.message : e}`); } finally {
      busy = false;
      runBtns.forEach(b => (b.disabled = false));
      resetParts();
    }
  };
  runBtns.push(mk('Eyedrop', guard(runEyedrop)), mk('Preview', guard(runPreview)));
  copyBtn = mk('Copy', copyNext);
  runBtns.push(mk('Clear', guard(async () => {
    if (!confirm('모은 결과를 모두 지울까요?')) return;
    localStorage.removeItem(KEY_EYE);
    localStorage.removeItem(KEY_PRE);
    document.getElementById('mna63-overlay')?.remove();
    out.textContent = '';
    resetParts();
    log('모은 결과를 지웠습니다.');
  })));
  mk('✕', () => panel.classList.remove('show'), 'mna63-x');
  btn.addEventListener('click', () => {
    panel.classList.toggle('show');
    if (panel.classList.contains('show') && !out.textContent) status();
  });
  function status() {
    const e = load(KEY_EYE), p = load(KEY_PRE);
    log(`MNA Task 6.3 tests ${VERSION}. 이 포스트: 노트 ${articles().length}개${isEmbed() ? ', 임베디드' : ''}.`,
      `모은 결과: Eyedrop ${Object.keys(e).length}개 포스트, Preview ${Object.keys(p).length}개 포스트.`);
  }

  const EYE_COLS = ['id', 'w', 'h', 'shownW', 'shownH', 'declared', 'picked', 'delta', 'inside', 'edge', 'edgeShape', 'round', 'angle', 'radius',
    'level', 'rPicked', 'rInside', 'rEdge', 'rEdgeShape', 'flagged'];
  const PRE_COLS = ['id', 'bodyLen', 'nl', 'crlf', 'status', 'ms', 'domRaw', 'domNorm', 'renderNorm', 'renderRaw', 'note'];
  // Short form: one array per note, column names once. Reads records written by 0.1.0 too.
  function exportAll() {
    const b = v => (v === true || v === 'same' ? 1 : v === false || v === 'diff' ? 0 : v ?? null);
    const eye = {}, pre = {};
    for (const [pid, rec] of Object.entries(load(KEY_EYE))) {
      const e = rec.env || {};
      eye[pid] = {
        m: [rec.v || '0.1.0', rec.at, e.browser || null, e.viewport || null, b(rec.embed), rec.how, rec.image, rec.post, rec.shownWidth, b(rec.sample)],
        r: (rec.notes || []).map(n => EYE_COLS.map(k => (k === 'angle' && n.angle === undefined ? (n.rotated ? 'r' : n.rotated === false ? 0 : null) : b(n[k])))),
      };
    }
    for (const [pid, rec] of Object.entries(load(KEY_PRE))) {
      const e = rec.env || {};
      pre[pid] = {
        m: [rec.v || '0.1.0', rec.at, e.browser || null, e.viewport || null, e.net || null, b(rec.embed), rec.total],
        r: (rec.notes || []).map(n => PRE_COLS.map(k => (k === 'note' ? n.firstDiff || n.reasons || n.renderDiff || null : b(n[k])))),
      };
    }
    return JSON.stringify({v: VERSION, env: env(), eyeM: ['v', 'at', 'browser', 'viewport', 'embed', 'how', 'image', 'post', 'shownWidth', 'sample'],
      eyeCols: EYE_COLS, eye, preM: ['v', 'at', 'browser', 'viewport', 'net', 'embed', 'total'], preCols: PRE_COLS, pre});
  }

  async function copyNext() {
    if (!parts) {
      const all = exportAll();
      parts = [];
      for (let i = 0; i < all.length; i += CHUNK) parts.push(all.slice(i, i + CHUNK));
      partIdx = 0;
    }
    const n = parts.length, i = partIdx;
    const text = n === 1 ? parts[0] : `MNA63 ${i + 1}/${n}\n${parts[i]}`;
    try {
      await navigator.clipboard.writeText(text);
      copybox.classList.remove('show');
      log(n === 1 ? `복사했습니다(${text.length.toLocaleString()}자). 채팅에 붙여 주세요.`
        : `${i + 1}/${n}번째 조각을 복사했습니다(${text.length.toLocaleString()}자). ${i + 1 < n ? '채팅에 붙여 보낸 뒤 다시 Copy를 누르세요.' : '채팅에 붙여 보내면 끝입니다.'}`);
    } catch (_e) {
      copybox.value = text;
      copybox.classList.add('show');
      copybox.focus();
      copybox.select();
      log(`자동 복사가 막혔습니다. 아래 칸을 길게 눌러 전체 선택 → 복사해 주세요${n > 1 ? `(${i + 1}/${n}번째 조각)` : ''}.`);
    }
    partIdx = (i + 1) % n;
    copyBtn.textContent = n === 1 ? 'Copy' : `Copy ${partIdx + 1}/${n}`;
  }

  // ---------------- Eyedrop ----------------
  async function loadPixels(src) {
    try {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.src = src;
      await im.decode();
      return {el: im, w: im.naturalWidth, h: im.naturalHeight, how: 'img'};
    } catch (_e1) {
      log('crossOrigin 이미지로 받지 못해 fetch()로 다시 시도합니다.');
      try {
        const r = await fetch(src, {mode: 'cors', credentials: 'omit', cache: 'reload'});
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const bm = await createImageBitmap(await r.blob());
        return {el: bm, w: bm.width, h: bm.height, how: 'fetch'};
      } catch (e2) {
        log(`이미지의 픽셀을 읽지 못했습니다: ${e2.message || e2}`);
        return null;
      }
    }
  }

  function shapeOf(box) {
    const W = box.offsetWidth, H = box.offsetHeight;
    if (!W || !H) return null;
    const cs = getComputedStyle(box);
    const raw = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius];
    const radii = raw.map(v => {
      const [a, b = a] = v.trim().split(/\s+/);
      const len = (s, base) => (s.endsWith('%') ? (parseFloat(s) / 100) * base : parseFloat(s) || 0);
      return [len(a, W), len(b, H)];
    });
    const [tl, tr, br, bl] = radii;
    const f = Math.min(1, W / (tl[0] + tr[0] || 1), W / (bl[0] + br[0] || 1), H / (tl[1] + bl[1] || 1), H / (tr[1] + br[1] || 1));
    const r = radii.map(([h, v]) => [h * f, v * f]);
    const inside = (px, py) => {
      if (px < 0 || py < 0 || px > W || py > H) return false;
      const corner = (cx, cy, [h, v]) => ((px - cx) / h) ** 2 + ((py - cy) / v) ** 2 <= 1;
      if (px < r[0][0] && py < r[0][1]) return corner(r[0][0], r[0][1], r[0]);
      if (px > W - r[1][0] && py < r[1][1]) return corner(W - r[1][0], r[1][1], r[1]);
      if (px > W - r[2][0] && py > H - r[2][1]) return corner(W - r[2][0], H - r[2][1], r[2]);
      if (px < r[3][0] && py > H - r[3][1]) return corner(r[3][0], H - r[3][1], r[3]);
      return true;
    };
    const at = (u, v, s) => inside(W / 2 + ((u - 0.5) * W) / s, H / 2 + ((v - 0.5) * H) / s);
    return {
      inBand: (u, v) => at(u, v, 1) && !at(u, v, 1 - BAND),
      round: r.every(([h, v]) => h >= W / 2 - 0.5 && v >= H / 2 - 0.5),
      radius: raw.join(' / '),
    };
  }

  // rot = {angle (rad), cx, cy (post px)}: read the cover in its own rotated frame.
  function analyze(pic, sx, sy, n, shape, rot) {
    const rx = n.x * sx, ry = n.y * sy, rw = n.w * sx, rh = n.h * sy;
    const cw = Math.max(1, Math.min(MAX, Math.round(rw))), ch = Math.max(1, Math.min(MAX, Math.round(rh)));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d', {willReadFrequently: true});
    ctx.imageSmoothingEnabled = false;
    if (rot) {
      ctx.translate(cw / 2, ch / 2);
      ctx.scale(cw / rw, ch / rh);
      ctx.rotate(-rot.angle);
      ctx.translate(-rot.cx * sx, -rot.cy * sy);
      ctx.drawImage(pic.el, 0, 0);
    } else {
      ctx.drawImage(pic.el, rx, ry, rw, rh, 0, 0, cw, ch);
    }
    const d = ctx.getImageData(0, 0, cw, ch).data;
    const inner = [], edge = [], band = [];
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const u = (x + 0.5) / cw, v = (y + 0.5) / ch;
        const k = (y * cw + x) * 4, p = [d[k], d[k + 1], d[k + 2]];
        if (d[k + 3] === 0) continue; // outside the image
        if (shape && shape.inBand(u, v)) band.push(p);
        const r = Math.hypot(u * 2 - 1, v * 2 - 1);
        if (r > 1) continue;
        inner.push(p);
        if (r > 1 - BAND) edge.push(p);
      }
    }
    if (!inner.length) return null;
    const counts = new Map();
    let best = -1, bestKey = 0;
    for (const p of inner) {
      const key = ((p[0] >> 3) << 10) | ((p[1] >> 3) << 5) | (p[2] >> 3);
      const n2 = (counts.get(key) || 0) + 1;
      counts.set(key, n2);
      if (n2 > best) { best = n2; bestKey = key; }
    }
    const kb = [bestKey >> 10, (bestKey >> 5) & 31, bestKey & 31];
    const top = inner.filter(p => p.every((v, i) => Math.abs((v >> 3) - kb[i]) <= 1));
    const med = i => top.map(p => p[i]).sort((a, b) => a - b)[top.length >> 1];
    const col = [med(0), med(1), med(2)];
    const near = p => p.every((v, i) => Math.abs(v - col[i]) <= TOL);
    return {
      col, samples: [cw, ch],
      inside: pct(inner.filter(near).length, inner.length),
      edge: edge.length ? pct(edge.filter(near).length, edge.length) : null,
      edgeShape: band.length ? pct(band.filter(near).length, band.length) : null,
    };
  }

  async function runEyedrop() {
    const img = document.getElementById('image');
    if (!img || img.tagName !== 'IMG') { log('이미지가 있는 포스트에서만 됩니다.'); return; }
    const arts = articles();
    if (!arts.length) { log('이 포스트에는 노트가 없습니다.'); return; }
    const postId = Number(c.dataset.id), postW = Number(c.dataset.width), postH = Number(c.dataset.height);
    const src = img.currentSrc || img.src;
    log(`— Eyedrop #${postId}: 이미지를 받는 중…`);
    const pic = await loadPixels(src);
    if (!pic) return;
    const sx = pic.w / postW, sy = pic.h / postH;
    const boxes = nativeBoxes();
    const shown = c.getBoundingClientRect().width / postW;
    const probe = document.createElement('div');
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const toRgb = v => {
      probe.style.color = '';
      probe.style.color = v;
      const m = getComputedStyle(probe).color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
      return m && (m[4] === undefined || Number(m[4]) === 1) ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    };
    document.getElementById('mna63-overlay')?.remove();
    const ov = document.createElement('div');
    ov.id = 'mna63-overlay';
    ov.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:300;font:10px/1.2 sans-serif;';
    c.appendChild(ov);
    const swatch = rgb => {
      const i = document.createElement('i');
      i.style.cssText = `display:inline-block;width:9px;height:9px;margin-right:2px;vertical-align:-1px;border:1px solid #fff;background:${rgb ? hex(rgb) : 'transparent'}`;
      return i;
    };
    const rows = [];
    arts.forEach((a, i) => {
      const n = {id: Number(a.dataset.id), x: Number(a.dataset.x), y: Number(a.dataset.y), w: Number(a.dataset.width), h: Number(a.dataset.height)};
      const box = boxes[i];
      const shape = box ? shapeOf(box) : null;
      const res = analyze(pic, sx, sy, n, shape, null);
      if (!res) return;
      let angle = 0, rres = null;
      if (box) {
        const t = getComputedStyle(box).transform;
        if (t && t !== 'none') { const m = new DOMMatrixReadOnly(t); angle = Math.atan2(m.b, m.a); }
        if (Math.abs(angle) >= Math.PI / 360) {
          const pos = (v, size, fallback) => (v.endsWith('%') ? (parseFloat(v) / 100) * size : fallback);
          const cx = pos(box.style.left, postW, n.x) + n.w / 2, cy = pos(box.style.top, postH, n.y) + n.h / 2;
          rres = analyze(pic, sx, sy, n, shape, {angle, cx, cy});
        }
      }
      const bg = box ? box.style.backgroundColor : '';
      const decl = bg ? toRgb(bg) : null;
      const use = rres || res;
      const delta = decl ? Math.max(...decl.map((v, k) => Math.abs(v - use.col[k]))) : null;
      const edge = use.edgeShape ?? use.edge;
      const flagged = use.inside < PROVISIONAL.inside || (edge !== null && edge < PROVISIONAL.edge);
      rows.push({
        id: n.id, w: n.w, h: n.h, shownW: Math.round(n.w * shown), shownH: Math.round(n.h * shown), samples: res.samples,
        declared: decl ? hex(decl) : null, picked: hex(res.col), delta,
        inside: res.inside, edge: res.edge, edgeShape: res.edgeShape, flagged,
        round: shape ? shape.round : null, radius: shape ? shape.radius : null,
        angle: Math.round((angle * 1800) / Math.PI) / 10,
        rPicked: rres ? hex(rres.col) : null, rInside: rres ? rres.inside : null, rEdge: rres ? rres.edge : null, rEdgeShape: rres ? rres.edgeShape : null,
        level: box ? ([...box.classList].find(k => /^level-\d$/.test(k)) || null) : null,
      });
      const L = (100 * n.x) / postW, T = (100 * n.y) / postH, W = (100 * n.w) / postW, H = (100 * n.h) / postH;
      const ring = document.createElement('div');
      ring.style.cssText = `position:absolute;left:${L}%;top:${T}%;width:${W}%;height:${H}%;box-sizing:border-box;border:1px dashed ${flagged ? '#ff3d00' : '#d500f9'};border-radius:50%;`;
      const tag = document.createElement('div');
      tag.style.cssText = `position:absolute;left:${L}%;top:${T + H}%;background:rgba(0,0,0,.78);color:#fff;padding:1px 3px;white-space:nowrap;border-radius:2px;`;
      tag.append(swatch(decl), swatch(use.col), `${rres ? '↻' : ''}${delta === null ? '' : 'Δ' + delta + ' '}${use.inside}/${edge ?? '–'}${flagged ? ' ⚠' : ''}`);
      ov.append(ring, tag);
    });
    probe.remove();
    const all = load(KEY_EYE);
    all[postId] = {
      v: VERSION, at: new Date().toISOString(), env: env(), embed: isEmbed(), how: pic.how, image: [pic.w, pic.h], post: [postW, postH],
      shownWidth: Math.round(c.getBoundingClientRect().width), sample: !/\/original\//.test(src), notes: rows,
    };
    if (!save(KEY_EYE, all)) log('localStorage에 저장하지 못했습니다.');
    log(`노트 ${rows.length}개 (이미지 ${pic.w}×${pic.h}, ${pic.how})${isEmbed() ? '' : ' — 임베디드 포스트가 아니라 비교할 덮개 색이 없음'}`,
      ...rows.map(r => `#${r.id} ${r.shownW}×${r.shownH}${r.rPicked ? ' ↻' + r.angle + '°' : ''} 덮개 ${r.declared ?? '없음'} 읽음 ${r.rPicked || r.picked}` +
        `${r.delta === null ? '' : ' Δ' + r.delta} 안${r.rPicked ? r.rInside : r.inside}/가${(r.rPicked ? (r.rEdgeShape ?? r.rEdge) : (r.edgeShape ?? r.edge)) ?? '–'}${r.flagged ? ' ⚠' : ''}`));
    const every = Object.values(all).flatMap(p => p.notes).filter(r => r.delta !== null);
    const wrong = every.filter(r => r.delta > WRONG), right = every.filter(r => r.delta <= WRONG);
    const warn = r => {
      const ins = r.rPicked ? r.rInside : r.inside, edge = r.rPicked ? r.rEdgeShape ?? r.rEdge : r.edgeShape ?? r.edge;
      return ins < PROVISIONAL.inside || (edge !== null && edge !== undefined && edge < PROVISIONAL.edge);
    };
    log(`누적: 포스트 ${Object.keys(all).length}개, 덮개 색이 있는 노트 ${every.length}개 — 색이 맞음 ${right.length}(그중 ⚠ ${right.filter(warn).length}), ` +
      `다름 ${wrong.length}(그중 ⚠ ${wrong.filter(warn).length})`,
    `라벨: [덮개 색][읽은 색] Δ차이 안쪽%/가장자리%, ↻는 덮개 각도로 읽은 값, ⚠는 임시 기준(${PROVISIONAL.inside}/${PROVISIONAL.edge}) 미달. 이미지를 탭하면 노트가 숨겨져 말풍선이 보입니다.`);
  }

  // ---------------- Preview ----------------
  const NORMALIZE = ['letter-spacing', 'line-height', 'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom'];
  const COPY = ['background-color', 'border-radius', 'transform', 'justify-content', 'align-items'];
  const LEVELS = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function normalizeSizes(elements, parentFontSize) {
    for (const el of elements) {
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize);
      for (const attr of NORMALIZE) el.style.setProperty(attr, ((parseFloat(cs.getPropertyValue(attr)) || 0) / fs) + 'em');
      el.style.setProperty('font-size', (100 * (fs / parentFontSize)) + '%');
      el.setAttribute('size', '');
      normalizeSizes([...el.children], fs);
    }
  }
  function permitted(attr, attrEl) {
    if (!attrEl) return '';
    const found = (attrEl.getAttribute('style') || '').split(';').filter(v => v.match(RegExp(`(^| )${attr}:`)));
    if (!found.length) return '';
    const [, value] = found[0].trim().split(':').map(v => v.trim());
    if (attr === 'background-color') return getComputedStyle(attrEl).backgroundColor.startsWith('rgba') ? '' : value;
    if (attr === 'transform') { const m = value.match(/rotate\([^)]+\)/); return m ? m[0] : ''; }
    return value;
  }
  function boundingBox(box, h, w) {
    const m = getComputedStyle(box).transform.match(/matrix\(([-e0-9.]+), ([-e0-9.]+)/);
    if (!m) return {min_x: 0, min_y: 0, max_x: w, max_y: h};
    const co = Math.round(m[1] * 1000) / 1000, si = Math.round(m[2] * 1000) / 1000, tx = w / 2, ty = h / 2;
    let min_x = Infinity, max_x = 0, min_y = Infinity, max_y = 0;
    for (const [x0, y0] of [[0, 0], [w, 0], [0, h], [w, h]]) {
      const ax = x0 - tx, ay = y0 - ty, nx = ax * co - ay * si + tx, ny = ax * si + ay * co + ty;
      min_x = Math.min(min_x, nx); max_x = Math.max(max_x, nx); min_y = Math.min(min_y, ny); max_y = Math.max(max_y, ny);
    }
    return {min_x, min_y, max_x, max_y};
  }
  function minMaxPosition(box, imageW, imageH) {
    const cs = getComputedStyle(box);
    let top = parseFloat(cs.top), left = parseFloat(cs.left);
    const b = boundingBox(box, parseFloat(cs.height), parseFloat(cs.width));
    if (b.max_x - b.min_x <= imageW && b.max_y - b.min_y <= imageH) {
      top = Math.min(Math.max(top, -b.min_y, 0), imageH - b.max_y - 2, imageH - b.min_y - b.max_y - 2, imageH);
      left = Math.min(Math.max(left, -b.min_x, 0), imageW - b.max_x - 2, imageW - b.min_x - b.max_x - 2, imageW);
    } else {
      box.style.transform = 'none';
    }
    return {top: Math.round(top), left: Math.round(left), pctTop: (100 * top / imageH) + '%', pctLeft: (100 * left / imageW) + '%'};
  }
  function renderBox(layer, geo, a, html) {
    const box = document.createElement('div');
    box.className = 'note-box embedded';
    const inner = document.createElement('div');
    inner.className = 'note-box-inner-border';
    box.appendChild(inner);
    layer.appendChild(box);
    const w = Math.round(clamp(Number(a.dataset.width), 10, geo.postW)), h = Math.round(clamp(Number(a.dataset.height), 10, geo.postH));
    const x = Math.round(clamp(Number(a.dataset.x), 0, geo.postW - w)), y = Math.round(clamp(Number(a.dataset.y), 0, geo.postH - h));
    Object.assign(box.style, {top: (100 * y / geo.postH) + '%', left: (100 * x / geo.postW) + '%', width: (100 * w / geo.postW) + '%', height: (100 * h / geo.postH) + '%'});
    inner.innerHTML = html.replace(/\n/g, '<br>'); // test only; the product double-gates this sink
    inner.style.fontSize = geo.baseFont + 'px';
    normalizeSizes([...inner.children], geo.baseFont);
    inner.style.fontSize = '';
    const attrEl = box.querySelector('.note-box-attributes');
    let rotation = false;
    for (const attr of COPY) {
      const v = permitted(attr, attrEl);
      box.style.setProperty(attr, v);
      if (attr === 'transform' && v.startsWith('rotate')) rotation = true;
    }
    if (rotation) {
      const curLeft = Math.round(parseFloat(getComputedStyle(box).left)), curTop = Math.round(parseFloat(getComputedStyle(box).top));
      const p = minMaxPosition(box, geo.imageW, geo.imageH);
      if (curLeft !== p.left || curTop !== p.top) { box.style.top = p.pctTop; box.style.left = p.pctLeft; box.classList.add('out-of-bounds'); }
    }
    const level = ((attrEl && attrEl.getAttribute('class')) || '').split(/\s+/).filter(k => LEVELS.includes(k))[0];
    if (level) box.classList.add(level);
    return box;
  }
  const R = v => Math.round(v * 100) / 100;
  function describe(box) {
    const cr = c.getBoundingClientRect(), br = box.getBoundingClientRect(), cs = getComputedStyle(box);
    const inner = box.querySelector(':scope > .note-box-inner-border');
    const d = {
      rect: [R(br.left - cr.left), R(br.top - cr.top), R(br.width), R(br.height)].join(' '),
      style: [cs.backgroundColor, cs.borderTopLeftRadius, cs.borderBottomRightRadius, cs.transform, cs.zIndex, cs.justifyContent, cs.alignItems, cs.fontSize].join(' | '),
      classes: [...box.classList].filter(k => LEVELS.includes(k) || k === 'out-of-bounds').join(' '),
    };
    if (inner) {
      const range = document.createRange();
      range.selectNodeContents(inner);
      const tr = range.getBoundingClientRect();
      d.text = [R(tr.left - br.left), R(tr.top - br.top), R(tr.width), R(tr.height), range.getClientRects().length].join(' ');
      d.els = [...inner.querySelectorAll('*')].map(e => {
        const s = getComputedStyle(e), er = e.getBoundingClientRect();
        return [e.tagName, s.fontSize, s.lineHeight, s.letterSpacing, R(er.left - br.left), R(er.top - br.top), R(er.width), R(er.height)].join(';');
      }).join(' / ');
    }
    return d;
  }
  const compareBoxes = (nat, mine) => {
    const a = describe(nat), b = describe(mine);
    const key = Object.keys(a).find(k => a[k] !== b[k]);
    return key ? {verdict: 'diff', detail: `${key}: 네이티브 ${String(a[key]).slice(0, 80)} / MNA ${String(b[key]).slice(0, 80)}`} : {verdict: 'same'};
  };
  const parse = html => {
    const t = document.createElement('template');
    t.innerHTML = html.replace(/\n/g, '<br>');
    return t;
  };
  const firstDiff = (a, b) => {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return `@${i} 페이지 ${JSON.stringify(a.slice(Math.max(0, i - 15), i + 25))} / 미리보기 ${JSON.stringify(b.slice(Math.max(0, i - 15), i + 25))}`;
  };

  async function runPreview() {
    if (document.body.dataset.currentUserId === 'null') { log('로그인한 뒤에 하세요(미리보기는 로그인이 필요합니다).'); return; }
    const arts = articles();
    if (!arts.length) { log('이 포스트에는 노트가 없습니다.'); return; }
    const csrf = document.querySelector('meta[name="csrf-token"]')?.content;
    if (!csrf) { log('CSRF 토큰을 찾지 못했습니다.'); return; }
    const targets = arts.slice(0, MAX_NOTES);
    const secs = Math.ceil((targets.length * GAP_MS) / 1000);
    if (!confirm(`노트 ${targets.length}개를 미리보기로 보냅니다(약 ${secs}초, 저장하지 않음). 진행할까요?`)) return;
    const postId = Number(c.dataset.id);
    const embed = isEmbed();
    const boxes = nativeBoxes();
    log(`— Preview #${postId}: ${targets.length}개 보내는 중…`);
    const rows = [];
    let lastStart = 0;
    for (const [i, a] of targets.entries()) {
      const body = a.dataset.body ?? '';
      const r = {id: Number(a.dataset.id), bodyLen: body.length, nl: (body.match(/\n/g) || []).length, crlf: null};
      rows.push(r);
      if (!body.trim()) { r.status = 'skip'; r.reasons = '빈 본문'; continue; }
      const wait = lastStart + GAP_MS - performance.now();
      if (wait > 0) await new Promise(res => setTimeout(res, wait));
      lastStart = performance.now();
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
      let res, json;
      try {
        res = await fetch('/notes/preview.json', {
          method: 'POST', credentials: 'same-origin', signal: ctl.signal,
          headers: {'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf},
          body: JSON.stringify({note: {
            post_id: postId, x: Math.round(Number(a.dataset.x)), y: Math.round(Number(a.dataset.y)),
            width: Math.round(Number(a.dataset.width)), height: Math.round(Number(a.dataset.height)), body,
          }}),
        });
        json = await res.json().catch(() => null);
        r.status = res.status;
      } catch (e) {
        r.status = e.name === 'AbortError' ? 'timeout' : 'network';
        continue;
      } finally {
        clearTimeout(timer);
        r.ms = Math.round(performance.now() - lastStart);
      }
      if (res.status === 429) { log('429(요청 한도)를 받아 멈춥니다.'); break; }
      if (!res.ok) { r.reasons = json && Array.isArray(json.reasons) ? json.reasons.join('; ') : `HTTP ${res.status}`; continue; }
      const s = json && json.sanitized_body;
      if (typeof s !== 'string') { r.status = 'bad-json'; continue; }
      r.crlf = /\r/.test(s);
      r.sanitized = s;
      const page = parse(a.innerHTML), raw = parse(s), norm = parse(s.replace(/\r\n?/g, '\n'));
      r.domRaw = page.content.isEqualNode(raw.content);
      r.domNorm = page.content.isEqualNode(norm.content);
      if (!r.domNorm) r.firstDiff = firstDiff(page.innerHTML, norm.innerHTML);
      if ((i + 1) % 10 === 0) log(`${i + 1}/${targets.length}`);
    }
    if (embed) {
      const geo = {
        postW: parseInt(c.getAttribute('data-width')), postH: parseInt(c.getAttribute('data-height')),
        imageW: parseInt(getComputedStyle(c).width), imageH: parseInt(getComputedStyle(c).height),
        baseFont: parseFloat(getComputedStyle(c.parentElement).fontSize),
      };
      const layer = document.createElement('div');
      layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;contain:paint;pointer-events:none;visibility:hidden;z-index:98;';
      c.appendChild(layer);
      try {
        targets.forEach((a, i) => {
          const r = rows[i];
          if (!r || typeof r.sanitized !== 'string' || !boxes[i]) return;
          const n = compareBoxes(boxes[i], renderBox(layer, geo, a, r.sanitized.replace(/\r\n?/g, '\n')));
          r.renderNorm = n.verdict;
          if (n.detail) r.renderDiff = n.detail;
          r.renderRaw = compareBoxes(boxes[i], renderBox(layer, geo, a, r.sanitized)).verdict;
          layer.replaceChildren();
        });
      } finally {
        layer.remove();
      }
    }
    for (const r of rows) delete r.sanitized;
    const all = load(KEY_PRE);
    all[postId] = {v: VERSION, at: new Date().toISOString(), env: env(), embed, notes: rows, total: arts.length};
    if (!save(KEY_PRE, all)) log('localStorage에 저장하지 못했습니다.');
    const mark = v => (v === true || v === 'same' ? '✓' : v === false || v === 'diff' ? '✗' : '–');
    log(...rows.map(r => `#${r.id} ${r.status}${r.ms != null ? ' ' + r.ms + 'ms' : ''}` +
      (r.status === 200 ? ` DOM ${mark(r.domNorm)} 그림 ${mark(r.renderNorm)}${r.crlf ? ' CR' : ''}` : ` ${r.reasons || ''}`)));
    const ok = rows.filter(r => r.status === 200), ms = ok.map(r => r.ms);
    log(`이 포스트: 200 ${ok.length}/${rows.length}, DOM 같음 ${ok.filter(r => r.domNorm).length}, 그림 같음 ${ok.filter(r => r.renderNorm === 'same').length}, ` +
      `응답 중앙값 ${quant(ms, 0.5)}ms, p90 ${quant(ms, 0.9)}ms. 누적 ${Object.keys(all).length}개 포스트.`);
  }
})();
