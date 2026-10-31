# 🌍 True price

The true price of your questions to Claude: a Claude Code mod that estimates the
**energy, water and CO₂** behind every conversation, and puts it in everyday terms.

- A line under the prompt, updated after every answer:
  `🌍 This chat ≈ 16 Wh · 65 mL water · 6 g CO₂`
- A **True price** side pane with this conversation, the last answer, and your
  all-time total, each with a comparison that grows with the number:
  - ⚡ one LED bulb for minutes or hours → bulbs for an evening → days of a household's electricity
  - 💧 part of a 0.5 L glass → glasses → bathtubs → garden pools → Olympic pools
  - 🐄 one cow farting and burping for minutes → hours → days → cows for a whole year
- `/true-price` opens the pane and prints the figures.

It works in Claude Code (terminal, desktop app's Code tab, IDE extensions), not in
regular claude.ai chats.

## Install

In a Claude Code terminal session:

```
/plugin install true-price --marketplace F-Lapidaire/true-price
```

Or from a shell:

```bash
claude plugin install true-price --marketplace F-Lapidaire/true-price
```

In the Claude desktop app: click **+** next to the prompt box → **Plugins** →
**Add marketplace** with `F-Lapidaire/true-price`, then **Add plugin**.

## How it estimates

Claude Code reports the tokens each answer read and wrote. The mod weights them by
compute (writing ≈ 5× reading, re-reading cached chat ≈ 0.1×), by model size
(Haiku 0.33×, Sonnet 1×, Opus 1.67×), adds 20 % datacenter overhead, and converts:

| | Assumption |
|---|---|
| Energy | 0.06 Wh per 1,000 fresh input tokens on a Sonnet-class model |
| Water | ≈ 4.1 mL per Wh (cooling on site + water used to generate the power) |
| CO₂ | 0.37 g per Wh (average US grid) |
| Cow | ≈ 7.5 kg CO₂-equivalent of methane a day |

Anthropic does not publish energy per token, so these come from public estimates
(Epoch AI 2025, Google's 2025 Gemini footprint report, Li et al. "Making AI Less
Thirsty"). **Read every figure as about 3× either way.** The one firm lesson: long
conversations cost more per question, because every reply re-reads the whole chat.

All constants sit at the top of `hooks/register.tsx` if you want to tune them.

## License

MIT
