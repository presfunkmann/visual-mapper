(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const STORAGE_KEY = 'visual-mapper-data';

  VM.Persistence = {
    /** Save store data to localStorage */
    save(store) {
      try {
        const json = JSON.stringify(store.serialize());
        localStorage.setItem(STORAGE_KEY, json);
        return true;
      } catch (e) {
        console.warn('Failed to save to localStorage:', e);
        return false;
      }
    },

    /** Load data from localStorage into store */
    load(store) {
      try {
        const json = localStorage.getItem(STORAGE_KEY);
        if (!json) return false;
        const data = JSON.parse(json);
        store.deserialize(data);
        return true;
      } catch (e) {
        console.warn('Failed to load from localStorage:', e);
        return false;
      }
    },

    /** Export store data as a JSON download */
    exportJSON(store, filename) {
      filename = filename || 'visual-mapper-export.json';
      const json = JSON.stringify(store.serialize(), null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    },

    /** Import JSON from a File object */
    importJSON(store, file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const data = JSON.parse(reader.result);
            store.deserialize(data);
            resolve(true);
          } catch (e) {
            reject(e);
          }
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
      });
    },

    /** Export as markdown outline */
    exportMarkdown(store, filename) {
      filename = filename || 'visual-mapper-export.md';
      const NM = VM.NodeModel;
      const lines = [];

      const walk = (parentId, depth) => {
        const children = NM.getChildren(store, parentId);
        for (const child of children) {
          const indent = '  '.repeat(depth);
          const bullet = depth === 0 ? '#'.repeat(Math.min(depth + 1, 6)) + ' ' : indent + '- ';
          lines.push(bullet + (child.title || 'Untitled'));
          if (child.description) {
            lines.push(indent + '  ' + child.description);
          }
          walk(child.id, depth + 1);
        }
      };

      // Root nodes as headings
      const roots = NM.getRootNodes(store);
      for (const root of roots) {
        lines.push('# ' + (root.title || 'Untitled'));
        if (root.description) lines.push(root.description);
        lines.push('');
        walk(root.id, 1);
        lines.push('');
      }

      const text = lines.join('\n');
      const blob = new Blob([text], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    },

    /** Import from markdown — basic parser: lines starting with # or - */
    importMarkdown(store, file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const text = reader.result;
            const lines = text.split('\n');
            const { uuid, now } = VM.util;
            const nodes = [];
            const stack = []; // {id, depth}

            for (const line of lines) {
              const trimmed = line.trimEnd();
              if (!trimmed) continue;

              let title, depth;

              // Heading: # Title
              const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
              if (headingMatch) {
                depth = headingMatch[1].length - 1;
                title = headingMatch[2];
              } else {
                // Bullet: "  - Title" — count leading spaces
                const bulletMatch = trimmed.match(/^(\s*)[-*+]\s+(.*)$/);
                if (bulletMatch) {
                  depth = Math.floor(bulletMatch[1].length / 2) + 1;
                  title = bulletMatch[2];
                } else {
                  continue; // skip non-matching lines
                }
              }

              // Find parent
              while (stack.length > 0 && stack[stack.length - 1].depth >= depth) {
                stack.pop();
              }
              const parentId = stack.length > 0 ? stack[stack.length - 1].id : null;

              const id = uuid();
              nodes.push({
                id,
                title,
                parentId,
                order: nodes.filter(n => n.parentId === parentId).length,
              });
              stack.push({ id, depth });
            }

            store.batch(() => {
              store.nodes.clear();
              for (const n of nodes) {
                store.addNode(n);
              }
            });
            resolve(true);
          } catch (e) {
            reject(e);
          }
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
      });
    },

    /** File System Access API — Open */
    async openFile(store) {
      if (!window.showOpenFilePicker) {
        // Fallback: use hidden file input
        return this._openFileFallback(store);
      }
      try {
        const [handle] = await window.showOpenFilePicker({
          types: [
            { description: 'JSON files', accept: { 'application/json': ['.json'] } },
            { description: 'Markdown files', accept: { 'text/markdown': ['.md'] } },
          ],
        });
        const file = await handle.getFile();
        if (file.name.endsWith('.md')) {
          return this.importMarkdown(store, file);
        }
        return this.importJSON(store, file);
      } catch (e) {
        if (e.name !== 'AbortError') console.warn('Open failed:', e);
      }
    },

    /** File System Access API — Save As */
    async saveAs(store) {
      if (!window.showSaveFilePicker) {
        // Fallback
        return this.exportJSON(store);
      }
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: 'visual-mapper-export.json',
          types: [
            { description: 'JSON', accept: { 'application/json': ['.json'] } },
          ],
        });
        const writable = await handle.createWritable();
        const json = JSON.stringify(store.serialize(), null, 2);
        await writable.write(json);
        await writable.close();
      } catch (e) {
        if (e.name !== 'AbortError') console.warn('Save failed:', e);
      }
    },

    /** Hidden file input fallback */
    _openFileFallback(store) {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.md';
        input.addEventListener('change', async () => {
          const file = input.files[0];
          if (!file) return resolve(false);
          if (file.name.endsWith('.md')) {
            resolve(await this.importMarkdown(store, file));
          } else {
            resolve(await this.importJSON(store, file));
          }
        });
        input.click();
      });
    },

    /** Create a debounced auto-save wired to store changes */
    createAutoSave(store, ms) {
      ms = ms || 500;
      const debouncedSave = VM.util.debounce(() => {
        this.save(store);
      }, ms);
      store.addEventListener('change', debouncedSave);
      return debouncedSave;
    }
  };
})();
