// The pane, driven by a clock of the test's own: waiting for what shows.

type Driven = { advance: (ms: number) => Promise<unknown> }

/**
 * What `look` sees once it is no longer `before`. A click's flight begins a
 * moment ahead, by how fast this machine has been at working one out: it
 * shows when that moment comes, half a second on at the very latest.
 */
export async function next<T>(ui: Driven, look: () => Promise<T>, before: T): Promise<T> {
  for (let i = 0; i < 25 && (await look()) === before; i++) await ui.advance(20)

  return look()
}
