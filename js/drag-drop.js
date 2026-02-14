(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const NM = VM.NodeModel;
  const INDENT_PX = 24;

  class DragDrop {
    constructor(container, store, undoManager) {
      this.container = container;
      this.store = store;
      this.undoManager = undoManager;

      this.dragging = false;
      this.dragNodeId = null;
      this.dragEl = null;
      this.indicator = null;
      this.startX = 0;
      this.startY = 0;

      // Drop target info
      this.dropTarget = null; // { nodeId, position: 'before'|'after'|'child' }

      this._createIndicator();
      this._bindEvents();
    }

    _createIndicator() {
      this.indicator = document.createElement('div');
      this.indicator.className = 'outliner__drop-indicator';
      this.container.style.position = 'relative';
      this.container.appendChild(this.indicator);
    }

    _bindEvents() {
      this.container.addEventListener('pointerdown', (e) => this._onPointerDown(e));
      document.addEventListener('pointermove', (e) => this._onPointerMove(e));
      document.addEventListener('pointerup', (e) => this._onPointerUp(e));
    }

    _onPointerDown(e) {
      // Only start drag from bullet or toggle area
      const row = e.target.closest('.outliner__row');
      if (!row) return;
      const nodeEl = row.closest('.outliner__node');
      if (!nodeEl) return;

      // Don't drag if clicking on title (allow editing)
      if (e.target.closest('.outliner__title')) return;

      this.dragNodeId = nodeEl.dataset.id;
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.dragging = false;
    }

    _onPointerMove(e) {
      if (!this.dragNodeId) return;

      const dx = e.clientX - this.startX;
      const dy = e.clientY - this.startY;

      // Threshold before starting drag
      if (!this.dragging && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
        this.dragging = true;
        this._startDrag();
      }

      if (!this.dragging) return;

      // Update ghost position
      if (this.dragEl) {
        this.dragEl.style.left = (e.clientX + 10) + 'px';
        this.dragEl.style.top = (e.clientY - 10) + 'px';
      }

      // Determine drop target
      this._updateDropTarget(e);
    }

    _onPointerUp(e) {
      if (this.dragging && this.dropTarget) {
        this._executeDrop();
      }

      this._endDrag();
      this.dragNodeId = null;
      this.dragging = false;
    }

    _startDrag() {
      const node = this.store.getNode(this.dragNodeId);
      if (!node) return;

      // Create ghost element
      this.dragEl = document.createElement('div');
      this.dragEl.style.cssText = `
        position: fixed; z-index: 1000; pointer-events: none;
        background: var(--bg-primary); border: 1px solid var(--accent);
        border-radius: var(--radius-md); padding: 4px 10px;
        font-size: 13px; box-shadow: var(--shadow-md); opacity: 0.9;
        max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      `;
      this.dragEl.textContent = node.title || 'Untitled';
      document.body.appendChild(this.dragEl);

      // Dim the original
      const nodeEl = this.container.querySelector(`[data-id="${this.dragNodeId}"]`);
      if (nodeEl) nodeEl.style.opacity = '0.3';

      document.body.style.cursor = 'grabbing';
    }

    _endDrag() {
      if (this.dragEl) {
        this.dragEl.remove();
        this.dragEl = null;
      }

      // Restore original opacity
      if (this.dragNodeId) {
        const nodeEl = this.container.querySelector(`[data-id="${this.dragNodeId}"]`);
        if (nodeEl) nodeEl.style.opacity = '';
      }

      this.indicator.style.display = 'none';
      this.dropTarget = null;
      document.body.style.cursor = '';
    }

    _updateDropTarget(e) {
      const rows = this.container.querySelectorAll('.outliner__row');
      let closest = null;
      let closestDist = Infinity;
      let closestRect = null;

      for (const row of rows) {
        const nodeEl = row.closest('.outliner__node');
        if (!nodeEl) continue;
        const id = nodeEl.dataset.id;
        if (id === this.dragNodeId) continue;

        // Don't allow dropping onto descendants
        const descendants = NM.getDescendants(this.store, this.dragNodeId);
        if (descendants.some(d => d.id === id)) continue;

        const rect = row.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        const dist = Math.abs(e.clientY - midY);

        if (dist < closestDist) {
          closestDist = dist;
          closest = id;
          closestRect = rect;
        }
      }

      if (!closest || !closestRect) {
        this.indicator.style.display = 'none';
        this.dropTarget = null;
        return;
      }

      const rect = closestRect;
      const relY = e.clientY - rect.top;
      const ratio = relY / rect.height;

      // Determine position: top third = before, bottom third = after, middle = child
      let position;
      if (ratio < 0.3) {
        position = 'before';
      } else if (ratio > 0.7) {
        position = 'after';
      } else {
        position = 'child';
      }

      this.dropTarget = { nodeId: closest, position };

      // Show indicator
      const containerRect = this.container.getBoundingClientRect();
      const node = this.store.getNode(closest);
      const depth = NM.getDepth(this.store, closest);
      const indentLeft = (depth * INDENT_PX) + 40; // account for toggle + bullet

      if (position === 'before') {
        this.indicator.style.display = 'block';
        this.indicator.style.top = (rect.top - containerRect.top + this.container.scrollTop) + 'px';
        this.indicator.style.left = indentLeft + 'px';
        this.indicator.style.right = '8px';
        this.indicator.style.height = '2px';
        this.indicator.style.background = 'var(--accent)';
      } else if (position === 'after') {
        this.indicator.style.display = 'block';
        this.indicator.style.top = (rect.bottom - containerRect.top + this.container.scrollTop) + 'px';
        this.indicator.style.left = indentLeft + 'px';
        this.indicator.style.right = '8px';
        this.indicator.style.height = '2px';
        this.indicator.style.background = 'var(--accent)';
      } else {
        // Child indicator — highlight the row
        this.indicator.style.display = 'block';
        this.indicator.style.top = (rect.top - containerRect.top + this.container.scrollTop) + 'px';
        this.indicator.style.left = (indentLeft - 4) + 'px';
        this.indicator.style.right = '8px';
        this.indicator.style.height = rect.height + 'px';
        this.indicator.style.background = 'var(--accent-light)';
        this.indicator.style.borderRadius = 'var(--radius-sm)';
      }
    }

    _executeDrop() {
      const { nodeId: targetId, position } = this.dropTarget;
      const target = this.store.getNode(targetId);
      const dragNode = this.store.getNode(this.dragNodeId);
      if (!target || !dragNode) return;

      let newParentId, newIndex;

      if (position === 'before') {
        newParentId = target.parentId;
        const siblings = NM.getChildren(this.store, target.parentId);
        newIndex = siblings.findIndex(s => s.id === targetId);
        if (newIndex < 0) newIndex = 0;
      } else if (position === 'after') {
        newParentId = target.parentId;
        const siblings = NM.getChildren(this.store, target.parentId);
        newIndex = siblings.findIndex(s => s.id === targetId) + 1;
      } else {
        // child
        newParentId = targetId;
        newIndex = NM.getChildren(this.store, targetId).length;
        // Expand target
        if (target.collapsed) {
          this.store.updateNode(targetId, { collapsed: false });
        }
      }

      // Execute via undo manager
      if (this.undoManager) {
        const cmd = new VM.commands.MoveNodeCmd(this.dragNodeId, newParentId, newIndex, this.store);
        this.undoManager.execute(cmd);
      } else {
        NM.insertAtIndex(this.store, this.dragNodeId, newParentId, newIndex);
      }
    }
  }

  VM.DragDrop = DragDrop;
})();
