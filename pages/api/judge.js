import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();

  const { logs, playerA, playerB, topic } = req.body;
  if (!logs || !playerA || !playerB) return res.status(400).json({ error: "Invalid request" });

  const logText = logs.map(l => `【${l.player === "A" ? playerA : playerB}】${l.text}`).join("\n");

  const prompt = `あなたはレスバトル（口論・討論）の公正な審判です。以下の対戦ログを読んで判定してください。

お題: ${topic}
参加者A: ${playerA}
参加者B: ${playerB}

【対戦ログ】
${logText}

以下のJSON形式のみで回答してください（他の文字は一切不要）:
{
  "winner": "A" または "B" または "draw",
  "winnerName": "勝者の名前（引き分けの場合は空文字）",
  "reason": "判定理由（100字以内）",
  "scores": {
    "A": { "論理性": 1-10, "反論力": 1-10, "一貫性": 1-10, "説得力": 1-10, "読みやすさ": 1-10 },
    "B": { "論理性": 1-10, "反論力": 1-10, "一貫性": 1-10, "説得力": 1-10, "読みやすさ": 1-10 }
  },
  "bestReply": "最も鋭かった一言（ログから抜粋）",
  "bestReplyPlayer": "A" または "B"
}`;

  try {
    const message = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    });

    const text = message.content[0].text.trim();
    const json = JSON.parse(text);
    res.status(200).json(json);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "AI判定に失敗しました" });
  }
}
