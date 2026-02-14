# Visual Mapper: Hierarchical Workspace Tool

## Summary

A local web app for visually organizing ideas, projects, and tasks into a nested hierarchy. Think: an outliner that you can also view as a spatial canvas. No dependencies on external services. Data saves locally.

## Core Concept

Everything is a **node**. Nodes can contain other nodes. That's it. The user decides what the levels mean — areas, projects, sub-projects, tasks, people, whatever. The tool just provides the visual workspace for arranging and nesting them.

## What It Should Do

### Nodes

- Create nodes with a title and optional description
- Nest nodes inside other nodes (unlimited depth)
- Drag and drop to rearrange or reparent nodes
- Inline edit title by clicking on it
- Expand/collapse node to show/hide children
- Optional fields per node:
  - Status (customizable labels, e.g., "open", "in progress", "done")
  - Priority (numeric or label-based)
  - Color/tag (user-assigned, for visual grouping)
  - Notes (freeform text, hidden until node is selected)

### Views

**1. Outliner View (default)**
- Collapsible tree, like a file explorer or Workflowy
- Indent to show hierarchy
- Drag to rearrange within or across levels
- Keyboard-driven: arrow keys to navigate, Tab/Shift-Tab to indent/outdent, Enter to create sibling, Shift-Enter to create child
- Inline editing — click or press Enter on a node to edit its title

**2. Board View**
- Select any node and view its children as columns or cards
- Useful for seeing one level of the hierarchy spread out
- Drag cards between columns to reparent

**3. Canvas View (nice-to-have for v1, but design for it)**
- Spatial freeform layout — nodes as boxes on an infinite canvas
- Zoom and pan
- Draw connection lines between any two nodes (dependencies, relationships)
- Auto-layout option (tree, force-directed)

### Connections

- Draw directional links between any two nodes (not just parent-child)
- Links have an optional label (e.g., "blocks", "related to", "depends on")
- Visible as arrows in canvas view, as a list in outliner view

### Data

- All data stored in a single local JSON file
- Auto-save on every change
- Manual export/import (JSON)
- Optional: export as markdown outline
- Optional: import from markdown outline (indented lists become hierarchy)
- No server required for basic use — just open the HTML file

## Technical Requirements

- **Single-page web app**: HTML + CSS + JS
- **No build step**: Should work by opening `index.html` in a browser, OR via `python -m http.server` for save functionality
- **No external dependencies at runtime** (CDN libraries okay for development, but bundle them)
- **Responsive**: works on laptop screens (1280px+). Mobile not required.
- **Fast**: should handle 500+ nodes without lag

## UI/UX

- Clean, minimal interface. No clutter.
- Dark mode support (toggle or follow system preference)
- Sidebar for node detail/editing when a node is selected
- Top bar: view switcher (Outliner / Board / Canvas), search, filter by tag/status
- Search: filter nodes by title text, highlight matches in the tree
- Undo/redo (Cmd+Z / Cmd+Shift+Z)

## Keyboard Shortcuts (Outliner View)

| Key | Action |
|-----|--------|
| Up/Down | Navigate between nodes |
| Left/Right | Collapse/expand |
| Tab | Indent (make child of above sibling) |
| Shift+Tab | Outdent (move up one level) |
| Enter | Create new sibling below |
| Shift+Enter | Create new child |
| Backspace | Delete empty node |
| Cmd+Z | Undo |
| Cmd+Shift+Z | Redo |
| / | Search |

## Data Schema

```json
{
  "version": 1,
  "nodes": [
    {
      "id": "uuid",
      "title": "string",
      "description": "string (optional)",
      "parent": "uuid | null",
      "order": 0,
      "status": "string (optional)",
      "priority": "number (optional)",
      "color": "string (optional)",
      "tags": ["string"],
      "collapsed": false,
      "position": { "x": 0, "y": 0 },
      "created": "ISO timestamp",
      "updated": "ISO timestamp"
    }
  ],
  "connections": [
    {
      "id": "uuid",
      "from": "node uuid",
      "to": "node uuid",
      "label": "string (optional)"
    }
  ],
  "settings": {
    "statuses": ["open", "in progress", "done"],
    "theme": "light | dark"
  }
}
```

## What Success Looks Like

A user opens the app, creates a few top-level nodes (life areas, projects, whatever), nests items underneath them, drags things around to reorganize, and closes the browser. When they reopen, everything is exactly where they left it. The whole interaction feels like dragging sticky notes on a whiteboard, but with the structure of an outliner.
