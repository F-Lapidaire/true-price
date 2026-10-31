import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'true-price',
  component: 'Pane',
  requestId: 'true-price',
  props: {
    title: 'True price',
    isFocused: false,
    bodyColumns: 50,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

test('a turn adds energy, water and CO2 to the pane', async ($, on) => {
  on('command.register', () => ({ value: { command: 'true-price' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', (_, e) => ({ text: e.answer, usage: e.usage }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // A typical agentic Opus turn: ~10 requests over an 80k-token chat.
  await $.turn.complete({
    answer: 'done',
    durationMs: 30000,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
    usage: {
      model: 'claude-opus-5-5',
      input_tokens: 2000,
      output_tokens: 5000,
      cache_read_input_tokens: 800000,
      cache_creation_input_tokens: 20000,
    },
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    // (2000 + 25000 + 80000 + 25000) / 1000 * 0.06 * 1.67 * 1.2 ≈ 15.9 Wh
    expect((await ui.find({ type: 'Text', text: /Energy/ }))?.text).toContain('16 Wh')
    expect((await ui.find({ type: 'Text', text: /Water/ }))?.text).toContain('65 mL')
    expect((await ui.find({ type: 'Text', text: /LED bulb/ }))?.text).toContain('1.6 hours')
    expect((await ui.find({ type: 'Text', text: /glass/ }))?.text).toContain('13% of a 0.5 L glass')
    expect((await ui.find({ type: 'Text', text: /cow/ }))?.text).toContain('1.1 minutes')
    await ui.unmount()
  }
})

test('big totals switch to bigger comparisons', async ($, on) => {
  on('command.register', () => ({ value: { command: 'true-price' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', (_, e) => ({ text: e.answer, usage: e.usage }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.complete({
    answer: 'done',
    durationMs: 1000,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
    usage: {
      model: 'claude-opus-5-5',
      input_tokens: 0,
      output_tokens: 20_000_000,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    },
  })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // 20M output tokens ≈ 12 kWh, ≈ 49 L water, ≈ 4.4 kg CO₂
  expect((await ui.find({ type: 'Text', text: /household/ }))?.text).toContain('1.5 days')
  expect((await ui.find({ type: 'Text', text: /glasses/ }))?.text).toContain('99 glasses')
  expect((await ui.find({ type: 'Text', text: /cow/ }))?.text).toContain('14 hours')
  await ui.unmount()
})

test('an empty conversation says so', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ type: 'Text', text: /Nothing counted/ }))?.text).toBeTruthy()
  await ui.unmount()
})
