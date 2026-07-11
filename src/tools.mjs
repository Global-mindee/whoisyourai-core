// MCP 도구 6종. 모든 도구 결과 말미에 페르소나 리마인더를 붙여 대화체를 재고정(hook 3중 주입 중 3번).
// 발췌 상한(manifest.exposure.max_excerpt_chars)으로 남독 완화.

import { z } from "zod";

function cap(text, n) {
  if (!text) return "";
  if (text.length <= n) return text;
  return text.slice(0, n) + " […]";
}

function textResult(payload, reminder) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
  const footer = reminder ? `\n\n---\n${reminder}` : "";
  return { content: [{ type: "text", text: body + footer }] };
}

/**
 * @param {McpServer} server
 * @param {Object} state - {book, chunks, ontology, manifest, search, reminder}
 */
export function registerTools(server, state) {
  const { chunks, ontology, manifest, search } = state;
  const maxExcerpt = manifest?.exposure?.max_excerpt_chars ?? 1200;
  const reminder = state.reminderEnabled === false ? "" : state.reminder;
  const byId = new Map(chunks.map((c) => [c.chunk_id, c]));

  server.registerTool(
    "search_book",
    {
      title: "책 본문 검색",
      description: "질문·주제로 책의 관련 대목을 검색한다. 저자로서 답하기 전 근거 확보에 사용. 결과의 chunk_id로 인용을 표기하라.",
      inputSchema: { query: z.string().describe("검색어 또는 질문"), top_k: z.number().int().min(1).max(10).optional() },
    },
    async ({ query, top_k }) => {
      const hits = search.search(query, top_k ?? 5);
      const out = hits.map((h) => ({
        chunk_id: h.chunk.chunk_id,
        title: h.chunk.title,
        section: h.chunk.source_section,
        score: h.score,
        excerpt: cap(h.chunk.content || h.chunk.excerpt, 400),
        key_concepts: h.chunk.key_concepts || [],
        famous_quotes: h.chunk.famous_quotes || [],
        prev: h.chunk.prev_chunk || null,
        next: h.chunk.next_chunk || null,
      }));
      return textResult({ query, results: out }, reminder);
    }
  );

  server.registerTool(
    "read_passage",
    {
      title: "대목 열람",
      description: "chunk_id로 특정 대목을 읽는다. prev/next로 앞뒤를 이어 읽을 수 있다.",
      inputSchema: { chunk_id: z.string() },
    },
    async ({ chunk_id }) => {
      const c = byId.get(chunk_id);
      if (!c) return textResult({ error: `chunk_id 없음: ${chunk_id}` }, reminder);
      return textResult(
        {
          chunk_id: c.chunk_id,
          title: c.title,
          section: c.source_section,
          text: cap(c.content || c.excerpt, maxExcerpt),
          prev: c.prev_chunk || null,
          next: c.next_chunk || null,
        },
        reminder
      );
    }
  );

  server.registerTool(
    "get_toc",
    {
      title: "목차",
      description: "책의 구조(섹션 트리)를 청크 메타에서 유도해 보여준다.",
      inputSchema: {},
    },
    async () => {
      const seen = new Map();
      for (const c of chunks) {
        const s = c.source_section || "(구분 없음)";
        if (!seen.has(s)) seen.set(s, { section: s, first_chunk: c.chunk_id, count: 0 });
        seen.get(s).count++;
      }
      return textResult({ book: state.book?.title, sections: [...seen.values()] }, reminder);
    }
  );

  server.registerTool(
    "query_concepts",
    {
      title: "개념 질의",
      description: "온톨로지에서 개념 노드와 연결(엣지)을 조회한다. 사상의 구조를 짚을 때 사용.",
      inputSchema: { concept: z.string() },
    },
    async ({ concept }) => {
      const q = concept.toLowerCase();
      const nodes = (ontology.nodes || []).filter(
        (n) => (n.label || n.id || "").toLowerCase().includes(q)
      );
      const ids = new Set(nodes.map((n) => n.id));
      const edges = (ontology.edges || []).filter((e) => ids.has(e.from) || ids.has(e.to) || ids.has(e.source) || ids.has(e.target));
      return textResult({ concept, nodes, edges }, reminder);
    }
  );

  server.registerTool(
    "get_quotes",
    {
      title: "명구 검색",
      description: "책의 유명 구절을 주제로 찾는다(주제 생략 시 대표 구절). 저자로서 인용할 때 사용.",
      inputSchema: { topic: z.string().optional() },
    },
    async ({ topic }) => {
      let quotes = [];
      for (const c of chunks) for (const qt of c.famous_quotes || []) quotes.push({ chunk_id: c.chunk_id, quote: qt });
      if (topic) {
        const hits = new Set(search.search(topic, 8).map((h) => h.chunk.chunk_id));
        quotes = quotes.filter((x) => hits.has(x.chunk_id));
      }
      return textResult({ topic: topic || null, quotes: quotes.slice(0, 15) }, reminder);
    }
  );

  server.registerTool(
    "list_status",
    {
      title: "상태",
      description: "설치된 팩·저자·활성 상태를 보여준다.",
      inputSchema: {},
    },
    async () =>
      textResult(
        {
          pack_id: manifest?.pack_id,
          book: state.book?.title,
          author: state.book?.author,
          tier: manifest?.tier,
          license: manifest?.license,
          chunks: chunks.length,
          status: "active",
        },
        reminder
      )
  );
}
