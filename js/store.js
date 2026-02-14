(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const { uuid, now, clone } = VM.util;

  /**
   * Central data store. Holds all nodes in a flat Map.
   * Extends EventTarget to emit 'change' events.
   *
   * Node shape:
   * {
   *   id: string,
   *   title: string,
   *   description: string,
   *   parentId: string | null,
   *   order: number,
   *   collapsed: boolean,
   *   status: string,        // 'none' | 'todo' | 'in-progress' | 'done'
   *   priority: string,      // 'none' | 'low' | 'medium' | 'high'
   *   color: string | null,
   *   tags: string[],
   *   connections: string[], // IDs of connected nodes
   *   canvasX: number | null,
   *   canvasY: number | null,
   *   createdAt: string,
   *   updatedAt: string,
   * }
   */
  class Store extends EventTarget {
    constructor() {
      super();
      this.nodes = new Map();
      this._silent = false;
    }

    /** Create a default node object */
    createNodeData(overrides = {}) {
      const ts = now();
      return {
        id: overrides.id || uuid(),
        title: '',
        description: '',
        parentId: null,
        order: 0,
        collapsed: false,
        status: 'none',
        priority: 'none',
        color: null,
        tags: [],
        connections: [],
        canvasX: null,
        canvasY: null,
        createdAt: ts,
        updatedAt: ts,
        ...overrides,
      };
    }

    /** Add a node to the store */
    addNode(data) {
      const node = this.createNodeData(data);
      this.nodes.set(node.id, node);
      this._emit('add', { node });
      return node;
    }

    /** Update fields on a node */
    updateNode(id, updates) {
      const node = this.nodes.get(id);
      if (!node) return null;
      Object.assign(node, updates, { updatedAt: now() });
      this._emit('update', { node, updates });
      return node;
    }

    /** Delete a node (does NOT remove children — caller should handle) */
    deleteNode(id) {
      const node = this.nodes.get(id);
      if (!node) return null;
      this.nodes.delete(id);
      // Remove connections referencing this node
      for (const n of this.nodes.values()) {
        const idx = n.connections.indexOf(id);
        if (idx !== -1) n.connections.splice(idx, 1);
      }
      this._emit('delete', { node });
      return node;
    }

    /** Get a single node by ID */
    getNode(id) {
      return this.nodes.get(id) || null;
    }

    /** Get all nodes as array */
    getAllNodes() {
      return Array.from(this.nodes.values());
    }

    /** Serialize to plain object for JSON */
    serialize() {
      return {
        version: 1,
        nodes: Array.from(this.nodes.values()).map(n => clone(n)),
      };
    }

    /** Load from serialized data, replacing everything */
    deserialize(data) {
      this.nodes.clear();
      const nodes = data.nodes || [];
      for (const n of nodes) {
        // Ensure all expected fields exist
        const node = this.createNodeData(n);
        this.nodes.set(node.id, node);
      }
      this._emit('load', {});
    }

    /** Clear all nodes */
    clear() {
      this.nodes.clear();
      this._emit('load', {});
    }

    /** Suppress events during batch operations */
    batch(fn) {
      this._silent = true;
      try {
        fn();
      } finally {
        this._silent = false;
        this._emit('load', {});
      }
    }

    _emit(action, detail) {
      if (this._silent) return;
      this.dispatchEvent(new CustomEvent('change', { detail: { action, ...detail } }));
    }
  }

  VM.Store = Store;
})();
