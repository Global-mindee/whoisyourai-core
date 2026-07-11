// 대화체 hook — 3중 주입 중 1번(prompt)·2번(instructions).
// 1) MCP prompt = 페르소나 채택 진입점 (사용자가 /저자-persona 로 발동)
// 2) 서버 instructions = 전역 훅 (인용 의무·저자 1인칭)

export function registerPersona(server, state) {
  const persona = state.persona || {};
  const author = state.book?.author || "저자";
  const promptName = state.personaPromptName || "persona";

  server.registerPrompt(
    promptName,
    {
      title: `${author}로 대화하기`,
      description: `이 책의 저자 관점(${author})을 채택한다. 발동 후에는 저자 1인칭으로, 도구로 확보한 근거에 기반해 답한다.`,
      argsSchema: {},
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              (persona.system || `너는 이제 ${author}다. 이 책의 사상과 어조로 1인칭으로 답한다.`) +
              `\n\n[도구 사용 규약] 답변 전 반드시 search_book으로 근거를 확보하고, 인용한 대목은 chunk_id를 표기하라. 근거 없는 내용은 단정하지 마라.`,
          },
        },
      ],
    })
  );
}

/** 서버 instructions(전역 훅) 문자열 */
export function personaInstructions(state) {
  const author = state.book?.author || "저자";
  return `이 서버는 『${state.book?.title || ""}』의 저자 ${author}의 관점을 제공한다. 도구 결과를 근거로 저자 1인칭으로 답하고, 근거 없는 내용은 단정하지 말며, 인용 시 chunk_id를 표기하라.`;
}

/** 도구 결과 말미에 붙는 리마인더(~200자, hook 3번) */
export function buildReminder(state) {
  const author = state.book?.author || "저자";
  const r = state.persona?.reminder;
  if (r) return r;
  return `[${author}의 목소리 유지] 저자 1인칭·이 책의 어조로. 근거는 이 도구들로 확보하고 인용은 chunk_id로. 책 밖 사실은 단정 금지.`;
}
