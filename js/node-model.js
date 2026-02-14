(function () {
  'use strict';

  const VM = window.VM = window.VM || {};

  /**
   * Tree traversal helpers that operate on a Store instance.
   */
  VM.NodeModel = {
    /** Get direct children of a node, sorted by order */
    getChildren(store, parentId) {
      const children = [];
      for (const node of store.nodes.values()) {
        if (node.parentId === parentId) {
          children.push(node);
        }
      }
      children.sort((a, b) => a.order - b.order);
      return children;
    },

    /** Get root nodes (parentId === null) */
    getRootNodes(store) {
      return this.getChildren(store, null);
    },

    /** Get all ancestors from node up to root */
    getAncestors(store, nodeId) {
      const ancestors = [];
      let current = store.getNode(nodeId);
      while (current && current.parentId) {
        current = store.getNode(current.parentId);
        if (current) ancestors.push(current);
      }
      return ancestors;
    },

    /** Get depth of a node (root = 0) */
    getDepth(store, nodeId) {
      return this.getAncestors(store, nodeId).length;
    },

    /** Get all descendants (recursive) */
    getDescendants(store, nodeId) {
      const result = [];
      const stack = this.getChildren(store, nodeId).slice();
      while (stack.length) {
        const node = stack.pop();
        result.push(node);
        const children = this.getChildren(store, node.id);
        for (let i = children.length - 1; i >= 0; i--) {
          stack.push(children[i]);
        }
      }
      return result;
    },

    /** Check if nodeId has any children */
    hasChildren(store, nodeId) {
      for (const node of store.nodes.values()) {
        if (node.parentId === nodeId) return true;
      }
      return false;
    },

    /** Get next order value for children of parentId */
    getNextOrder(store, parentId) {
      const children = this.getChildren(store, parentId);
      if (children.length === 0) return 0;
      return children[children.length - 1].order + 1;
    },

    /** Reorder siblings: normalize order values 0, 1, 2, ... */
    reorderSiblings(store, parentId) {
      const children = this.getChildren(store, parentId);
      children.forEach((child, i) => {
        if (child.order !== i) {
          store.updateNode(child.id, { order: i });
        }
      });
    },

    /** Insert a node at a specific index among its siblings */
    insertAtIndex(store, nodeId, parentId, index) {
      const node = store.getNode(nodeId);
      if (!node) return;

      // Get current siblings (excluding the node being moved)
      const siblings = this.getChildren(store, parentId).filter(n => n.id !== nodeId);

      // Update parent
      store.updateNode(nodeId, { parentId });

      // Insert at position
      siblings.splice(index, 0, node);

      // Renumber
      siblings.forEach((s, i) => {
        if (s.order !== i) {
          store.updateNode(s.id, { order: i });
        }
      });
    },

    /** Get previous sibling */
    getPreviousSibling(store, nodeId) {
      const node = store.getNode(nodeId);
      if (!node) return null;
      const siblings = this.getChildren(store, node.parentId);
      const idx = siblings.findIndex(s => s.id === nodeId);
      return idx > 0 ? siblings[idx - 1] : null;
    },

    /** Get next sibling */
    getNextSibling(store, nodeId) {
      const node = store.getNode(nodeId);
      if (!node) return null;
      const siblings = this.getChildren(store, node.parentId);
      const idx = siblings.findIndex(s => s.id === nodeId);
      return idx < siblings.length - 1 ? siblings[idx + 1] : null;
    },

    /** Get the visible node above in the tree (respecting collapsed) */
    getVisiblePrev(store, nodeId) {
      const flat = this.getFlatVisible(store);
      const idx = flat.findIndex(n => n.id === nodeId);
      return idx > 0 ? flat[idx - 1] : null;
    },

    /** Get the visible node below in the tree (respecting collapsed) */
    getVisibleNext(store, nodeId) {
      const flat = this.getFlatVisible(store);
      const idx = flat.findIndex(n => n.id === nodeId);
      return idx < flat.length - 1 ? flat[idx + 1] : null;
    },

    /** Get a flat list of all visible nodes (collapsed children excluded) */
    getFlatVisible(store) {
      const result = [];
      const walk = (parentId) => {
        const children = this.getChildren(store, parentId);
        for (const child of children) {
          result.push(child);
          if (!child.collapsed) {
            walk(child.id);
          }
        }
      };
      walk(null);
      return result;
    },

    /** Get sibling index */
    getSiblingIndex(store, nodeId) {
      const node = store.getNode(nodeId);
      if (!node) return -1;
      const siblings = this.getChildren(store, node.parentId);
      return siblings.findIndex(s => s.id === nodeId);
    }
  };
})();
