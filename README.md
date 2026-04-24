# BFHL Hierarchy API

A REST API built with **Node.js + Express** that processes hierarchical edge relationships and returns structured tree data, cycle detection, and validation results.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js |
| Framework | Express.js v4 |
| CORS | cors npm package |
| Frontend | HTML + Vanilla JS |

---

## Project Structure

```
bajaj1/
├── index.js          # Express server + all business logic
├── package.json      # Project metadata & dependencies
├── README.md         # This file
└── frontend/
    └── index.html    # Browser-based API tester UI
```

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Start the server

```bash
node index.js
```

### 3. Open in browser

```
http://localhost:4000
```

The API endpoint is available at:

```
POST http://localhost:4000/bfhl
```

---

## API Reference

### `POST /bfhl`

#### Request Body

```json
{
  "data": ["A->B", "A->C", "B->D"]
}
```

#### Response

```json
{
  "user_id": "himav_24042026",
  "email_id": "himav@srmist.edu.in",
  "college_roll_number": "RA2111003010001",
  "hierarchies": [
    {
      "root": "A",
      "tree": { "A": { "B": { "D": {} }, "C": {} } },
      "depth": 3
    }
  ],
  "invalid_entries": [],
  "duplicate_edges": [],
  "summary": {
    "total_trees": 1,
    "total_cycles": 0,
    "largest_tree_root": "A"
  }
}
```

---

## Validation Rules

Each entry in `data` must follow the format `X->Y` where:

- `X` and `Y` are **single uppercase letters** (A–Z)
- `X` and `Y` must be **different** (self-loops like `A->A` are rejected)
- Entries are trimmed of whitespace before validation

### Examples of invalid entries

| Entry | Reason |
|---|---|
| `"hello"` | Not in X->Y format |
| `"1->2"` | Numbers, not letters |
| `"AB->C"` | Multi-character node |
| `"A-B"` | Missing `>` |
| `"A->"` | Missing destination |
| `"A->A"` | Self-loop |
| `""` | Empty string |

---

## Business Logic

### Duplicate Edges
- Only the **first occurrence** of a repeated edge is used
- All duplicates are collected once in `duplicate_edges`

### Multi-Parent Rule
- If a node already has a parent, any later edge pointing to it as a child is **silently ignored**
- First edge wins

### Cycle Detection
- Uses **DFS with a grey-set** (visiting set) to detect back-edges
- Cyclic components return `{ root, tree: {}, has_cycle: true }`
- If no natural root exists (pure cycle), the **lexicographically smallest node** is chosen as root

### Tree Building
- Recursively builds a nested object from the adjacency list
- Leaf nodes map to `{}`

### Depth Calculation
- Depth = number of nodes in the **longest path** from root to a leaf
- Uses memoisation for efficiency
- A single node has depth `1`

### Summary
- `total_trees` — count of non-cyclic tree components
- `total_cycles` — count of cyclic components
- `largest_tree_root` — root of the tree with max depth; ties broken **lexicographically**

---

## Modular Functions

| Function | Purpose |
|---|---|
| `validateEdges(data)` | Validates format, trims whitespace, catches self-loops |
| `deduplicateEdges(validEdges)` | Removes duplicate edges, collects them separately |
| `buildGraph(uniqueEdges)` | Builds adjacency list + parent map, enforces single-parent rule |
| `detectCycle(root, adjacency)` | DFS cycle detection using grey-set |
| `buildTree(node, adjacency)` | Recursive nested-object tree builder |
| `calculateDepth(node, adjacency)` | Memoised longest-path depth counter |
| `findRoots(allNodes, parentMap)` | Finds all nodes with no parent |
| `processHierarchies(uniqueEdges)` | Orchestrates all steps, returns final output |

---

## Sample Test Cases

### Simple Tree

**Input**
```json
{ "data": ["A->B", "A->C", "B->D"] }
```

**Output**
```json
{
  "hierarchies": [
    { "root": "A", "tree": { "A": { "B": { "D": {} }, "C": {} } }, "depth": 3 }
  ],
  "invalid_entries": [],
  "duplicate_edges": [],
  "summary": { "total_trees": 1, "total_cycles": 0, "largest_tree_root": "A" }
}
```

---

### With Duplicates

**Input**
```json
{ "data": ["A->B", "A->B", "A->B"] }
```

**Output**
```json
{
  "hierarchies": [
    { "root": "A", "tree": { "A": { "B": {} } }, "depth": 2 }
  ],
  "invalid_entries": [],
  "duplicate_edges": ["A->B"],
  "summary": { "total_trees": 1, "total_cycles": 0, "largest_tree_root": "A" }
}
```

---

### Cycle

**Input**
```json
{ "data": ["A->B", "B->C", "C->A"] }
```

**Output**
```json
{
  "hierarchies": [
    { "root": "A", "tree": {}, "has_cycle": true }
  ],
  "invalid_entries": [],
  "duplicate_edges": [],
  "summary": { "total_trees": 0, "total_cycles": 1, "largest_tree_root": null }
}
```

---

### Mixed Invalid

**Input**
```json
{ "data": ["A->B", "hello", "1->2", "AB->C", "A->A", "", "A->C"] }
```

**Output**
```json
{
  "hierarchies": [
    { "root": "A", "tree": { "A": { "B": {}, "C": {} } }, "depth": 2 }
  ],
  "invalid_entries": ["hello", "1->2", "AB->C", "A->A", ""],
  "duplicate_edges": [],
  "summary": { "total_trees": 1, "total_cycles": 0, "largest_tree_root": "A" }
}
```

---

## Constraints

- Handles up to **50 nodes**
- Response time well under **3 seconds**
- CORS enabled for all origins

---

## Frontend

Visit `http://localhost:4000` to open the built-in API tester.

- Type or paste a JSON array of edge strings into the textarea
- Click **Send Request**
- View the raw JSON response, tree visualizations, and issue reports across the tabs
