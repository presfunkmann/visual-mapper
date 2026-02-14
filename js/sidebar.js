(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const { el } = VM.util;

  const STATUSES = [
    { value: 'none', label: 'None' },
    { value: 'todo', label: 'To Do' },
    { value: 'in-progress', label: 'In Progress' },
    { value: 'done', label: 'Done' },
  ];

  const PRIORITIES = [
    { value: 'none', label: 'None' },
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
  ];

  const COLORS = [
    null, '#ef4444', '#f59e0b', '#22c55e', '#3b82f6',
    '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16',
  ];

  class Sidebar {
    constructor(container, store) {
      this.container = container;
      this.store = store;
      this.selectedId = null;

      store.addEventListener('change', (e) => {
        if (this.selectedId) {
          // Skip re-render if user is actively editing inside the sidebar
          if (this.container.contains(document.activeElement)) return;
          const node = store.getNode(this.selectedId);
          if (node) this.render(node);
          else this.renderEmpty();
        }
      });
    }

    select(nodeId) {
      this.selectedId = nodeId;
      const node = this.store.getNode(nodeId);
      if (node) this.render(node);
      else this.renderEmpty();
    }

    deselect() {
      this.selectedId = null;
      this.renderEmpty();
    }

    renderEmpty() {
      this.container.innerHTML = '';
      this.container.appendChild(
        el('div', { style: { padding: '24px', color: 'var(--text-tertiary)', fontSize: '13px', textAlign: 'center' } },
          'Select a node to see its details')
      );
    }

    render(node) {
      this.container.innerHTML = '';

      const wrapper = el('div', { style: { padding: '16px' } });

      // Header
      wrapper.appendChild(el('div', {
        style: { fontSize: '11px', color: 'var(--text-tertiary)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }
      }, 'Node Details'));

      // Title
      wrapper.appendChild(this._field('Title', () => {
        const input = el('input', {
          className: 'form-input',
          type: 'text',
          value: node.title,
          onInput: (e) => this._update(node.id, { title: e.target.value }),
        });
        return input;
      }));

      // Description
      wrapper.appendChild(this._field('Notes', () => {
        const textarea = el('textarea', {
          className: 'form-input form-textarea',
          rows: '4',
          onInput: (e) => this._update(node.id, { description: e.target.value }),
        });
        textarea.value = node.description || '';
        return textarea;
      }));

      // Status
      wrapper.appendChild(this._field('Status', () => {
        const select = el('select', {
          className: 'form-select',
          onChange: (e) => this._update(node.id, { status: e.target.value }),
        });
        for (const s of STATUSES) {
          const opt = el('option', { value: s.value }, s.label);
          if (s.value === node.status) opt.selected = true;
          select.appendChild(opt);
        }
        return select;
      }));

      // Priority
      wrapper.appendChild(this._field('Priority', () => {
        const select = el('select', {
          className: 'form-select',
          onChange: (e) => this._update(node.id, { priority: e.target.value }),
        });
        for (const p of PRIORITIES) {
          const opt = el('option', { value: p.value }, p.label);
          if (p.value === node.priority) opt.selected = true;
          select.appendChild(opt);
        }
        return select;
      }));

      // Color
      wrapper.appendChild(this._field('Color', () => {
        const picker = el('div', { className: 'color-picker' });
        for (const color of COLORS) {
          const swatch = el('button', {
            className: 'color-picker__swatch' + (node.color === color ? ' color-picker__swatch--selected' : ''),
            style: { backgroundColor: color || 'var(--bg-tertiary)' },
            title: color || 'None',
            onClick: () => this._update(node.id, { color }),
          });
          if (!color) swatch.textContent = '\u00D7';
          picker.appendChild(swatch);
        }
        return picker;
      }));

      // Tags
      wrapper.appendChild(this._field('Tags', () => {
        const tagContainer = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } });

        // Existing tags
        const tagList = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } });
        for (const tag of (node.tags || [])) {
          tagList.appendChild(el('span', { className: 'tag' },
            tag,
            el('button', {
              className: 'tag__remove',
              onClick: () => {
                const newTags = (node.tags || []).filter(t => t !== tag);
                this._update(node.id, { tags: newTags });
              }
            }, '\u00D7')
          ));
        }
        tagContainer.appendChild(tagList);

        // Add tag input
        const addRow = el('div', { style: { display: 'flex', gap: '4px' } });
        const tagInput = el('input', {
          className: 'form-input',
          type: 'text',
          placeholder: 'Add tag...',
          style: { flex: '1' },
          onKeydown: (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const val = tagInput.value.trim();
              if (val && !(node.tags || []).includes(val)) {
                this._update(node.id, { tags: [...(node.tags || []), val] });
              }
              tagInput.value = '';
            }
          },
        });
        addRow.appendChild(tagInput);
        tagContainer.appendChild(addRow);

        return tagContainer;
      }));

      // Connections (list)
      if (node.connections && node.connections.length > 0) {
        wrapper.appendChild(this._field('Connections', () => {
          const list = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } });
          for (const connId of node.connections) {
            const connNode = this.store.getNode(connId);
            if (connNode) {
              list.appendChild(el('div', {
                style: { fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', padding: '2px 0' },
                onClick: () => this.select(connId),
              }, connNode.title || 'Untitled'));
            }
          }
          return list;
        }));
      }

      // Metadata
      wrapper.appendChild(el('div', {
        style: { marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-light)', fontSize: '11px', color: 'var(--text-tertiary)' }
      },
        el('div', {}, 'Created: ' + new Date(node.createdAt).toLocaleString()),
        el('div', { style: { marginTop: '2px' } }, 'Updated: ' + new Date(node.updatedAt).toLocaleString())
      ));

      // Delete button
      const deleteBtn = el('button', {
        className: 'btn btn--danger btn--sm',
        style: { marginTop: '12px', width: '100%' },
        onClick: () => {
          if (confirm('Delete this node and all its children?')) {
            this.container.dispatchEvent(new CustomEvent('node-delete', {
              bubbles: true,
              detail: { nodeId: node.id }
            }));
          }
        }
      }, 'Delete Node');
      wrapper.appendChild(deleteBtn);

      this.container.appendChild(wrapper);
    }

    _field(label, renderContent) {
      const group = el('div', { className: 'form-group' });
      group.appendChild(el('label', { className: 'form-label' }, label));
      group.appendChild(renderContent());
      return group;
    }

    _update(nodeId, updates) {
      // Dispatch through undo manager if available
      if (VM.undoManager) {
        const cmd = new VM.commands.UpdateNodeCmd(nodeId, updates);
        VM.undoManager.execute(cmd);
      } else {
        this.store.updateNode(nodeId, updates);
      }
    }

    destroy() {
      this.container.innerHTML = '';
    }
  }

  VM.Sidebar = Sidebar;
})();
