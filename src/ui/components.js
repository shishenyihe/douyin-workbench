import { escapeHTML } from '../core/utils.js';
import { DYW_ICONS } from './icons.js';

let dywToastContainer = null;

export function isEditableKeyboardTarget(target) {
  return Boolean(target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName));
}

export function getWorkbenchRoot() {
  if (typeof document === 'undefined') return null;
  let root = document.getElementById('dyw-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'dyw-root';
    document.body.appendChild(root);
  }
  return root;
}

export function showToast(message, type = 'info', duration = 3000, options = null) {
  if (typeof document === 'undefined') return null;
  const root = getWorkbenchRoot();
  if (!dywToastContainer || !root.contains(dywToastContainer)) {
    dywToastContainer = document.createElement('div');
    dywToastContainer.className = 'dyw-toast-wrap';
    root.appendChild(dywToastContainer);
  }
  const toast = document.createElement('div');
  toast.className = `dyw-toast ${type}`;

  const textEl = document.createElement('span');
  textEl.className = 'dyw-toast-text';
  textEl.textContent = String(message || '');
  toast.appendChild(textEl);

  let closed = false;
  let timer = null;
  const dismiss = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.2s ease';
    setTimeout(() => toast.remove(), 220);
  };

  if (options && typeof options === 'object' && options.actionLabel && typeof options.onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'dyw-toast-action';
    actionBtn.textContent = String(options.actionLabel);
    actionBtn.addEventListener('click', async () => {
      if (actionBtn.disabled) return;
      actionBtn.disabled = true;
      clearTimeout(timer);
      try {
        await options.onAction();
      } finally {
        dismiss();
      }
    });
    toast.appendChild(actionBtn);
  }

  const scheduleDismiss = (ms = duration) => {
    clearTimeout(timer);
    timer = setTimeout(dismiss, ms);
  };
  toast.addEventListener('mouseenter', () => clearTimeout(timer));
  toast.addEventListener('mouseleave', () => {
    if (!closed) scheduleDismiss(Math.min(duration, 1800));
  });

  dywToastContainer.appendChild(toast);
  scheduleDismiss(duration);
  return { el: toast, dismiss };
}

export function openModal({ title, content, footer = null, width = 680, onClose } = {}) {
  const root = getWorkbenchRoot();
  const backdrop = document.createElement('div');
  backdrop.className = 'dyw-modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'dyw-modal';
  modal.style.width = `min(${width}px, calc(100vw - 40px))`;

  const head = document.createElement('div');
  head.className = 'dyw-modal-head';
  head.innerHTML = `<span>${escapeHTML(title || '')}</span>`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'dyw-btn dyw-btn-ghost dyw-btn-icon';
  closeBtn.innerHTML = DYW_ICONS.close;
  head.appendChild(closeBtn);

  const body = document.createElement('div');
  body.className = 'dyw-modal-body';
  if (typeof content === 'string') body.innerHTML = content;
  else if (content instanceof Node) body.appendChild(content);

  modal.append(head, body);

  if (footer) {
    const foot = document.createElement('div');
    foot.className = 'dyw-modal-foot';
    if (typeof footer === 'string') foot.innerHTML = footer;
    else if (footer instanceof Node) foot.appendChild(footer);
    modal.appendChild(foot);
  }

  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  let closed = false;
  const onKeyDown = (ev) => {
    if (ev.key !== 'Escape') return;
    const modals = root.querySelectorAll('.dyw-modal-backdrop');
    if (modals[modals.length - 1] !== backdrop) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation?.();
    close();
  };
  document.addEventListener('keydown', onKeyDown, true);

  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown, true);
    backdrop.remove();
    onClose?.();
  };
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) close();
  });

  return { backdrop, modal, body, close };
}

export function confirmDialog({ title = '确认操作', message = '', confirmText = '确认', danger = false } = {}) {
  return new Promise((resolve) => {
    const foot = document.createElement('div');
    foot.className = 'dyw-row';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dyw-btn';
    cancelBtn.textContent = '取消';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = `dyw-btn ${danger ? 'dyw-btn-danger' : 'dyw-btn-primary'}`;
    okBtn.textContent = confirmText;
    foot.append(cancelBtn, okBtn);

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      dlg.close();
      resolve(val);
    };

    const dlg = openModal({
      title,
      width: 440,
      content: `<div style="line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHTML(message)}</div>`,
      footer: foot,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });

    cancelBtn.addEventListener('click', () => finish(false));
    okBtn.addEventListener('click', () => finish(true));
  });
}

