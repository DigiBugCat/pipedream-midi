import {
  type Mix,
  type Machine,
  type PartSetting,
  machineIds,
  machines,
  programs,
  type Score,
} from '../music/score'
import { action, node, slider } from './dom'

export function programSelect(initial: number | undefined, label?: string) {
  const select = node('select')
  select.ariaLabel = 'Instrument'
  if (label) select.add(new Option(label, 'file'))
  for (let i = 0; i < 128; i++)
    select.add(new Option((i + 1).toString().padStart(3, '0') + ' · ' + programs[i], String(i)))
  select.value = initial === undefined ? 'file' : String(initial)
  return select
}
export function buildMix(
  body: HTMLElement,
  score: Score,
  mix: Mix,
  change: (mix: Mix, visual: boolean) => void,
) {
  const label = node(
    'div',
    'channel-info',
    score.parts.length + ' channels · ' + score.notes.length.toLocaleString() + ' notes',
  )
  const reset = action(
    'Reset',
    'back',
    () => {
      body.replaceChildren()
      change({}, false)
      buildMix(body, score, {}, change)
    },
    'text-button',
  )
  const stats = node('div', 'spread')
  stats.append(label, reset)
  body.append(stats)
  for (const part of score.parts) {
    const id = part.channel
    const cfg: PartSetting = mix[id] ?? {}
    const card = node('section', 'channel')
    const update = (prop: PartSetting) => {
      Object.assign(cfg, prop)
      mix[id] = cfg
      change(mix, 'machine' in prop)
    }
    const top = node('div', 'channel-head')
    const badge = node('span', 'channel-id', String(id + 1).padStart(2, '0'))
    const name = node('strong', '', part.name)
    name.title = part.name
    top.append(badge, name)
    for (const key of ['muted', 'solo'] as const) {
      const btn = node('button', 'channel-' + key, key === 'muted' ? 'M' : 'S')
      btn.title = (key === 'muted' ? 'Mute' : 'Solo') + ' channel ' + (id + 1)
      btn.ariaLabel = btn.title
      btn.ariaPressed = String(!!cfg[key])
      btn.onclick = () => {
        update({ [key]: !cfg[key] })
        btn.ariaPressed = String(!!cfg[key])
      }
      top.append(btn)
    }
    const program = part.drums
      ? node('select')
      : programSelect(cfg.program, 'From file · ' + programs[part.program])
    if (part.drums) {
      program.add(new Option('Drum kit', 'file'))
      for (const [patch, label] of [
        [0, 'Standard'],
        [1, 'Standard 2'],
        [8, 'Room'],
        [16, 'Power'],
        [24, 'Electronic'],
        [25, '808/909'],
        [26, 'Dance'],
        [32, 'Jazz'],
        [40, 'Brush'],
        [48, 'Orchestral'],
        [56, 'SFX'],
      ] as const)
        program.add(new Option(label, String(patch)))
      program.value = cfg.program === undefined ? 'file' : String(cfg.program)
    }
    program.ariaLabel = 'Channel ' + (id + 1) + ' sound'
    program.onchange = () => update({ program: program.value === 'file' ? undefined : +program.value })
    const machine = node('select')
    machine.ariaLabel = 'Channel ' + (id + 1) + ' machine'
    machine.add(new Option('Auto assign', 'auto'))
    machineIds.forEach((id) => machine.add(new Option(machines[id], id)))
    machine.value = cfg.machine ?? 'auto'
    machine.onchange = () =>
      update({ machine: machine.value === 'auto' ? undefined : (machine.value as Machine) })
    const row = node('div', 'assign')
    row.append(program, machine)
    const level = node('div', 'channel-level')
    const value = node('span', '', Math.round((cfg.level ?? 1) * 100) + '%')
    const fader = slider(cfg.level ?? 1, 'Channel ' + (id + 1) + ' level', (v) => {
      value.textContent = Math.round(100 * v) + '%'
    })
    fader.onchange = () => update({ level: +fader.value })
    level.append(fader, value)
    card.append(top, row, level)
    body.append(card)
  }
}
