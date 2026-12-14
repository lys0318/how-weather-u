// Claude API 공통 헬퍼 — Edge Function에서 Claude 호출용
// 사용 모델 / 캐싱 등을 일관되게 처리

const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages';
// 기본 모델: 메시지(품질 중요)는 Sonnet 사용
export const MODEL = 'claude-sonnet-5-5';
// 활동/음식/운세 등 경량 추천용 — 비용 약 1/20
export const MODEL_HAIKU = 'claude-haiku-5-5';
// 답변 전 생각(thinking) 토큰까지 포함한 상한. 답변 길이는 프롬프트의 문장 수 규칙이 정한다.
const MAX_TOKENS = 2048;

export interface ClaudeCallParams {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
}

export interface ClaudeResponse {
  text: string;
}

export async function callClaude(params: ClaudeCallParams): Promise<ClaudeResponse> {
  const apiKey = Deno.env.get('CLAUDE_API_KEY');
  if (!apiKey) {
    throw new Error('CLAUDE_API_KEY 환경변수가 설정되지 않았습니다.');
  }

  const res = await fetch(CLAUDE_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: params.model ?? MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: 'low' }, // 짧은 글이라 생각을 최소로 (응답 속도·비용)
      system: [
        {
          type: 'text',
          text: params.systemPrompt,
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages: [{ role: 'user', content: params.userPrompt }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Claude API 오류 ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  // 안전 분류기가 거절하면 HTTP 200에 stop_reason만 'refusal'로 온다
  if (data.stop_reason === 'refusal') throw new Error('Claude가 답변을 거절했습니다.');
  // 첫 블록이 thinking일 수 있어 위치가 아니라 type으로 찾는다
  const text: string = data.content?.find((b: { type: string }) => b.type === 'text')?.text ?? '';
  if (!text) throw new Error('Claude 응답이 비어 있습니다.');

  // 앱은 글자를 그대로 보여주므로 모델이 가끔 쓰는 **굵게**·# 제목 표시를 지운다
  return { text: text.replace(/\*\*|^#+ /gm, '').trim() };
}
