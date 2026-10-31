import { atom, read, update } from 'claude-code'
import type { Register, TurnUsage } from 'claude-code'

import type { Tally } from '../types'

// ── The estimate ────────────────────────────────────────────────────────────
// Anthropic does not publish energy per token, so these are rough public
// estimates (Epoch AI 2025, Google's Gemini report 2025, Li et al. "Making AI
// Less Thirsty"). Treat every figure as "within about 3x either way".

// Watt-hours per 1,000 fresh input tokens on a Sonnet-class model (GPU + server).
const WH_PER_1K_INPUT = 0.06
// Relative compute per token kind, following the API's price ratios.
const WEIGHT = { input: 1, cacheWrite: 1.25, cacheRead: 0.1, output: 5 }
// Relative size of each model family, also from price ratios (Fable is a guess).
const MODEL_FACTOR: [RegExp, number][] = [
  [/haiku/i, 0.33],
  [/sonnet/i, 1],
  [/opus/i, 1.67],
  [/fable/i, 2.5],
]
// Datacenter overhead: cooling, power conversion (power usage effectiveness).
const PUE = 1.2
// Water: evaporated for cooling on site, and used to generate the electricity.
const ML_WATER_ONSITE_PER_WH = 1.0
const ML_WATER_POWER_PER_WH = 3.1
// Grams of CO2 per Wh, average US grid.
const G_CO2_PER_WH = 0.37

const EMPTY: Tally = { turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, wh: 0 }
const STORE_KEY = 'lifetime-1'
const PANE = 'true-price'

const session = atom({ plugin: 'true-price', key: 'session' } as const, EMPTY, { shape: 'tally-1' })
const lastTurn = atom({ plugin: 'true-price', key: 'lastTurn' } as const, null, { shape: 'tally-1' })
const lifetime = atom({ plugin: 'true-price', key: 'lifetime' } as const, EMPTY, { shape: 'tally-1' })

function tallyOf(usage: TurnUsage): Tally {
  const factor = MODEL_FACTOR.find(([re]) => re.test(usage.model))?.[1] ?? 1
  const weighted =
    usage.input_tokens * WEIGHT.input +
    usage.cache_creation_input_tokens * WEIGHT.cacheWrite +
    usage.cache_read_input_tokens * WEIGHT.cacheRead +
    usage.output_tokens * WEIGHT.output

  return {
    turns: 1,
    input: usage.input_tokens,
    output: usage.output_tokens,
    cacheRead: usage.cache_read_input_tokens,
    cacheWrite: usage.cache_creation_input_tokens,
    wh: (weighted / 1000) * WH_PER_1K_INPUT * factor * PUE,
  }
}

function add(a: Tally, b: Tally): Tally {
  return {
    turns: a.turns + b.turns,
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    wh: a.wh + b.wh,
  }
}

function energy(wh: number): string {
  return wh >= 1000 ? `${(wh / 1000).toFixed(2)} kWh` : wh >= 10 ? `${wh.toFixed(0)} Wh` : `${wh.toFixed(1)} Wh`
}

function water(wh: number): string {
  const ml = wh * (ML_WATER_ONSITE_PER_WH + ML_WATER_POWER_PER_WH)

  return ml >= 1000 ? `${(ml / 1000).toFixed(1)} L` : `${ml.toFixed(0)} mL`
}

function co2(wh: number): string {
  const g = wh * G_CO2_PER_WH

  return g >= 1000 ? `${(g / 1000).toFixed(1)} kg` : `${g.toFixed(0)} g`
}

function tokens(n: number): string {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : `${n}`
}

// ── Everyday comparisons, each switching to a bigger unit as the number grows ──

const LED_W = 10
const HOUSEHOLD_WH_PER_DAY = 8000
const GLASS_ML = 500
const BATHTUB_ML = 150_000
const GARDEN_POOL_ML = 50_000_000
const OLYMPIC_POOL_ML = 2_500_000_000
// A dairy cow burps and farts ~100 kg methane a year, ≈ 7.5 kg CO₂-equivalent a day.
const COW_G_CO2_PER_MIN = 7500 / 1440

function num(n: number): string {
  return n >= 100 ? Math.round(n).toLocaleString('en') : n >= 10 ? n.toFixed(0) : n.toFixed(1)
}

function duration(minutes: number): string {
  if (minutes < 1) return `${Math.max(1, Math.round(minutes * 60))} seconds`
  if (minutes < 60) return `${num(minutes)} minutes`
  if (minutes < 60 * 24) return `${num(minutes / 60)} hours`
  if (minutes < 60 * 24 * 365) return `${num(minutes / 1440)} days`
  return `${num(minutes / (1440 * 365))} years`
}

