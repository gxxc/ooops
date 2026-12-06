/* PROTOTYPE — shared helpers, in-memory+localStorage state, variant switcher. */
export const store = {
  key: 'ooops.proto.v1',
  state: null,
  load() {
    const def = {
      v: 1, theme: 'dark', mode: 'learn', node: 'pod', view: 'mech',
      topic: 'pod-create', mastery: { api: 'done', etcd: 'learning', cm: 'todo', sched: 'learning', kubelet: 'todo', cri: 'todo', pod: 'learning', probe: 'todo', deploy: 'todo', rs: 'todo', rollout: 'todo', taint: 'todo' },
      checks: {}, notes: {}, quiz: {}, sim: null,
    };
    try {
      const raw = localStorage.getItem(this.key);
      this.state = raw ? Object.assign(def, JSON.parse(raw)) : def;
    } catch { this.state = def; }
    document.documentElement.dataset.theme = this.state.theme;
    return this.state;
  },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.state)); } catch {} renderStateBar(); },
  set(patch) { Object.assign(this.state, patch); this.save(); },
};

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function on(root, evt, sel, fn) {
  root.addEventListener(evt, (e) => {
    const t = e.target.closest(sel);
    if (t && root.contains(t)) fn(e, t);
  });
}

export function mount(id, html) { const el = document.getElementById(id); el.innerHTML = html; return el; }

export function renderStateBar() {
  const el = $('#statebar');
  if (!el) return;
  const s = store.state;
  const done = Object.values(s.mastery).filter((m) => m === 'done').length;
  const total = Object.keys(s.mastery).length;
  el.innerHTML = `<span>mode=<b>${s.mode}</b></span><span>node=<b>${s.node}</b></span><span>topic=<b>${s.topic}</b></span><span>view=<b>${s.view}</b></span><span>mastery=<b>${done}/${total}</b></span>`;
}

export function cycleMastery(id) {
  const order = ['todo', 'learning', 'done'];
  const cur = store.state.mastery[id] || 'todo';
  store.state.mastery[id] = order[(order.indexOf(cur) + 1) % 3];
  store.save();
}

export const masteryLabel = { todo: '未学', learning: '学习中', done: '已掌握' };

export function toggleTheme() {
  store.set({ theme: store.state.theme === 'dark' ? 'light' : 'dark' });
  document.documentElement.dataset.theme = store.state.theme;
}

export function exportState() {
  const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ooops-progress.json';
  a.click();
}

export function importState() {
  const i = document.createElement('input');
  i.type = 'file';
  i.accept = 'application/json';
  i.onchange = async () => {
    try {
      const j = JSON.parse(await i.files[0].text());
      if (j.v !== 1) throw new Error('schema v' + j.v);
      store.state = Object.assign(store.state, j);
      document.documentElement.dataset.theme = store.state.theme;
      store.save();
      location.reload();
    } catch (err) { alert('导入失败：' + err.message); }
  };
  i.click();
}

/* ---------- variant switcher (shared by every page) ---------- */
export function initSwitcher(variants, page) {
  const params = new URLSearchParams(location.search);
  const keys = variants.map((v) => v.key);
  const cur = () => keys.includes(params.get('variant')) ? params.get('variant') : keys[0];
  const go = (k) => {
    params.set('variant', k);
    params.set('page', page);
    location.search = params.toString();
  };
  const bar = document.createElement('div');
  bar.className = 'switcher';
  document.body.appendChild(bar);
  const flag = document.createElement('div');
  flag.className = 'proto-flag';
  flag.textContent = 'PROTOTYPE · throwaway';
  document.body.appendChild(flag);

  const paint = () => {
    const k = cur();
    const v = variants.find((x) => x.key === k);
    bar.innerHTML = `<button data-d="-1" title="上一个 (←)">◀</button>
      <span class="lbl">${page} <em>${k}</em> · ${v.name}</span>
      <button data-d="1" title="下一个 (→)">▶</button>
      <span class="hint">← →</span>`;
  };
  paint();
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = Number(b.dataset.d);
    go(keys[(keys.indexOf(cur()) + d + keys.length) % keys.length]);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const t = e.target;
    if (t.matches('input,textarea,[contenteditable]')) return;
    e.preventDefault();
    const d = e.key === 'ArrowLeft' ? -1 : 1;
    go(keys[(keys.indexOf(cur()) + d + keys.length) % keys.length]);
  });
  return cur();
}
