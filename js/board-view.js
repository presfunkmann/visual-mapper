(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const { el } = VM.util;
  const NM = VM.NodeModel;

  /**
   * Board View: shows a selected node's children as columns,
   * and each column's children (grandchildren) as cards.
   * If no node is selected, shows root nodes as columns.
   */
  class BoardView {
    constructor(container, store) {
      this.container = container;
      this.store = store;
      this.rootNodeId = null; // which node's children become columns
      this.selectedCardId = null;

      // Drag state
      this._dragCardId = null;
      this._dragGhost = null;

      store.addEventListener('change', () => {
        if (VM.currentView === 'board') this.render();
      });

      document.addEventListener('node-select', (e) => {
        if (VM.currentView !== 'board') return;
        // When a node is selected in the sidebar, use it as board root
      });

      this.render();
    }

    setRoot(nodeId) {
      this.rootNodeId = nodeId;
      this.render();
    }

    render() {
      const scrollParent = this.container.parentElement;
      const savedVerticalScroll = scrollParent ? scrollParent.scrollTop : 0;
      const oldBoard = this.container.querySelector('.board');
      const savedHorizontalScroll = oldBoard ? oldBoard.scrollLeft : 0;

      this.container.innerHTML = '';

      // Navigation breadcrumb — rendered before empty check so back button is always available
      if (this.rootNodeId) {
        const rootNode = this.store.getNode(this.rootNodeId);
        const nav = el('div', {
          style: {
            position: 'absolute', top: '8px', left: '16px', zIndex: '10',
            fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer',
          },
          onClick: () => {
            if (rootNode && rootNode.parentId) {
              this.setRoot(rootNode.parentId);
            } else {
              this.setRoot(null);
            }
          }
        }, '\u2190 Back');
        this.container.appendChild(nav);
        this.container.style.paddingTop = '32px';
      } else {
        this.container.style.paddingTop = '';
      }

      const columns = this.rootNodeId
        ? NM.getChildren(this.store, this.rootNodeId)
        : NM.getRootNodes(this.store);

      if (columns.length === 0) {
        const emptyEl = el('div', { className: 'board__empty' },
          this.rootNodeId
            ? 'No child nodes yet.'
            : 'No nodes to display. Create nodes in the Outliner first.'
        );
        if (this.rootNodeId) {
          const addBtn = el('button', {
            className: 'board__add-card',
            style: { marginTop: '12px' },
            onClick: () => {
              const order = NM.getNextOrder(this.store, this.rootNodeId);
              this.store.addNode({ parentId: this.rootNodeId, order });
            }
          }, '+ Add card');
          emptyEl.appendChild(addBtn);
        }
        this.container.appendChild(emptyEl);
        return;
      }

      const board = el('div', { className: 'board' });

      for (const col of columns) {
        board.appendChild(this._renderColumn(col));
      }

      this.container.appendChild(board);

      board.scrollLeft = savedHorizontalScroll;
      if (scrollParent) scrollParent.scrollTop = savedVerticalScroll;
    }

    _renderColumn(colNode) {
      const cards = NM.getChildren(this.store, colNode.id);

      const column = el('div', { className: 'board__column', dataset: { colId: colNode.id } });

      // Header
      const header = el('div', { className: 'board__column-header' },
        el('span', {
          style: { cursor: 'pointer' },
          onClick: () => this.setRoot(colNode.id),
        }, colNode.title || 'Untitled'),
        el('span', { className: 'board__column-count' }, String(cards.length))
      );
      column.appendChild(header);

      // Cards area
      const cardsContainer = el('div', { className: 'board__cards' });

      // DnD drop events on the cards container
      cardsContainer.addEventListener('dragover', (e) => {
        e.preventDefault();
        column.classList.add('board__column--drop-target');
      });
      cardsContainer.addEventListener('dragleave', () => {
        column.classList.remove('board__column--drop-target');
      });
      cardsContainer.addEventListener('drop', (e) => {
        e.preventDefault();
        column.classList.remove('board__column--drop-target');
        if (this._dragCardId) {
          this._moveCardToColumn(this._dragCardId, colNode.id, cards.length);
        }
      });

      for (const card of cards) {
        cardsContainer.appendChild(this._renderCard(card, colNode.id));
      }

      column.appendChild(cardsContainer);

      // Add card button
      const addBtn = el('button', {
        className: 'board__add-card',
        onClick: () => {
          const order = NM.getNextOrder(this.store, colNode.id);
          const newNode = this.store.addNode({ parentId: colNode.id, order });
        }
      }, '+ Add card');
      column.appendChild(addBtn);

      return column;
    }

    _renderCard(node, colId) {
      const childCount = NM.getChildren(this.store, node.id).length;

      const card = el('div', {
        className: 'board__card' + (this.selectedCardId === node.id ? ' board__card--selected' : ''),
        draggable: 'true',
        dataset: { cardId: node.id },
      });

      // Drag events
      card.addEventListener('dragstart', (e) => {
        this._dragCardId = node.id;
        card.classList.add('board__card--dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('board__card--dragging');
        this._dragCardId = null;
      });

      // Drop on card (insert before)
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this._dragCardId && this._dragCardId !== node.id) {
          const idx = NM.getSiblingIndex(this.store, node.id);
          this._moveCardToColumn(this._dragCardId, colId, idx);
        }
      });

      // Click to select
      card.addEventListener('click', () => {
        this.selectedCardId = node.id;
        this.container.dispatchEvent(new CustomEvent('node-select', {
          bubbles: true,
          detail: { nodeId: node.id }
        }));
        this.render();
      });

      // Double-click to drill in
      card.addEventListener('dblclick', () => {
        this.setRoot(node.id);
      });

      // Color stripe
      if (node.color) {
        card.style.borderLeft = `3px solid ${node.color}`;
      }

      // Title
      card.appendChild(el('div', { className: 'board__card-title' }, node.title || 'Untitled'));

      // Meta row
      const meta = el('div', { className: 'board__card-meta' });
      if (node.status && node.status !== 'none') {
        meta.appendChild(el('span', { className: 'board__card-badge' }, node.status));
      }
      if (node.priority && node.priority !== 'none') {
        meta.appendChild(el('span', { className: 'board__card-badge' }, node.priority));
      }
      if (childCount > 0) {
        meta.appendChild(el('span', { className: 'board__card-children' }, `${childCount} children`));
      }
      if (meta.children.length) card.appendChild(meta);

      // Render inline children list
      if (childCount > 0) {
        card.appendChild(this._renderChildrenList(node.id, 1));
      }

      return card;
    }

    _renderChildrenList(parentId, depth) {
      const maxDepth = 3;
      const children = NM.getChildren(this.store, parentId);
      if (children.length === 0) return document.createDocumentFragment();

      const list = el('div', { className: 'board__card-children-list' });

      for (const child of children) {
        const row = el('div', { className: 'board__card-child' });
        row.appendChild(el('span', { className: 'board__card-child-bullet' }));
        row.appendChild(el('span', { className: 'board__card-child-title' }, child.title || 'Untitled'));
        if (child.status && child.status !== 'none') {
          row.appendChild(el('span', { className: 'board__card-badge' }, child.status));
        }
        list.appendChild(row);

        // Recurse for grandchildren up to max depth
        if (depth < maxDepth) {
          const grandchildren = NM.getChildren(this.store, child.id);
          if (grandchildren.length > 0) {
            list.appendChild(this._renderChildrenList(child.id, depth + 1));
          }
        }
      }

      return list;
    }

    _moveCardToColumn(cardId, newColId, index) {
      if (VM.undoManager) {
        const cmd = new VM.commands.MoveNodeCmd(cardId, newColId, index, this.store);
        VM.undoManager.execute(cmd);
      } else {
        NM.insertAtIndex(this.store, cardId, newColId, index);
      }
    }

    destroy() {
      this.container.innerHTML = '';
    }
  }

  VM.BoardView = BoardView;
})();
