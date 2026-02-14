(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const NM = VM.NodeModel;

  function init() {
    // ── Create store ──
    const store = new VM.Store();
    VM.store = store;

    // ── Load persisted data ──
    const loaded = VM.Persistence.load(store);

    // ── If no data, create welcome nodes ──
    if (!loaded || store.nodes.size === 0) {
      store.batch(() => {
        const root1 = store.addNode({ title: 'Welcome to Visual Mapper', order: 0 });
        store.addNode({ title: 'Press Enter to create a sibling node', parentId: root1.id, order: 0 });
        store.addNode({ title: 'Press Shift+Enter to create a child node', parentId: root1.id, order: 1 });
        store.addNode({ title: 'Press Tab to indent, Shift+Tab to outdent', parentId: root1.id, order: 2 });
        store.addNode({ title: 'Cmd/Ctrl+Z to undo, Cmd/Ctrl+Shift+Z to redo', parentId: root1.id, order: 3 });
        const root2 = store.addNode({ title: 'Getting started', order: 1 });
        store.addNode({ title: 'Click any node to edit in the sidebar', parentId: root2.id, order: 0 });
        store.addNode({ title: 'Use arrow keys to navigate', parentId: root2.id, order: 1 });
        store.addNode({ title: 'Press / to search', parentId: root2.id, order: 2 });
      });
    }

    // ── Auto-save ──
    VM.Persistence.createAutoSave(store);

    // ── Undo Manager ──
    const undoManager = new VM.UndoManager(store);
    VM.undoManager = undoManager;

    // ── Views ──
    const mainContent = document.getElementById('main-content');
    VM.currentView = 'outliner';

    // Outliner
    const outlinerContainer = document.createElement('div');
    outlinerContainer.id = 'outliner-view';
    mainContent.appendChild(outlinerContainer);
    const outliner = new VM.OutlinerView(outlinerContainer, store);
    VM.outliner = outliner;

    // Board container (hidden initially)
    const boardContainer = document.createElement('div');
    boardContainer.id = 'board-view';
    boardContainer.style.display = 'none';
    mainContent.appendChild(boardContainer);

    // Canvas container (hidden initially)
    const canvasContainer = document.createElement('div');
    canvasContainer.id = 'canvas-view';
    canvasContainer.style.display = 'none';
    canvasContainer.style.height = '100%';
    mainContent.appendChild(canvasContainer);

    // ── Sidebar ──
    const sidebarEl = document.getElementById('sidebar');
    const sidebar = new VM.Sidebar(sidebarEl, store);
    VM.sidebar = sidebar;
    sidebar.renderEmpty();

    document.addEventListener('node-select', (e) => {
      sidebar.select(e.detail.nodeId);
    });

    document.addEventListener('node-delete', (e) => {
      const nodeId = e.detail.nodeId;
      if (undoManager) {
        const cmd = new VM.commands.DeleteNodeCmd(nodeId, store);
        undoManager.execute(cmd);
      } else {
        // Delete descendants
        const descs = NM.getDescendants(store, nodeId);
        for (let i = descs.length - 1; i >= 0; i--) {
          store.deleteNode(descs[i].id);
        }
        store.deleteNode(nodeId);
      }
      sidebar.deselect();
    });

    // ── Theme ──
    initTheme();

    // ── View Switcher ──
    initViewSwitcher(mainContent, store, outliner, boardContainer, canvasContainer);

    // ── Sidebar Toggle ──
    const sidebarToggle = document.getElementById('sidebar-toggle');
    if (sidebarToggle) {
      sidebarToggle.addEventListener('click', () => {
        sidebarEl.classList.toggle('sidebar--collapsed');
      });
    }

    // ── Search (Phase 3 wiring) ──
    if (VM.Search) {
      VM.searchInstance = new VM.Search(
        document.getElementById('search-input'),
        store,
        outliner
      );
    }

    // ── Drag and Drop ──
    if (VM.DragDrop) {
      VM.dragDrop = new VM.DragDrop(outlinerContainer, store, undoManager);
    }

    // ── File Buttons ──
    const fileOpen = document.getElementById('file-open');
    if (fileOpen) {
      fileOpen.addEventListener('click', () => VM.Persistence.openFile(store));
    }
    const fileSave = document.getElementById('file-save');
    if (fileSave) {
      fileSave.addEventListener('click', () => VM.Persistence.saveAs(store));
    }
    const fileExportMd = document.getElementById('file-export-md');
    if (fileExportMd) {
      fileExportMd.addEventListener('click', () => VM.Persistence.exportMarkdown(store));
    }

    // ── Help Button ──
    const helpBtn = document.getElementById('help-btn');
    if (helpBtn) {
      helpBtn.addEventListener('click', () => showHelpModal());
    }

    // ── Global Keyboard Shortcuts ──
    document.addEventListener('keydown', (e) => {
      const isMac = navigator.platform.includes('Mac');
      const mod = isMac ? e.metaKey : e.ctrlKey;

      // Cmd+Z — Undo
      if (mod && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoManager.undo();
        return;
      }

      // Cmd+Shift+Z — Redo
      if (mod && e.key === 'z' && e.shiftKey) {
        e.preventDefault();
        undoManager.redo();
        return;
      }

      // Cmd+Y — Redo (alternative)
      if (mod && e.key === 'y') {
        e.preventDefault();
        undoManager.redo();
        return;
      }

      // '/' — Focus search
      if (e.key === '/' && !e.target.closest('[contenteditable]') && !e.target.matches('input, textarea')) {
        e.preventDefault();
        const searchInput = document.getElementById('search-input');
        if (searchInput) searchInput.focus();
      }

      // '?' — Help modal
      if (e.key === '?' && !e.target.closest('[contenteditable]') && !e.target.matches('input, textarea')) {
        e.preventDefault();
        showHelpModal();
      }
    });
  }

  function showHelpModal() {
    // Remove existing
    const existing = document.querySelector('.modal-overlay');
    if (existing) { existing.remove(); return; }

    const isMac = navigator.platform.includes('Mac');
    const mod = isMac ? 'Cmd' : 'Ctrl';

    const shortcuts = [
      ['Enter', 'New sibling node'],
      ['Shift + Enter', 'New child node'],
      ['Backspace', 'Delete empty node'],
      ['Arrow Up / Down', 'Navigate nodes'],
      [mod + ' + Arrow Left', 'Collapse / go to parent'],
      [mod + ' + Arrow Right', 'Expand / go to child'],
      ['Tab', 'Indent node'],
      ['Shift + Tab', 'Outdent node'],
      [mod + ' + Z', 'Undo'],
      [mod + ' + Shift + Z', 'Redo'],
      ['/', 'Focus search'],
      ['Escape', 'Clear search'],
      ['?', 'Toggle this help'],
    ];

    const overlay = VM.util.el('div', { className: 'modal-overlay', onClick: (e) => {
      if (e.target === overlay) overlay.remove();
    }});

    const modal = VM.util.el('div', { className: 'modal' });
    modal.appendChild(VM.util.el('button', { className: 'modal__close', onClick: () => overlay.remove() }, '\u00D7'));
    modal.appendChild(VM.util.el('div', { className: 'modal__title' }, 'Keyboard Shortcuts'));

    const table = VM.util.el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 16px' } });
    for (const [key, desc] of shortcuts) {
      table.appendChild(VM.util.el('div', { style: { fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' } }, key));
      table.appendChild(VM.util.el('div', { style: { fontSize: '13px' } }, desc));
    }
    modal.appendChild(table);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
  }

  function initTheme() {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const saved = localStorage.getItem('visual-mapper-theme');
    const theme = saved || (prefersDark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);

    const themeToggle = document.getElementById('theme-toggle');
    if (themeToggle) {
      updateThemeButton(themeToggle, theme);
      themeToggle.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('visual-mapper-theme', next);
        updateThemeButton(themeToggle, next);
      });
    }
  }

  function updateThemeButton(btn, theme) {
    btn.textContent = theme === 'dark' ? '\u2600' : '\u263E';
    btn.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  }

  function initViewSwitcher(mainContent, store, outliner, boardContainer, canvasContainer) {
    const btns = document.querySelectorAll('.topbar__view-btn');
    const outlinerEl = document.getElementById('outliner-view');

    btns.forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        btns.forEach(b => b.classList.remove('topbar__view-btn--active'));
        btn.classList.add('topbar__view-btn--active');

        // Hide all views
        outlinerEl.style.display = 'none';
        boardContainer.style.display = 'none';
        canvasContainer.style.display = 'none';

        VM.currentView = view;

        if (view === 'outliner') {
          outlinerEl.style.display = '';
          outliner.render();
        } else if (view === 'board') {
          boardContainer.style.display = '';
          if (VM.BoardView && !VM.boardView) {
            VM.boardView = new VM.BoardView(boardContainer, store);
          } else if (VM.boardView) {
            VM.boardView.render();
          }
        } else if (view === 'canvas') {
          canvasContainer.style.display = '';
          if (VM.CanvasView && !VM.canvasView) {
            VM.canvasView = new VM.CanvasView(canvasContainer, store);
          } else if (VM.canvasView) {
            VM.canvasView.render();
          }
        }
      });
    });
  }

  // Boot
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
