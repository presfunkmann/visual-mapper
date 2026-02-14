(function () {
  'use strict';

  const VM = window.VM = window.VM || {};

  VM.util = {
    /** Generate a UUID v4 */
    uuid() {
      if (crypto.randomUUID) return crypto.randomUUID();
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
    },

    /** ISO timestamp */
    now() {
      return new Date().toISOString();
    },

    /** Create a DOM element with attributes and children */
    el(tag, attrs, ...children) {
      const elem = document.createElement(tag);
      if (attrs) {
        for (const [key, val] of Object.entries(attrs)) {
          if (key === 'className') {
            elem.className = val;
          } else if (key === 'style' && typeof val === 'object') {
            Object.assign(elem.style, val);
          } else if (key.startsWith('on') && typeof val === 'function') {
            elem.addEventListener(key.slice(2).toLowerCase(), val);
          } else if (key === 'dataset') {
            Object.assign(elem.dataset, val);
          } else {
            elem.setAttribute(key, val);
          }
        }
      }
      for (const child of children) {
        if (child == null) continue;
        if (typeof child === 'string') {
          elem.appendChild(document.createTextNode(child));
        } else {
          elem.appendChild(child);
        }
      }
      return elem;
    },

    /** Debounce a function */
    debounce(fn, ms) {
      let timer;
      return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), ms);
      };
    },

    /** Deep clone plain objects/arrays */
    clone(obj) {
      return JSON.parse(JSON.stringify(obj));
    }
  };
})();
