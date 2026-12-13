import { SoundBankLoader, SpessaLog, SpessaSynthProcessor } from 'spessasynth_core'
import { tripleBank } from './contacts'

export type VoiceBanks = { data: ArrayBuffer; workshopData?: ArrayBuffer }

export function synthesizer(sampleRate: number, { data, workshopData }: VoiceBanks) {
  SpessaLog.setLogLevel(false, false, false)
  const bank = SoundBankLoader.fromArrayBuffer(data)
  if (!bank.presets.length) throw Error('No instruments in this SoundFont.')
  const synth = new SpessaSynthProcessor(sampleRate, { eventsEnabled: false })
  if (workshopData) {
    const workshop = SoundBankLoader.fromArrayBuffer(workshopData)
    // Layer the struck metal/wood transients over the standard kit. All
    // other drum kits, variation banks and external SoundFonts keep their
    // own samples. The four tuned percussion voices are ordinary GM patches.
    const stand = workshop.presets.find((p) => p.bankMSB === tripleBank && p.program === 118)
    if (stand) {
      const accent = bank.cloneInstrument(stand.zones[0].instrument)
      for (const p of bank.presets) {
        if (p.isDrum && p.program === 0 && p.bankLSB === 0 && (p.bankMSB === 0 || p.bankMSB === 120))
          p.createZone(accent)
      }
      workshop.deletePreset(stand)
    }
    synth.soundBankManager.addSoundBank(workshop, 'workshop', 0, false)
  }
  synth.soundBankManager.addSoundBank(bank, 'music')
  return synth
}

// Both the worklet and the offline synth use this zero-latency soft knee.
// Leave room for intersample peaks and AAC overshoot on the loudest chords.
export function outputLevel(sample: number) {
  const x = sample * 1.32
  if (!Number.isFinite(x)) return 0
  const a = Math.abs(x)
  return a < 0.74 ? x : Math.sign(x) * (0.74 + 0.15 * Math.tanh((a - 0.74) / 0.15))
}
