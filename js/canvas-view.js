(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const { el, uuid } = VM.util;
  const NM = VM.NodeModel;

  class CanvasView {
    constructor(container, store) {
      this.container = container;
      this.store = store;

      // Viewport transform
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1;

      // Interaction state
      this.isPanning = false;
      this.isDraggingNode = false;
      this.dragNodeId = null;
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.isDrawingConnection = false;
      this.connectionSourceId = null;
      this.selectedNodeId = null;

      this._buildDOM();
      this._bindEvents();
      this.render();

      store.addEventListener('change', () => {
        if (VM.currentView === 'canvas') this.render();
      });
    }

    _buildDOM() {
      this.container.innerHTML = '';
      this.container.classList.add('canvas');

      // Viewport (transformed layer)
      this.viewport = el('div', { className: 'canvas__viewport' });
      this.container.appendChild(this.viewport);

      // SVG overlay for connections
      this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svg.classList.add('canvas__svg');
      this.viewport.appendChild(this.svg);

      // Arrow marker definition
      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
      marker.setAttribute('id', 'arrowhead');
      marker.setAttribute('markerWidth', '10');
      marker.setAttribute('markerHeight', '7');
      marker.setAttribute('refX', '10');
      marker.setAttribute('refY', '3.5');
      marker.setAttribute('orient', 'auto');
      const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      polygon.setAttribute('points', '0 0, 10 3.5, 0 7');
      polygon.classList.add('canvas__arrow');
      marker.appendChild(polygon);
      defs.appendChild(marker);
      this.svg.appendChild(defs);

      // Temporary line for drawing connections
      this.tempLine = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      this.tempLine.style.display = 'none';
      this.tempLine.setAttribute('fill', 'none');
      this.tempLine.setAttribute('stroke', 'var(--accent)');
      this.tempLine.setAttribute('stroke-width', '2');
      this.tempLine.setAttribute('stroke-dasharray', '5,5');
      this.svg.appendChild(this.tempLine);

      // Zoom controls
      const controls = el('div', { className: 'canvas__controls' },
        el('button', { className: 'canvas__control-btn', onClick: () => this._setZoom(this.zoom * 1.2) }, '+'),
        el('button', { className: 'canvas__control-btn', onClick: () => this._setZoom(1) }, '\u25CB'),
        el('button', { className: 'canvas__control-btn', onClick: () => this._setZoom(this.zoom / 1.2) }, '\u2212'),
      );
      this.container.appendChild(controls);
    }

    _bindEvents() {
      // Pan: pointer on background
      this.container.addEventListener('pointerdown', (e) => {
        if (e.target === this.container || e.target === this.viewport) {
          this.isPanning = true;
          this._panStartX = e.clientX - this.panX;
          this._panStartY = e.clientY - this.panY;
          this.container.classList.add('canvas--panning');
          this.container.setPointerCapture(e.pointerId);

          // Deselect on background click
          this.selectedNodeId = null;
          this._updateSelectedVisual();
        }
      });

      this.container.addEventListener('pointermove', (e) => {
        if (this.isPanning) {
          this.panX = e.clientX - this._panStartX;
          this.panY = e.clientY - this._panStartY;
          this._applyTransform();
        }
        if (this.isDraggingNode && this.dragNodeId) {
          const node = this.store.getNode(this.dragNodeId);
          if (node) {
            const x = (e.clientX - this.panX) / this.zoom - this.dragOffsetX;
            const y = (e.clientY - this.panY) / this.zoom - this.dragOffsetY;
            this.store.updateNode(this.dragNodeId, { canvasX: Math.round(x), canvasY: Math.round(y) });
          }
        }
        if (this.isDrawingConnection) {
          const x = (e.clientX - this.panX) / this.zoom;
          const y = (e.clientY - this.panY) / this.zoom;
          this._drawTempLine(x, y);
        }
      });

      this.container.addEventListener('pointerup', (e) => {
        if (this.isPanning) {
          this.isPanning = false;
          this.container.classList.remove('canvas--panning');
        }
        if (this.isDraggingNode) {
          this.isDraggingNode = false;
          this.dragNodeId = null;
        }
        if (this.isDrawingConnection) {
          this._finishConnection(e);
        }
      });

      // Zoom: wheel
      this.container.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        const rect = this.container.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        // Zoom towards cursor
        const newZoom = Math.max(0.1, Math.min(5, this.zoom * factor));
        const scale = newZoom / this.zoom;
        this.panX = mx - (mx - this.panX) * scale;
        this.panY = my - (my - this.panY) * scale;
        this.zoom = newZoom;
        this._applyTransform();
      }, { passive: false });
    }

    _applyTransform() {
      this.viewport.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    }

    _setZoom(z) {
      this.zoom = Math.max(0.1, Math.min(5, z));
      this._applyTransform();
    }

    render() {
      // Clear existing node elements (keep SVG)
      const existing = this.viewport.querySelectorAll('.canvas__node');
      existing.forEach(el => el.remove());

      // Clear SVG paths (keep defs and tempLine)
      const paths = this.svg.querySelectorAll('.canvas__connection');
      paths.forEach(p => p.remove());

      const nodes = this.store.getAllNodes();
      this._nodeElements = {};

      // Auto-position nodes that don't have canvas coords
      this._autoPositionNodes(nodes);

      // Render nodes
      for (const node of nodes) {
        this._renderNode(node);
      }

      // Render connections
      this._renderConnections(nodes);
    }

    _autoPositionNodes(nodes) {
      // Check if any nodes need positioning
      const needsLayout = nodes.some(n => n.canvasX == null || n.canvasY == null);
      if (!needsLayout) return;

      const H_SPACING = 220;
      const V_SPACING = 70;
      const START_X = 50;
      const START_Y = 50;

      // Build set of nodes that need positioning
      const unpositioned = new Set(
        nodes.filter(n => n.canvasX == null || n.canvasY == null).map(n => n.id)
      );
      if (unpositioned.size === 0) return;

      // Find root nodes (no parentId, or parent not in the store)
      const roots = nodes.filter(n => !n.parentId || !this.store.getNode(n.parentId));

      let yOffset = START_Y;

      const layoutSubtree = (node, depth) => {
        const children = NM.getChildren(this.store, node.id)
          .filter(c => unpositioned.has(c.id));

        if (unpositioned.has(node.id)) {
          node.canvasX = START_X + depth * H_SPACING;
          node.canvasY = yOffset;
        }

        if (children.length === 0) {
          yOffset += V_SPACING;
          return;
        }

        // Layout children recursively
        for (const child of children) {
          layoutSubtree(child, depth + 1);
        }

        // Center parent vertically among its children (only if it was unpositioned)
        if (unpositioned.has(node.id) && children.length > 0) {
          const firstChild = children[0];
          const lastChild = children[children.length - 1];
          node.canvasY = (firstChild.canvasY + lastChild.canvasY) / 2;
        }
      };

      for (const root of roots) {
        layoutSubtree(root, 0);
      }
    }

    _renderNode(node) {
      const nodeEl = el('div', {
        className: 'canvas__node' + (this.selectedNodeId === node.id ? ' canvas__node--selected' : ''),
        style: {
          left: (node.canvasX || 0) + 'px',
          top: (node.canvasY || 0) + 'px',
        },
        dataset: { id: node.id },
      });

      // Color stripe
      if (node.color) {
        nodeEl.style.borderLeft = `3px solid ${node.color}`;
      }

      // Title
      nodeEl.appendChild(el('div', { className: 'canvas__node-title' }, node.title || 'Untitled'));

      // Description preview
      if (node.description) {
        nodeEl.appendChild(el('div', { className: 'canvas__node-desc' }, node.description));
      }

      // Badges
      if ((node.status && node.status !== 'none') || (node.priority && node.priority !== 'none')) {
        const badges = el('div', { className: 'canvas__node-badges' });
        if (node.status && node.status !== 'none') {
          badges.appendChild(el('span', { className: 'board__card-badge' }, node.status));
        }
        if (node.priority && node.priority !== 'none') {
          badges.appendChild(el('span', { className: 'board__card-badge' }, node.priority));
        }
        nodeEl.appendChild(badges);
      }

      // Connection ports
      const portRight = el('div', { className: 'canvas__port canvas__port--right' });
      portRight.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.isDrawingConnection = true;
        this.connectionSourceId = node.id;
        this.tempLine.style.display = '';
      });
      nodeEl.appendChild(portRight);

      const portLeft = el('div', { className: 'canvas__port canvas__port--left' });
      nodeEl.appendChild(portLeft);

      // Node drag
      nodeEl.addEventListener('pointerdown', (e) => {
        if (e.target.classList.contains('canvas__port')) return;
        e.stopPropagation();
        this.isDraggingNode = true;
        this.dragNodeId = node.id;
        this.selectedNodeId = node.id;
        this._updateSelectedVisual();

        const nodeRect = nodeEl.getBoundingClientRect();
        this.dragOffsetX = ((e.clientX - this.panX) / this.zoom) - (node.canvasX || 0);
        this.dragOffsetY = ((e.clientY - this.panY) / this.zoom) - (node.canvasY || 0);

        nodeEl.classList.add('canvas__node--dragging');

        this.container.dispatchEvent(new CustomEvent('node-select', {
          bubbles: true,
          detail: { nodeId: node.id }
        }));
      });

      nodeEl.addEventListener('pointerup', (e) => {
        nodeEl.classList.remove('canvas__node--dragging');
        if (this.isDrawingConnection && this.connectionSourceId !== node.id) {
          // Complete connection
          this._addConnection(this.connectionSourceId, node.id);
          this.isDrawingConnection = false;
          this.connectionSourceId = null;
          this.tempLine.style.display = 'none';
        }
      });

      this.viewport.appendChild(nodeEl);
      this._nodeElements[node.id] = nodeEl;
    }

    _renderConnections(nodes) {
      // Draw hierarchy (parent→child) connections
      for (const node of nodes) {
        if (!node.parentId) continue;
        const parent = this.store.getNode(node.parentId);
        if (!parent) continue;
        this._drawHierarchyConnection(parent, node);
      }

      // Draw manual connections
      for (const node of nodes) {
        for (const targetId of (node.connections || [])) {
          const target = this.store.getNode(targetId);
          if (!target) continue;
          this._drawConnection(node, target);
        }
      }
    }

    _drawHierarchyConnection(parent, child) {
      const parentEl = this._nodeElements[parent.id];
      const childEl = this._nodeElements[child.id];
      const parentW = parentEl ? parentEl.offsetWidth : 140;
      const parentH = parentEl ? parentEl.offsetHeight : 40;
      const childH = childEl ? childEl.offsetHeight : 40;

      const sx = (parent.canvasX || 0) + parentW;
      const sy = (parent.canvasY || 0) + parentH / 2;
      const tx = (child.canvasX || 0);
      const ty = (child.canvasY || 0) + childH / 2;

      const dx = Math.abs(tx - sx) * 0.5;
      const d = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.classList.add('canvas__connection', 'canvas__connection--hierarchy');

      this.svg.appendChild(path);
    }

    _drawConnection(source, target) {
      const sourceEl = this._nodeElements[source.id];
      const targetEl = this._nodeElements[target.id];
      const sourceW = sourceEl ? sourceEl.offsetWidth : 140;
      const sourceH = sourceEl ? sourceEl.offsetHeight : 40;
      const targetH = targetEl ? targetEl.offsetHeight : 40;

      const sx = (source.canvasX || 0) + sourceW;
      const sy = (source.canvasY || 0) + sourceH / 2;
      const tx = (target.canvasX || 0);
      const ty = (target.canvasY || 0) + targetH / 2;

      const dx = Math.abs(tx - sx) * 0.5;
      const d = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.classList.add('canvas__connection');
      path.setAttribute('marker-end', 'url(#arrowhead)');

      // Click to remove
      path.style.pointerEvents = 'stroke';
      path.addEventListener('click', () => {
        if (confirm('Remove this connection?')) {
          this._removeConnection(source.id, target.id);
        }
      });

      this.svg.appendChild(path);
    }

    _drawTempLine(mouseX, mouseY) {
      const source = this.store.getNode(this.connectionSourceId);
      if (!source) return;
      const sourceEl = this._nodeElements[source.id];
      const sourceW = sourceEl ? sourceEl.offsetWidth : 140;
      const sourceH = sourceEl ? sourceEl.offsetHeight : 40;
      const sx = (source.canvasX || 0) + sourceW;
      const sy = (source.canvasY || 0) + sourceH / 2;
      const dx = Math.abs(mouseX - sx) * 0.5;
      const d = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${mouseX - dx} ${mouseY}, ${mouseX} ${mouseY}`;
      this.tempLine.setAttribute('d', d);
    }

    _finishConnection(e) {
      this.isDrawingConnection = false;
      this.connectionSourceId = null;
      this.tempLine.style.display = 'none';
    }

    _addConnection(sourceId, targetId) {
      const source = this.store.getNode(sourceId);
      const target = this.store.getNode(targetId);
      if (!source || !target) return;

      if (!source.connections.includes(targetId)) {
        this.store.updateNode(sourceId, {
          connections: [...source.connections, targetId]
        });
      }
    }

    _removeConnection(sourceId, targetId) {
      const source = this.store.getNode(sourceId);
      if (!source) return;
      this.store.updateNode(sourceId, {
        connections: source.connections.filter(id => id !== targetId)
      });
    }

    _updateSelectedVisual() {
      const all = this.viewport.querySelectorAll('.canvas__node');
      for (const el of all) {
        el.classList.toggle('canvas__node--selected', el.dataset.id === this.selectedNodeId);
      }
    }

    destroy() {
      this.container.innerHTML = '';
      this.container.classList.remove('canvas');
    }
  }

  VM.CanvasView = CanvasView;
})();
