// ═══════════════════════════════════════════════════
//  دَرْب AI — API Service Layer
//  ✅ مربوط بـ Smartcity FastAPI Backend
//  ✅ Data mapping تلقائي بين الفرونت والباك
// ═══════════════════════════════════════════════════

export const BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

// ── Backend availability check ───────────────────────
let _backendAvailable = null;
export async function isBackendAvailable() {
  if (_backendAvailable !== null) return _backendAvailable;
  try {
    const res = await fetch(`${BASE_URL}/health`, { signal: AbortSignal.timeout(3000) });
    _backendAvailable = res.ok;
  } catch { _backendAvailable = false; }
  return _backendAvailable;
}
setInterval(() => { _backendAvailable = null; }, 60000);

// ── Token ────────────────────────────────────────────
export function getToken() { return localStorage.getItem('darb_token'); }
export function setToken(token) {
  if (token) localStorage.setItem('darb_token', token);
  else localStorage.removeItem('darb_token');
}

// ── Core Request ─────────────────────────────────────
async function request(method, path, body = null) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method, headers,
    body: body ? JSON.stringify(body) : null,
  });

  if (res.status === 401) {
    setToken(null);
    localStorage.removeItem('darb_user');
    window.dispatchEvent(new CustomEvent('darb:logout'));
    throw new Error('انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى');
  }

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { const err = await res.json(); msg = err.detail || err.message || msg; } catch {}
    throw new Error(msg);
  }

  if (res.status === 204) return { success: true };
  return res.json();
}

const get   = (path)       => request('GET',    path);
const post  = (path, body) => request('POST',   path, body);
const put   = (path, body) => request('PUT',    path, body);
const patch = (path, body) => request('PATCH',  path, body);
const del   = (path)       => request('DELETE', path);

// ══════════════════════════════════════════════════════
//  DATA MAPPERS
//  الفرونت يستخدم: label, from, to, distance
//  الباك يستخدم:  name,  source, target, total_distance_km
// ══════════════════════════════════════════════════════

// Node: frontend → backend
function nodeToBackend(node) {
  return {
    id:      node.id,
    name:    node.label || node.name || node.id,
    type:    node.type  || 'default',
    x:       node.x     || 0,
    y:       node.y     || 0,
    user_id: node.user_id || undefined,
  };
}

// Node: backend → frontend
function nodeToFrontend(node) {
  return {
    id:     node.id,
    label:  node.name  || node.label || node.id,
    name:   node.name  || node.label || node.id,
    type:   node.type  || 'default',
    x:      node.x     || 0,
    y:      node.y     || 0,
    color:  node.color || '#3d7a52',
    lat:    node.lat   || null,
    lng:    node.lng   || null,
  };
}

// Edge: frontend → backend
function edgeToBackend(edge) {
  return {
    id:         edge.id,
    source:     edge.from   || edge.source,
    target:     edge.to     || edge.target,
    weight:     edge.weight || 1.0,
    congestion: typeof edge.congestion === 'number'
                  ? edge.congestion
                  : { low: 0.1, medium: 0.5, high: 0.9 }[edge.congestion] ?? 0.1,
    user_id: edge.user_id || undefined,
  };
}

// Edge: backend → frontend
function edgeToFrontend(edge) {
  const congestionVal = typeof edge.congestion === 'number' ? edge.congestion : 0.1;
  const congestionLabel = congestionVal >= 0.7 ? 'high' : congestionVal >= 0.4 ? 'medium' : 'low';
  return {
    id:         edge.id,
    from:       edge.source || edge.from,
    to:         edge.target || edge.to,
    source:     edge.source || edge.from,
    target:     edge.target || edge.to,
    weight:     edge.weight || 1.0,
    congestion: congestionLabel,
  };
}

// Algorithm name: frontend → backend
function algoToBackend(algo) {
  const map = { dijkstra: 'ucs', astar: 'astar', bellman: 'ucs', floyd: 'ucs', bfs: 'bfs' };
  return map[algo] || 'ucs';
}