function energyContext(wh: number): string {
  const bulbHours = wh / LED_W
  if (bulbHours <= 24) return `💡 one ${LED_W} W LED bulb on for ${duration(bulbHours * 60)}`
  if (wh < HOUSEHOLD_WH_PER_DAY) return `💡 ${num(bulbHours / 5)} LED bulbs lit for a whole evening (5 h)`
  return `🏠 a household's electricity for ${duration((wh / HOUSEHOLD_WH_PER_DAY) * 1440)}`
}

function waterContext(wh: number): string {
  const ml = wh * (ML_WATER_ONSITE_PER_WH + ML_WATER_POWER_PER_WH)
  if (ml < GLASS_ML) return `🥛 ${Math.max(1, Math.round((ml / GLASS_ML) * 100))}% of a 0.5 L glass of water`
  if (ml < BATHTUB_ML) return `🥛 ${num(ml / GLASS_ML)} glasses of water (0.5 L)`
  if (ml < GARDEN_POOL_ML) return `🛁 ${num(ml / BATHTUB_ML)} full bathtubs`
  if (ml < OLYMPIC_POOL_ML) return `🏊 ${num(ml / GARDEN_POOL_ML)} garden swimming pools`
  return `🏟️ ${num(ml / OLYMPIC_POOL_ML)} Olympic swimming pools`
}

function co2Context(wh: number): string {
  const minutes = (wh * G_CO2_PER_WH) / COW_G_CO2_PER_MIN
  if (minutes < 60 * 24 * 365) return `🐄 one cow farting and burping for ${duration(minutes)}`
  return `🐄 ${num(minutes / (1440 * 365))} cows farting and burping for a whole year`
}

function statusLine(t: Tally): string {
  return `🌍 This chat ≈ ${energy(t.wh)} · ${water(t.wh)} water · ${co2(t.wh)} CO₂`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'true-price',
      description: 'Show the estimated energy, water and CO2 of this conversation',
    })
    const stored = (await $.store.get(STORE_KEY)) as Tally | undefined
    await update($, lifetime, () => ({ ...EMPTY, ...stored }))
    $.ui.status(statusLine(await read($, session)))
    void $.ui.open({ id: PANE, title: 'True price' })

    return next(e)
  })

  on('command.run', { command: 'true-price' }, async $ => {
    await $.ui.open({ id: PANE, title: 'True price' })
    const t = await read($, session)

    return {
      text: [
        statusLine(t),
        energyContext(t.wh),
        waterContext(t.wh),
        co2Context(t.wh),
        'Rough estimate, about 3x either way.',
      ].join('\n'),
    }
  })

  // Every turn, the main conversation's and each subagent's, carries its summed usage.
  on('turn.complete', async ($, e, next) => {
    if (e.usage) {
      const turn = tallyOf(e.usage)
      const total = add(await read($, session), turn)
      const forever = add(await read($, lifetime), turn)
      await update($, session, () => total)
      await update($, lifetime, () => forever)
      if (!e.agentId) await update($, lastTurn, () => turn)
      await $.store.set(STORE_KEY, forever)
      $.ui.status(statusLine(total))
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const t = await read($, session)
    const last = await read($, lastTurn)
    const all = await read($, lifetime)

    return (
      <Box flexDirection="column">
        <Text bold>This conversation</Text>
        {t.turns === 0 && <Text dimColor>Nothing counted yet: ask something.</Text>}
        {t.turns > 0 && (
          <Box flexDirection="column">
            <Text>⚡ Energy  {energy(t.wh)}</Text>
            <Text dimColor>   {energyContext(t.wh)}</Text>
            <Text>💧 Water   {water(t.wh)}</Text>
            <Text dimColor>   {waterContext(t.wh)}</Text>
            <Text>🏭 CO₂     {co2(t.wh)}</Text>
            <Text dimColor>   {co2Context(t.wh)}</Text>
            <Text dimColor>
              {t.turns} model turns · {tokens(t.output)} written · {tokens(t.input + t.cacheWrite)} read fresh ·{' '}
              {tokens(t.cacheRead)} re-read from cache
            </Text>
          </Box>
        )}
        {last && (
          <Box flexDirection="column" marginTop={1}>
            <Text bold>Last answer</Text>
            <Text>
              {energy(last.wh)} · {water(last.wh)} · {co2(last.wh)}
            </Text>
          </Box>
        )}
        <Box flexDirection="column" marginTop={1}>
          <Text bold>All conversations so far</Text>
          <Text>
            {energy(all.wh)} · {water(all.wh)} · {co2(all.wh)}
          </Text>
          <Text dimColor>{energyContext(all.wh)}</Text>
          <Text dimColor>{waterContext(all.wh)}</Text>
          <Text dimColor>{co2Context(all.wh)}</Text>
        </Box>
        <Box flexDirection="column" marginTop={1}>
          <Text dimColor>
            Rough estimate, about 3x either way. Water counts cooling plus the water used to make the electricity.
            Long conversations cost more per question: every reply re-reads the whole chat so far.
          </Text>
        </Box>
      </Box>
    )
  })
}
