const MODELS = [process.env.GEMINI_MODEL || 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Roept Gemini aan en probeert bij overbelasting opnieuw, daarna met een ander model. Geeft geparste JSON terug. */
export async function geminiJson(prompt: string): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('no-key');
  let last = '';
  for (const model of MODELS) for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.5 } }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) return JSON.parse(String(d.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text).join('') ?? '').replace(/```json|```/g, '').trim());
      last = String(d.error?.message ?? r.status);
      if (![404, 429, 500, 503].includes(r.status)) throw new Error(last);
    } catch (e) { last = e instanceof Error ? e.message : String(e); if (e instanceof SyntaxError) throw e; }
    await sleep(600);
  }
  throw new Error(last || 'unavailable');
}
