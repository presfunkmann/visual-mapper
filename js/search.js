(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const NM = VM.NodeModel;

  class Search {
    constructor(inputEl, store, outliner) {
      this.input = inputEl;
      this.store = store;
      this.outliner = outliner;
      this.query = '';
      this.matchIds = new Set();

      if (!this.input) return;

      this.input.addEventListener('input', () => {
        this.query = this.input.value.trim().toLowerCase();
        this._performSearch();
      });

      this.input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          this.input.value = '';
          this.query = '';
          this._performSearch();
          this.input.blur();
        }
        if (e.key === 'Enter' && this.matchIds.size > 0) {
          // Focus the first match
          const firstId = this.matchIds.values().next().value;
          if (firstId) {
            this.outliner.selectNode(firstId);
          }
        }
      });
    }

    _performSearch() {
      this.matchIds.clear();

      if (!this.query) {
        this._clearHighlights();
        this.outliner.render();
        return;
      }

      // Parse filter prefixes: "status:todo", "tag:frontend", "priority:high"
      let filterFn = null;
      const statusMatch = this.query.match(/^status:(\S+)$/);
      const tagMatch = this.query.match(/^tag:(\S+)$/);
      const priorityMatch = this.query.match(/^priority:(\S+)$/);

      if (statusMatch) {
        const s = statusMatch[1];
        filterFn = (node) => node.status && node.status.toLowerCase() === s;
      } else if (tagMatch) {
        const t = tagMatch[1];
        filterFn = (node) => node.tags && node.tags.some(tag => tag.toLowerCase() === t);
      } else if (priorityMatch) {
        const p = priorityMatch[1];
        filterFn = (node) => node.priority && node.priority.toLowerCase() === p;
      }

      // Find matching nodes
      for (const node of this.store.nodes.values()) {
        const matches = filterFn
          ? filterFn(node)
          : (
            node.title.toLowerCase().includes(this.query) ||
            (node.description && node.description.toLowerCase().includes(this.query)) ||
            (node.tags && node.tags.some(t => t.toLowerCase().includes(this.query)))
          );
        if (matches) {
          this.matchIds.add(node.id);
          // Expand ancestors so match is visible
          const ancestors = NM.getAncestors(this.store, node.id);
          for (const anc of ancestors) {
            if (anc.collapsed) {
              this.store.updateNode(anc.id, { collapsed: false });
            }
          }
        }
      }

      // Re-render and highlight
      this.outliner.render();
      this._applyHighlights();
    }

    _applyHighlights() {
      const container = this.outliner.container;
      // Dim non-matching nodes
      const allRows = container.querySelectorAll('.outliner__node');
      for (const nodeEl of allRows) {
        const id = nodeEl.dataset.id;
        const row = nodeEl.querySelector('.outliner__row');
        if (row) {
          if (this.matchIds.has(id)) {
            row.style.opacity = '';
            row.style.background = '';
          } else {
            row.style.opacity = '0.35';
          }
        }
      }
    }

    _clearHighlights() {
      const container = this.outliner.container;
      const allRows = container.querySelectorAll('.outliner__row');
      for (const row of allRows) {
        row.style.opacity = '';
      }
    }

    getMatchCount() {
      return this.matchIds.size;
    }
  }

  VM.Search = Search;
})();
