import { createSynth, SynthStream, sampleRate, type RenderPlan } from './synth'
import { addResponses } from './contacts'

let workshop = false
let synth: ReturnType<typeof createSynth> | undefined
let stream: SynthStream | undefined
let remaining = 0,
  serial = 0
type Command =
  | { id: number; type: 'bank'; data: ArrayBuffer; workshopData?: ArrayBuffer }
  | { id: number; type: 'start'; plan: RenderPlan }
  | { id: number; type: 'next' }
const send = (message: unknown, transfer: Transferable[] = []) => self.postMessage(message, { transfer })
// Keep setup and render commands ordered even while the sound bank initializes.
let queue = Promise.resolve()
self.onmessage = (event: MessageEvent<Command>) => {
  const cmd = event.data,
    id = cmd.id
  queue = queue
    .then(async () => {
      if (cmd.type === 'bank') {
        const bank = createSynth(cmd.data, cmd.workshopData)
        await bank.ready
        stream = undefined
        synth?.destroy()
        synth = bank
        workshop = !!cmd.workshopData
        send({ type: 'bank', id })
        return
      }
      if (!synth) throw Error('No SoundFont loaded.')
      if (cmd.type === 'start') {
        stream = undefined
        serial = id
        stream = new SynthStream(
          synth,
          workshop && cmd.plan.reconstructContacts ? addResponses(cmd.plan) : cmd.plan,
        )
        const { duration, start, speed } = cmd.plan
        remaining = Math.round(((duration - start) * sampleRate) / speed)
      }
      // Resolve obsolete requests too. A new seek or bank may have won the race.
      if (!stream || id !== serial || remaining <= 0) {
        send({ type: 'end', id })
        return
      }
      const { left, right } = stream.render(Math.min(sampleRate * 2, remaining))
      remaining -= left.length
      if (!remaining) stream = undefined
      send({ type: 'chunk', id, left, right }, [left.buffer, right.buffer])
    })
    .catch((error: unknown) => {
      if (id === serial) stream = undefined
      send({ type: 'error', id, error: error instanceof Error ? error.message : String(error) })
    })
}
