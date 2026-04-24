/**
 * BFHL Hierarchical Relationship REST API
 * POST /bfhl — processes edge lists and returns tree structures with metadata
 */

const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 4000;

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "frontend")));

// ─── Constants ────────────────────────────────────────────────────────────────
const USER_ID = "himav_24042026";
const EMAIL_ID = "himav@srmist.edu.in";
const COLLEGE_ROLL_NUMBER = "RA2111003010001";

// Regex: exactly "X->Y" where X and Y are single uppercase letters, X ≠ Y
const EDGE_REGEX = /^([A-Z])->([A-Z])$/;

// ─── 1. validateEdges ──────────────────────────────────────────────────────────
/**
 * Splits raw data array into valid edges and invalid entries.
 * Rules:
 *   - Trim whitespace first
 *   - Must match X->Y (single uppercase letters)
 *   - Self-loops (A->A) are invalid
 *   - Returns { validEdges: string[], invalidEntries: string[] }
 */
function validateEdges(data) {
  const validEdges = [];
  const invalidEntries = [];

  for (const raw of data) {
    // Trim surrounding whitespace
    const entry = typeof raw === "string" ? raw.trim() : String(raw).trim();

    // Empty string check
    if (entry === "") {
      invalidEntries.push(raw);
      continue;
    }

    const match = entry.match(EDGE_REGEX);

    if (!match) {
      // Does not match the required format
      invalidEntries.push(entry);
      continue;
    }

    const [, src, dest] = match;

    // Self-loop check
    if (src === dest) {
      invalidEntries.push(entry);
      continue;
    }

    validEdges.push(entry);
  }

  return { validEdges, invalidEntries };
}

// ─── 2. Deduplicate edges ──────────────────────────────────────────────────────
/**
 * Removes duplicate edges, keeping only the first occurrence.
 * Duplicates (any edge seen more than once) are stored once in duplicateEdges.
 * Returns { uniqueEdges: string[], duplicateEdges: string[] }
 */
function deduplicateEdges(validEdges) {
  const seen = new Set();
  const duplicatesSet = new Set();
  const uniqueEdges = [];

  for (const edge of validEdges) {
    if (seen.has(edge)) {
      // Record it as a duplicate (only once per repeated edge)
      duplicatesSet.add(edge);
    } else {
      seen.add(edge);
      uniqueEdges.push(edge);
    }
  }

  return { uniqueEdges, duplicateEdges: Array.from(duplicatesSet) };
}

// ─── 3. buildGraph ────────────────────────────────────────────────────────────
/**
 * Builds an adjacency list (parent → children[]) from valid unique edges.
 * Multi-parent rule: if a node already has a parent, later edges assigning
 * it a different parent are silently ignored.
 * Returns:
 *   adjacency: Map<string, string[]>  — parent → [children]
 *   parentMap: Map<string, string>    — child → first parent
 *   allNodes:  Set<string>
 */
function buildGraph(uniqueEdges) {
  const adjacency = new Map(); // node → children[]
  const parentMap = new Map(); // child → parent (first occurrence wins)
  const allNodes = new Set();

  for (const edge of uniqueEdges) {
    const [src, dest] = edge.split("->"); // safe since edges are pre-validated

    allNodes.add(src);
    allNodes.add(dest);

    // Multi-parent rule: only allow an edge if dest has no parent yet
    if (parentMap.has(dest)) {
      // Silently ignore — dest already has a parent
      continue;
    }

    parentMap.set(dest, src);

    if (!adjacency.has(src)) adjacency.set(src, []);
    adjacency.get(src).push(dest);
  }

  return { adjacency, parentMap, allNodes };
}

// ─── 4. detectCycle ───────────────────────────────────────────────────────────
/**
 * DFS-based cycle detection on a single tree rooted at `root`.
 * Uses a "visiting" (grey) set to detect back-edges.
 * Returns true if a cycle is found, false otherwise.
 */
function detectCycle(root, adjacency) {
  const visited = new Set();    // fully processed (black)
  const visiting = new Set();   // currently in DFS stack (grey)

  function dfs(node) {
    if (visiting.has(node)) return true;  // back-edge → cycle
    if (visited.has(node)) return false;  // already safe

    visiting.add(node);

    const children = adjacency.get(node) || [];
    for (const child of children) {
      if (dfs(child)) return true;
    }

    visiting.delete(node);
    visited.add(node);
    return false;
  }

  return dfs(root);
}

// ─── 5. buildTree ────────────────────────────────────────────────────────────
/**
 * Recursively builds a nested object tree from the adjacency list.
 * Leaf nodes map to {}.
 * Example:  A → { B: { D: {} }, C: {} }
 */
function buildTree(node, adjacency, visited = new Set()) {
  if (visited.has(node)) return {}; // safety guard against unexpected cycles
  visited.add(node);

  const children = adjacency.get(node) || [];
  const subtree = {};

  for (const child of children) {
    subtree[child] = buildTree(child, adjacency, new Set(visited));
  }

  return subtree;
}

