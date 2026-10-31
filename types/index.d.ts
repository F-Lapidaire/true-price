/** Token counts summed over every model request, per model class. */
export type Tally = {
  turns: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  /** Watt-hours, already weighted by model class and datacenter overhead. */
  wh: number
}

declare module 'claude-code' {
  interface PluginState {
    'true-price': {
      session: Shaped<Tally>
      lastTurn: Shaped<Tally | null>
      lifetime: Shaped<Tally>
    }
  }
}
