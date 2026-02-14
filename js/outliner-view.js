(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const { el } = VM.util;
  const NM = VM.NodeModel;
  const INDENT_PX = 24;

  class OutlinerView {
    constructor(container, store) {
      this.container = container;
      this.store = store;
      this.selectedId = null;
      this._rowMap = new Map(); // nodeId → row element

      this.container.classList.add('outliner');
      this.container.setAttribute('tabindex', '0');

      this._bindKeys();
      this.render();

      // Debounce re-renders to avoid thrashing during rapid edits
      this._scheduleRender = VM.util.debounce(() => {
        if (this._composing) return;
        // Skip re-render if user is actively typing in a title
        const active = document.activeElement;
        if (active && active.classList.contains('outliner__title') && this.container.contains(active)) return;
        this.render();
      }, 30);
      store.addEventListener('change', (e) => {
        // Immediate render for structural changes, debounced for updates
        const action = e.detail && e.detail.action;
        if (action === 'add' || action === 'delete' || action === 'load') {
          this.render();
        } else {
          this._scheduleRender();
        }
      });
    }

    render() {
      this._rowMap.clear();
      const scrollParent = this.container.parentElement;
      const savedScroll = scrollParent ? scrollParent.scrollTop : 0;
      this.container.innerHTML = '';

      const roots = NM.getRootNodes(this.store);
      if (roots.length === 0) {
        this.container.appendChild(this._renderEmpty());
        return;
      }

      for (const node of roots) {
        this.container.appendChild(this._renderNode(node, 0));
      }

      // Restore selection visual
      if (this.selectedId) {
        const row = this._rowMap.get(this.selectedId);
        if (row) row.classList.add('outliner__row--selected');
      }

      if (scrollParent) scrollParent.scrollTop = savedScroll;
    }

    _renderEmpty() {
      return el('div', { className: 'outliner__empty' },
        el('div', { className: 'outliner__empty-title' }, 'No nodes yet'),
        el('div', { className: 'outliner__empty-hint' }, 'Press Enter to create your first node')
      );
    }

    _renderNode(node, depth) {
      const hasChildren = NM.hasChildren(this.store, node.id);
      const wrapper = el('div', { className: 'outliner__node', dataset: { id: node.id } });

      // Row
      const row = el('div', { className: 'outliner__row' });
      this._rowMap.set(node.id, row);

      // Indent spacer
      const indent = el('span', {
        className: 'outliner__indent',
        style: { width: (depth * INDENT_PX) + 'px' }
      });
      row.appendChild(indent);

      // Toggle
      const toggle = el('button', {
        className: 'outliner__toggle' +
          (hasChildren ? (node.collapsed ? '' : ' outliner__toggle--expanded') : ' outliner__toggle--hidden'),
        onClick: (e) => {
          e.stopPropagation();
          this._toggleCollapse(node.id);
        }
      }, '\u25B6');
      row.appendChild(toggle);

      // Bullet
      const bullet = el('span', {
        className: 'outliner__bullet' + (hasChildren ? ' outliner__bullet--has-children' : '')
      });
      if (node.color) {
        bullet.style.backgroundColor = node.color;
        bullet.classList.add('outliner__bullet--colored');
      }
      row.appendChild(bullet);

      // Title (contenteditable)
      const title = el('span', {
        className: 'outliner__title outliner__title--placeholder',
        contentEditable: 'true',
        spellcheck: 'false',
      });
      title.textContent = node.title;
      if (node.title) title.classList.remove('outliner__title--placeholder');

      title.addEventListener('input', () => {
        const text = title.textContent;
        if (text) {
          title.classList.remove('outliner__title--placeholder');
        } else {
          title.classList.add('outliner__title--placeholder');
        }
        this.store.updateNode(node.id, { title: text });
      });

      title.addEventListener('focus', () => {
        this._select(node.id);
      });

      title.addEventListener('keydown', (e) => {
        this._handleTitleKeydown(e, node);
      });

      // Prevent store change → re-render while typing
      title.addEventListener('compositionstart', () => { this._composing = true; });
      title.addEventListener('compositionend', () => { this._composing = false; });

      row.appendChild(title);

      // Badges
      if (node.status && node.status !== 'none') {
        const badges = el('span', { className: 'outliner__badges' },
          el('span', { className: 'outliner__badge' }, node.status)
        );
        row.appendChild(badges);
      }

      // Collapsed child count
      if (hasChildren && node.collapsed) {
        const desc = NM.getDescendants(this.store, node.id);
        row.appendChild(el('span', { className: 'outliner__child-count' }, `(${desc.length})`));
      }

      // Click to select
      row.addEventListener('click', (e) => {
        if (e.target === title) return; // already handled by focus
        this._select(node.id);
        title.focus();
      });

      // Right-click context menu
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this._showContextMenu(e.clientX, e.clientY, node);
      });

      wrapper.appendChild(row);

      // Children
      if (hasChildren && !node.collapsed) {
        const childContainer = el('div', { className: 'outliner__children' });
        const children = NM.getChildren(this.store, node.id);
        for (const child of children) {
          childContainer.appendChild(this._renderNode(child, depth + 1));
        }
        wrapper.appendChild(childContainer);
      }

      return wrapper;
    }

    _select(nodeId) {
      // Remove old selection
      if (this.selectedId) {
        const oldRow = this._rowMap.get(this.selectedId);
        if (oldRow) oldRow.classList.remove('outliner__row--selected');
      }
      this.selectedId = nodeId;
      const newRow = this._rowMap.get(nodeId);
      if (newRow) newRow.classList.add('outliner__row--selected');

      // Dispatch selection event for sidebar
      this.container.dispatchEvent(new CustomEvent('node-select', {
        bubbles: true,
        detail: { nodeId }
      }));
    }

    _toggleCollapse(nodeId) {
      const node = this.store.getNode(nodeId);
      if (node) {
        this.store.updateNode(nodeId, { collapsed: !node.collapsed });
      }
    }

    _focusNode(nodeId) {
      this._select(nodeId);
      const row = this._rowMap.get(nodeId);
      if (row) {
        const title = row.querySelector('.outliner__title');
        if (title) {
          title.focus({ preventScroll: true });
          title.scrollIntoView({ block: 'nearest' });
        }
      }
    }

    _handleTitleKeydown(e, node) {
      const isMac = navigator.platform.includes('Mac');
      const mod = isMac ? e.metaKey : e.ctrlKey;

      // Enter — new sibling below
      if (e.key === 'Enter' && !e.shiftKey && !mod) {
        e.preventDefault();
        this._createSibling(node);
        return;
      }

      // Shift+Enter — new child
      if (e.key === 'Enter' && e.shiftKey && !mod) {
        e.preventDefault();
        this._createChild(node);
        return;
      }

      // Backspace on empty title — delete node
      if (e.key === 'Backspace' && !node.title && !NM.hasChildren(this.store, node.id)) {
        e.preventDefault();
        this._deleteNode(node);
        return;
      }

      // Arrow Up — move selection up
      if (e.key === 'ArrowUp' && !e.shiftKey) {
        e.preventDefault();
        const prev = NM.getVisiblePrev(this.store, node.id);
        if (prev) this._focusNode(prev.id);
        return;
      }

      // Arrow Down — move selection down
      if (e.key === 'ArrowDown' && !e.shiftKey) {
        e.preventDefault();
        const next = NM.getVisibleNext(this.store, node.id);
        if (next) this._focusNode(next.id);
        return;
      }

      // Arrow Left — collapse or move to parent
      if (e.key === 'ArrowLeft' && !e.shiftKey && mod) {
        e.preventDefault();
        if (NM.hasChildren(this.store, node.id) && !node.collapsed) {
          this.store.updateNode(node.id, { collapsed: true });
        } else if (node.parentId) {
          this._focusNode(node.parentId);
        }
        return;
      }

      // Arrow Right — expand or move to first child
      if (e.key === 'ArrowRight' && !e.shiftKey && mod) {
        e.preventDefault();
        if (node.collapsed && NM.hasChildren(this.store, node.id)) {
          this.store.updateNode(node.id, { collapsed: false });
        } else {
          const children = NM.getChildren(this.store, node.id);
          if (children.length) this._focusNode(children[0].id);
        }
        return;
      }

      // Tab — indent (make child of previous sibling)
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        this._indentNode(node);
        return;
      }

      // Shift+Tab — outdent (move to parent's level)
      if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault();
        this._outdentNode(node);
        return;
      }
    }

    _createSibling(node) {
      const order = node.order + 0.5; // Will be normalized
      const newNode = this.store.addNode({
        parentId: node.parentId,
        order: order,
      });
      NM.reorderSiblings(this.store, node.parentId);
      // Focus after render
      requestAnimationFrame(() => this._focusNode(newNode.id));
    }

    _createChild(node) {
      // Expand if collapsed
      if (node.collapsed) {
        this.store.updateNode(node.id, { collapsed: false });
      }
      const order = NM.getNextOrder(this.store, node.id);
      const newNode = this.store.addNode({
        parentId: node.id,
        order: order,
      });
      requestAnimationFrame(() => this._focusNode(newNode.id));
    }

    _deleteNode(node) {
      // Focus previous or next before deletion
      const prev = NM.getVisiblePrev(this.store, node.id);
      const next = NM.getVisibleNext(this.store, node.id);
      const focusTarget = prev || next;

      this.store.deleteNode(node.id);
      NM.reorderSiblings(this.store, node.parentId);

      if (focusTarget) {
        requestAnimationFrame(() => this._focusNode(focusTarget.id));
      }
    }

    _indentNode(node) {
      const prevSibling = NM.getPreviousSibling(this.store, node.id);
      if (!prevSibling) return;

      // Make node the last child of previous sibling
      const newOrder = NM.getNextOrder(this.store, prevSibling.id);
      this.store.updateNode(node.id, { parentId: prevSibling.id, order: newOrder });

      // Expand the new parent
      if (prevSibling.collapsed) {
        this.store.updateNode(prevSibling.id, { collapsed: false });
      }

      NM.reorderSiblings(this.store, prevSibling.id);
      requestAnimationFrame(() => this._focusNode(node.id));
    }

    _outdentNode(node) {
      if (!node.parentId) return;
      const parent = this.store.getNode(node.parentId);
      if (!parent) return;

      // Place after parent in parent's sibling list
      const newOrder = parent.order + 0.5;
      this.store.updateNode(node.id, { parentId: parent.parentId, order: newOrder });
      NM.reorderSiblings(this.store, parent.parentId);
      requestAnimationFrame(() => this._focusNode(node.id));
    }

    _bindKeys() {
      this.container.addEventListener('keydown', (e) => {
        // Enter on empty outliner creates first node
        if (e.key === 'Enter' && this.store.nodes.size === 0) {
          e.preventDefault();
          const newNode = this.store.addNode({ parentId: null, order: 0 });
          requestAnimationFrame(() => this._focusNode(newNode.id));
        }
      });
    }

    _showContextMenu(x, y, node) {
      // Remove existing
      const old = document.querySelector('.context-menu');
      if (old) old.remove();

      const hasChildren = NM.hasChildren(this.store, node.id);
      const menu = el('div', { className: 'context-menu', style: { left: x + 'px', top: y + 'px' } });

      const item = (label, shortcut, action, danger) => {
        const btn = el('button', {
          className: 'context-menu__item' + (danger ? ' context-menu__item--danger' : ''),
          onClick: () => { menu.remove(); action(); },
        }, label);
        if (shortcut) {
          btn.appendChild(el('span', { className: 'context-menu__shortcut' }, shortcut));
        }
        return btn;
      };

      menu.appendChild(item('Add sibling below', 'Enter', () => this._createSibling(node)));
      menu.appendChild(item('Add child', 'Shift+Enter', () => this._createChild(node)));
      menu.appendChild(el('div', { className: 'context-menu__separator' }));

      if (hasChildren) {
        menu.appendChild(item(
          node.collapsed ? 'Expand' : 'Collapse',
          '',
          () => this._toggleCollapse(node.id)
        ));
        menu.appendChild(item('Expand all descendants', '', () => {
          const descs = NM.getDescendants(this.store, node.id);
          this.store.batch(() => {
            this.store.updateNode(node.id, { collapsed: false });
            for (const d of descs) {
              if (d.collapsed) this.store.updateNode(d.id, { collapsed: false });
            }
          });
        }));
        menu.appendChild(item('Collapse all descendants', '', () => {
          const descs = NM.getDescendants(this.store, node.id);
          this.store.batch(() => {
            for (const d of descs) {
              if (NM.hasChildren(this.store, d.id) && !d.collapsed) {
                this.store.updateNode(d.id, { collapsed: true });
              }
            }
          });
        }));
        menu.appendChild(el('div', { className: 'context-menu__separator' }));
      }

      menu.appendChild(item('Indent', 'Tab', () => this._indentNode(node)));
      menu.appendChild(item('Outdent', 'Shift+Tab', () => this._outdentNode(node)));
      menu.appendChild(el('div', { className: 'context-menu__separator' }));
      menu.appendChild(item('Duplicate', '', () => this._duplicateNode(node)));
      menu.appendChild(item('Delete', 'Backspace', () => {
        this.container.dispatchEvent(new CustomEvent('node-delete', {
          bubbles: true,
          detail: { nodeId: node.id }
        }));
      }, true));

      document.body.appendChild(menu);

      // Close on click outside
      const closeMenu = (e) => {
        if (!menu.contains(e.target)) {
          menu.remove();
          document.removeEventListener('pointerdown', closeMenu);
        }
      };
      setTimeout(() => document.addEventListener('pointerdown', closeMenu), 0);

      // Keep menu in viewport
      const rect = menu.getBoundingClientRect();
      if (rect.right > window.innerWidth) menu.style.left = (x - rect.width) + 'px';
      if (rect.bottom > window.innerHeight) menu.style.top = (y - rect.height) + 'px';
    }

    _duplicateNode(node) {
      const clone = VM.util.clone(node);
      clone.id = VM.util.uuid();
      clone.title = node.title + ' (copy)';
      clone.order = node.order + 0.5;
      clone.createdAt = VM.util.now();
      clone.updatedAt = VM.util.now();
      this.store.addNode(clone);
      NM.reorderSiblings(this.store, node.parentId);
      requestAnimationFrame(() => this._focusNode(clone.id));
    }

    /** Programmatic selection */
    selectNode(nodeId) {
      this._focusNode(nodeId);
    }

    /** Get currently selected node ID */
    getSelectedId() {
      return this.selectedId;
    }

    destroy() {
      this.container.innerHTML = '';
    }
  }

  VM.OutlinerView = OutlinerView;
})();