// PathResult: backend → frontend
function pathResultToFrontend(result) {
  return {
    path:      result.path      || [],
    distance:  result.total_distance_km || result.distance || 0,
    algorithm: result.algorithm || 'ucs',
    steps:     result.num_edges || 0,
    description: result.description || '',
  };
}

// ── Auth ─────────────────────────────────────────────
export const authAPI = {
  login:          (email, password)           => post('/auth/login',           { email, password }),
  register:       (username, email, password) => post('/auth/register',        { username, email, password }),
  logout:         ()                          => post('/auth/logout'),
  forgotPassword: (email)                     => post('/auth/forgot-password', { email }),
  resetPassword:  (new_password)              => post('/auth/reset-password',  { new_password }),
  getMe:          ()                          => get('/auth/me'),
  getGoogleUrl:   ()                          => get('/auth/google'),
};

// ── Projects ─────────────────────────────────────────
export const projectsAPI = {
  list: () => get('/projects/'),

  create: (name, nodes, edges) => post('/projects/', {
    name,
    nodes: nodes.map(nodeToBackend),
    edges: edges.map(edgeToBackend),
  }),

  update: (id, name, nodes, edges) => put(`/projects/${id}`, {
    name,
    nodes: nodes.map(nodeToBackend),
    edges: edges.map(edgeToBackend),
  }),

  remove: (id) => del(`/projects/${id}`),
};

// ── Nodes ─────────────────────────────────────────────
export const nodesAPI = {
  list:    ()         => get('/nodes/').then(data => Array.isArray(data) ? data.map(nodeToFrontend) : data),
  create:  (node)     => post('/nodes/', nodeToBackend(node)).then(nodeToFrontend),
  getById: (id)       => get(`/nodes/${id}`).then(nodeToFrontend),
  update:  (id, node) => put(`/nodes/${id}`, nodeToBackend(node)).then(nodeToFrontend),
  remove:  (id)       => del(`/nodes/${id}`),
};

// ── Edges ─────────────────────────────────────────────
export const edgesAPI = {
  list:   () => get('/edges/').then(data => Array.isArray(data) ? data.map(edgeToFrontend) : data),
  create: (edge) => post('/edges/', edgeToBackend(edge)).then(edgeToFrontend),

  updateCongestion: (id, congestion) => {
    const val = typeof congestion === 'number'
      ? congestion
      : { low: 0.1, medium: 0.5, high: 0.9 }[congestion] ?? 0.1;
    return patch(`/edges/${id}/congestion`, { congestion: val });
  },

  remove: (id) => del(`/edges/${id}`),
};

// ── Paths ─────────────────────────────────────────────
export const pathsAPI = {
  shortest: (start, end, algorithm = 'dijkstra') =>
    post('/paths/shortest', { start, end, algorithm: algoToBackend(algorithm) })
      .then(pathResultToFrontend),

  best: (start, end) =>
    post('/paths/best', { start, end, algorithm: 'ucs' })
      .then(pathResultToFrontend),
};

// ── Fleet ─────────────────────────────────────────────
export const fleetAPI = {
  getVehicles:   ()                            => get('/fleet/vehicles'),
  getStats:      ()                            => get('/fleet/stats'),
  updateVehicle: (id, status, speed, location) => patch(`/fleet/vehicles/${id}`, { status, speed, location }),
};

// ── Parking ───────────────────────────────────────────
export const parkingAPI = {
  getLots: ()       => get('/parking/lots'),
  reserve: (lot_id) => post('/parking/reserve',        { lot_id }),
  release: (lot_id) => post(`/parking/release/${lot_id}`),
};

// ── Analysis ──────────────────────────────────────────
export const analysisAPI = {
  city:   () => get('/analysis/city'),
  simple: () => get('/analysis/simple'),
};

// ── Search ────────────────────────────────────────────
export const searchAPI = {
  query:       (text, context = null) => post('/search/query', { text, context }),
  getCommands: ()                     => get('/search/commands'),
};

// ── Health ────────────────────────────────────────────
export const checkHealth = () =>
  fetch(`${BASE_URL}/health`).then(r => r.ok).catch(() => false);