export function promptDialog({
  title = '请输入',
  label = '',
  placeholder = '',
  defaultValue = '',
  confirmText = '确定',
} = {}) {
  return new Promise((resolve) => {
    const content = document.createElement('div');
    content.className = 'dyw-stack';
    if (label) {
      const lbl = document.createElement('div');
      lbl.className = 'dyw-muted';
      lbl.textContent = label;
      content.appendChild(lbl);
    }
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'dyw-input';
    input.style.width = '100%';
    input.placeholder = placeholder;
    input.value = String(defaultValue ?? '');
    content.appendChild(input);

    const foot = document.createElement('div');
    foot.className = 'dyw-row';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dyw-btn';
    cancelBtn.textContent = '取消';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'dyw-btn dyw-btn-primary';
    okBtn.textContent = confirmText;
    foot.append(cancelBtn, okBtn);

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      dlg.close();
      resolve(val);
    };

    const dlg = openModal({
      title,
      width: 440,
      content,
      footer: foot,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });

    cancelBtn.addEventListener('click', () => finish(null));
    okBtn.addEventListener('click', () => finish(input.value));
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        finish(input.value);
      }
    });
    setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  });
}

export function createSwitchControl({ checked, onChange }) {
  const label = document.createElement('label');
  label.className = 'dyw-switch';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = Boolean(checked);
  const track = document.createElement('span');
  track.className = 'dyw-switch-track';
  input.addEventListener('change', () => onChange?.(input.checked));
  label.append(input, track);
  return { el: label, input };
}

export function createSettingRow({ label, desc = '', control }) {
  const row = document.createElement('div');
  row.className = 'dyw-setting-row';
  const left = document.createElement('div');
  left.innerHTML = `<div class="dyw-setting-label">${escapeHTML(label)}</div>${
    desc ? `<div class="dyw-setting-desc">${escapeHTML(desc)}</div>` : ''
  }`;
  row.append(left, control);
  return row;
}

export function createSegmentedTabs({ options = [], active = '', onChange, ariaLabel = '切换视图' }) {
  const wrap = document.createElement('div');
  wrap.className = 'dyw-segmented';
  wrap.setAttribute('aria-label', ariaLabel);
  const buttons = new Map();
  let current = options.some((o) => o.value === active) ? active : (options[0]?.value || '');

  const syncDom = () => {
    for (const [val, btn] of buttons) {
      const isActive = val === current;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  };

  const setActive = (val, { silent = false } = {}) => {
    if (!buttons.has(val)) return false;
    const changed = val !== current;
    current = val;
    syncDom();
    if (!silent && changed) onChange?.(val);
    return true;
  };

  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.subtab = opt.value;
    btn.textContent = opt.label;
    btn.addEventListener('click', () => setActive(opt.value));
    buttons.set(opt.value, btn);
    wrap.appendChild(btn);
  }
  syncDom();
  wrap.setActive = setActive;
  wrap.getActive = () => current;
  return wrap;
}

export function bindJsonDropInput(dropEl, onText) {
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,.txt,application/json,text/plain';
  fileInput.style.display = 'none';
  dropEl.appendChild(fileInput);

  const readFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onText(String(reader.result || ''), file.name);
    reader.readAsText(file, 'utf-8');
  };

  dropEl.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    readFile(fileInput.files?.[0]);
    fileInput.value = '';
  });
  dropEl.addEventListener('dragover', (ev) => {
    ev.preventDefault();
    dropEl.classList.add('dragover');
  });
  dropEl.addEventListener('dragleave', () => dropEl.classList.remove('dragover'));
  dropEl.addEventListener('drop', (ev) => {
    ev.preventDefault();
    dropEl.classList.remove('dragover');
    readFile(ev.dataTransfer?.files?.[0]);
  });
}
