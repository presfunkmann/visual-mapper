(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const { clone } = VM.util;
  const NM = VM.NodeModel;

  /**
   * Command pattern undo/redo manager.
   * Each command has execute() and undo() methods.
   */
  class UndoManager extends EventTarget {
    constructor(store) {
      super();
      this.store = store;
      this.undoStack = [];
      this.redoStack = [];
      this.maxHistory = 100;
    }

    execute(command) {
      command.execute(this.store);
      this.undoStack.push(command);
      this.redoStack = [];
      if (this.undoStack.length > this.maxHistory) {
        this.undoStack.shift();
      }
      this._emit();
    }

    undo() {
      if (!this.canUndo()) return;
      const cmd = this.undoStack.pop();
      cmd.undo(this.store);
      this.redoStack.push(cmd);
      this._emit();
    }

    redo() {
      if (!this.canRedo()) return;
      const cmd = this.redoStack.pop();
      cmd.execute(this.store);
      this.undoStack.push(cmd);
      this._emit();
    }

    canUndo() { return this.undoStack.length > 0; }
    canRedo() { return this.redoStack.length > 0; }

    _emit() {
      this.dispatchEvent(new CustomEvent('change'));
    }
  }

  /** Add a node */
  class AddNodeCmd {
    constructor(nodeData) {
      this.nodeData = clone(nodeData);
    }
    execute(store) {
      store.addNode(this.nodeData);
    }
    undo(store) {
      store.deleteNode(this.nodeData.id);
    }
  }

  /** Update fields on a node */
  class UpdateNodeCmd {
    constructor(nodeId, newFields) {
      this.nodeId = nodeId;
      this.newFields = clone(newFields);
      this.oldFields = null;
    }
    execute(store) {
      const node = store.getNode(this.nodeId);
      if (!node) return;
      // Capture old values for the fields we're changing
      if (!this.oldFields) {
        this.oldFields = {};
        for (const key of Object.keys(this.newFields)) {
          this.oldFields[key] = clone(node[key] !== undefined ? node[key] : null);
        }
      }
      store.updateNode(this.nodeId, this.newFields);
    }
    undo(store) {
      if (this.oldFields) {
        store.updateNode(this.nodeId, this.oldFields);
      }
    }
  }

  /** Delete a node and its entire subtree */
  class DeleteNodeCmd {
    constructor(nodeId, store) {
      // Capture the node + all descendants for undo
      this.nodeId = nodeId;
      const node = store.getNode(nodeId);
      this.snapshot = node ? [clone(node)] : [];
      const descendants = NM.getDescendants(store, nodeId);
      for (const d of descendants) {
        this.snapshot.push(clone(d));
      }
    }
    execute(store) {
      // Delete descendants first (deepest first)
      for (let i = this.snapshot.length - 1; i >= 0; i--) {
        store.deleteNode(this.snapshot[i].id);
      }
    }
    undo(store) {
      // Re-add in order (parent before children)
      store.batch(() => {
        for (const nodeData of this.snapshot) {
          store.addNode(nodeData);
        }
      });
    }
  }

  /** Move a node (change parent and/or order) */
  class MoveNodeCmd {
    constructor(nodeId, newParentId, newOrder, store) {
      this.nodeId = nodeId;
      this.newParentId = newParentId;
      this.newOrder = newOrder;
      const node = store.getNode(nodeId);
      this.oldParentId = node ? node.parentId : null;
      this.oldOrder = node ? node.order : 0;
    }
    execute(store) {
      NM.insertAtIndex(store, this.nodeId, this.newParentId, this.newOrder);
    }
    undo(store) {
      NM.insertAtIndex(store, this.nodeId, this.oldParentId, this.oldOrder);
    }
  }

  /** Batch multiple commands as one undo step */
  class BatchCmd {
    constructor(commands) {
      this.commands = commands;
    }
    execute(store) {
      store.batch(() => {
        for (const cmd of this.commands) {
          cmd.execute(store);
        }
      });
    }
    undo(store) {
      store.batch(() => {
        for (let i = this.commands.length - 1; i >= 0; i--) {
          this.commands[i].undo(store);
        }
      });
    }
  }

  VM.UndoManager = UndoManager;
  VM.commands = { AddNodeCmd, UpdateNodeCmd, DeleteNodeCmd, MoveNodeCmd, BatchCmd };
})();
