// 임베딩 없는 한국어 검색 — 문자 바이그램 BM25 + 필드 가중치 + 온톨로지 부스트.
// 규모(최대 310청크·전문 ~360K자)에서 인메모리 인덱스 <100ms. 벡터DB 과잉.

const K1 = 1.2;
const B = 0.75;
const FIELD_WEIGHTS = { title: 3, key_concepts: 4, famous_quotes: 2, source_section: 2, content: 1 };

/** 토크나이즈: 한글은 문자 바이그램(교착어 조사·어미 변형 흡수), 라틴/숫자는 단어 토큰 */
export function tokenize(text) {
  if (!text) return [];
  const tokens = [];
  const norm = String(text).toLowerCase();
  // 라틴/숫자 단어
  for (const m of norm.matchAll(/[a-z0-9]+/g)) tokens.push(m[0]);
  // 한글 음절 런 → 바이그램
  for (const m of norm.matchAll(/[가-힣]+/g)) {
    const run = m[0];
    if (run.length === 1) { tokens.push(run); continue; }
    for (let i = 0; i < run.length - 1; i++) tokens.push(run.slice(i, i + 2));
  }
  return tokens;
}

function tf(tokens) {
  const m = new Map();
  for (const t of tokens) m.set(t, (m.get(t) || 0) + 1);
  return m;
}

export class WhoisSearch {
  /**
   * @param {Array} chunks - {chunk_id, title, source_section, content|excerpt, key_concepts, famous_quotes, ...}
   * @param {Object} ontology - {nodes:[{label|id, appears_in_chunks}], edges}
   */
  constructor(chunks, ontology = { nodes: [] }) {
    this.chunks = chunks;
    this.docs = []; // {id, weightedTf: Map, dl}
    this.df = new Map();
    this.ontology = ontology;
    this._build();
  }

  _fieldText(c, field) {
    const v = c[field];
    if (Array.isArray(v)) return v.join(" ");
    if (field === "content") return c.content || c.excerpt || "";
    return v || "";
  }

  _build() {
    let totalDl = 0;
    for (const c of this.chunks) {
      const weightedTf = new Map();
      for (const [field, w] of Object.entries(FIELD_WEIGHTS)) {
        const toks = tokenize(this._fieldText(c, field));
        const counts = tf(toks);
        for (const [term, n] of counts) weightedTf.set(term, (weightedTf.get(term) || 0) + n * w);
      }
      let dl = 0;
      for (const n of weightedTf.values()) dl += n;
      for (const term of weightedTf.keys()) this.df.set(term, (this.df.get(term) || 0) + 1);
      this.docs.push({ id: c.chunk_id, weightedTf, dl, chunk: c });
      totalDl += dl;
    }
    this.N = this.docs.length || 1;
    this.avgdl = totalDl / this.N || 1;

    // 온톨로지 label → appears_in_chunks 역참조 맵 (부스트용)
    this.nodeChunks = new Map();
    for (const node of this.ontology.nodes || []) {
      const label = (node.label || node.id || "").toLowerCase();
      if (label && Array.isArray(node.appears_in_chunks)) this.nodeChunks.set(label, node.appears_in_chunks);
    }
  }

  _idf(term) {
    const df = this.df.get(term) || 0;
    return Math.log(1 + (this.N - df + 0.5) / (df + 0.5));
  }

  /** 온톨로지 부스트: 질의가 노드 라벨을 포함하면 해당 청크에 가점 */
  _ontologyBoost(query) {
    const boost = new Map();
    const q = query.toLowerCase();
    for (const [label, chunkIds] of this.nodeChunks) {
      if (label.length >= 2 && q.includes(label)) {
        for (const cid of chunkIds) boost.set(cid, (boost.get(cid) || 0) + 1.5);
      }
    }
    return boost;
  }

  search(query, topK = 5) {
    const qTokens = [...new Set(tokenize(query))];
    const boost = this._ontologyBoost(query);
    const scored = [];
    for (const doc of this.docs) {
      let score = 0;
      for (const term of qTokens) {
        const wtf = doc.weightedTf.get(term);
        if (!wtf) continue;
        const idf = this._idf(term);
        score += (idf * (wtf * (K1 + 1))) / (wtf + K1 * (1 - B + (B * doc.dl) / this.avgdl));
      }
      score += boost.get(doc.id) || 0;
      if (score > 0) scored.push({ score, chunk: doc.chunk });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK).map((s) => ({ score: Number(s.score.toFixed(3)), chunk: s.chunk }));
  }
}