// ─── 6. calculateDepth ───────────────────────────────────────────────────────
/**
 * Returns the depth (number of nodes in the longest path) of the tree
 * rooted at `node`.
 * A single node with no children has depth 1.
 */
function calculateDepth(node, adjacency, memo = new Map()) {
  if (memo.has(node)) return memo.get(node);

  const children = adjacency.get(node) || [];
  if (children.length === 0) {
    memo.set(node, 1);
    return 1;
  }

  let maxChildDepth = 0;
  for (const child of children) {
    const d = calculateDepth(child, adjacency, memo);
    if (d > maxChildDepth) maxChildDepth = d;
  }

  const depth = 1 + maxChildDepth;
  memo.set(node, depth);
  return depth;
}

// ─── 7. findRoots ────────────────────────────────────────────────────────────
/**
 * A root is any node that never appears as a child in the parentMap.
 * Returns sorted array of root nodes (lexicographic).
 */
function findRoots(allNodes, parentMap) {
  const roots = [];
  for (const node of allNodes) {
    if (!parentMap.has(node)) {
      roots.push(node);
    }
  }
  return roots.sort(); // lexicographic order
}

// ─── 8. processHierarchies ───────────────────────────────────────────────────
/**
 * Master function that orchestrates graph building, cycle detection,
 * tree construction, and depth calculation for every root.
 * Returns { hierarchies, summary }
 */
function processHierarchies(uniqueEdges) {
  const { adjacency, parentMap, allNodes } = buildGraph(uniqueEdges);

  // Edge case: no valid edges at all
  if (allNodes.size === 0) {
    return {
      hierarchies: [],
      summary: { total_trees: 0, total_cycles: 0, largest_tree_root: null },
    };
  }

  const roots = findRoots(allNodes, parentMap);

  /**
   * Pure-cycle case: every node has a parent (no natural root).
   * Choose lexicographically smallest node as the synthetic root.
   */
  if (roots.length === 0) {
    const syntheticRoot = Array.from(allNodes).sort()[0];
    return {
      hierarchies: [
        { root: syntheticRoot, tree: {}, has_cycle: true },
      ],
      summary: { total_trees: 0, total_cycles: 1, largest_tree_root: null },
    };
  }

  const hierarchies = [];
  let totalTrees = 0;
  let totalCycles = 0;
  let largestDepth = -1;
  let largestTreeRoot = null;

  for (const root of roots) {
    const hasCycle = detectCycle(root, adjacency);

    if (hasCycle) {
      totalCycles++;
      hierarchies.push({ root, tree: {}, has_cycle: true });
    } else {
      totalTrees++;
      const tree = buildTree(root, adjacency);

      // Wrap in { root: tree } as required by output spec
      const treeObj = { [root]: tree };

      const depth = calculateDepth(root, adjacency);

      // largest_tree_root: max depth; ties broken lexicographically (smaller wins)
      if (
        depth > largestDepth ||
        (depth === largestDepth && root < largestTreeRoot)
      ) {
        largestDepth = depth;
        largestTreeRoot = root;
      }

      hierarchies.push({ root, tree: treeObj, depth });
    }
  }

  const summary = {
    total_trees: totalTrees,
    total_cycles: totalCycles,
    largest_tree_root: largestTreeRoot,
  };

  return { hierarchies, summary };
}

// ─── POST /bfhl ───────────────────────────────────────────────────────────────
app.post("/bfhl", (req, res) => {
  try {
    const { data } = req.body;

    // Basic input validation
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ error: "Request body must contain a 'data' array." });
    }

    // Step 1 — validate
    const { validEdges, invalidEntries } = validateEdges(data);

    // Step 2 — deduplicate
    const { uniqueEdges, duplicateEdges } = deduplicateEdges(validEdges);

    // Step 3-8 — build graph, detect cycles, build trees, compute depths
    const { hierarchies, summary } = processHierarchies(uniqueEdges);

    // Final response
    return res.status(200).json({
      user_id: USER_ID,
      email_id: EMAIL_ID,
      college_roll_number: COLLEGE_ROLL_NUMBER,
      hierarchies,
      invalid_entries: invalidEntries,
      duplicate_edges: duplicateEdges,
      summary,
    });
  } catch (err) {
    console.error("Unexpected error:", err);
    return res.status(500).json({ error: "Internal server error.", details: err.message });
  }
});

// ─── Serve frontend ──────────────────────────────────────────────────────────
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "frontend", "index.html"));
});

// ─── Start server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`✅  BFHL API running at http://localhost:${PORT}`);
  console.log(`🌐  Frontend:  http://localhost:${PORT}/`);
  console.log(`📡  Endpoint:  POST http://localhost:${PORT}/bfhl`);
});
