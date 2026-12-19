/**
 * E20 · Confronto Haiku / modello forte sulle prime tappe (casi sintetici, nessun dato reale).
 *
 *   npx tsx scripts/eval-tappe.ts            → solo preventivo, nessuna chiamata, costo 0
 *   ELAYRA_EVAL_RUN=1 npx tsx scripts/eval-tappe.ts   → chiama davvero il modello (costa)
 *
 * Qualità e costi sono stampati separati. Non cambia piani, prompt in produzione o voce.
 */
import Anthropic from '@anthropic-ai/sdk';
import { buildElayraSystemPrompt } from '../src/elayra.prompt';
import { costUsd } from '../src/metering';
import { EVAL_CASES, scoreReply } from '../src/evalTappe';

const MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5'];
const system = buildElayraSystemPrompt({ locale: 'it' });
// Preventivo prudente: prompt intero senza cache, ~400 token di risposta.
const promptTokens = Math.ceil(system.length / 3.5) + 300;
for (const m of MODELS) {
  const each = costUsd(m, { input_tokens: promptTokens, output_tokens: 400 });
  console.log(`Preventivo ${m}: ${EVAL_CASES.length} casi × ~$${each.toFixed(4)} = ~$${(each * EVAL_CASES.length).toFixed(3)}`);
}
if (process.env.ELAYRA_EVAL_RUN !== '1') {
  console.log('Solo preventivo. Per farlo girare davvero serve ELAYRA_EVAL_RUN=1 (e il via libera alla spesa).');
  process.exit(0);
}
async function run() {
const client = new Anthropic();
for (const model of MODELS) {
  let usd = 0;
  for (const c of EVAL_CASES) {
    const r = await client.messages.create({ model, max_tokens: 800, system, messages: c.history });
    const text = r.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    usd += costUsd(model, r.usage);
    console.log(`\n[${model}] ${c.tappa} ${c.id}`, JSON.stringify(scoreReply(c, text)));
    console.log(text);
  }
  console.log(`\n[${model}] costo totale: $${usd.toFixed(4)}`);
}
}
void run();
