import type { Contact, Lane, Routed } from './motion'
import { flight } from './motion'
import { V } from './workshop'

// Two free flights with equal gravity are linear relative to each other.
// Where gravity differs we bound the deviation from each chord by g*dt²/8.
// This avoids per-video-frame collision checks and catches fast crossings
// between frames, including notes sent to the common horn at the same time.
function overlap(a: Contact, b: Contact, c: Contact, d: Contact, delay: number, radius: number) {
  const from = Math.max(a.t, c.t + delay),
    to = Math.min(b.t, d.t + delay)
  if (to < from) return false
  const ab = b.t - a.t,
    cd = d.t - c.t,
    g1 = (a.gravity ?? 24) * 0.5,
    g2 = (c.gravity ?? 24) * 0.5
  const vx = (b.p.x - a.p.x) / ab - (d.p.x - c.p.x) / cd
  const vz = (b.p.z - a.p.z) / ab - (d.p.z - c.p.z) / cd
  const u = from - a.t,
    v = from - c.t - delay
  let x = a.p.x + ((b.p.x - a.p.x) * u) / ab - c.p.x - ((d.p.x - c.p.x) * v) / cd
  let z = a.p.z + ((b.p.z - a.p.z) * u) / ab - c.p.z - ((d.p.z - c.p.z) * v) / cd
  const base = radius * radius
  const t = Math.min(to - from, Math.max(0, -(x * vx + z * vz) / (vx * vx + vz * vz || 1)))
  if ((x + vx * t) ** 2 + (z + vz * t) ** 2 > base) return false
  let y =
    a.p.y +
    ((b.p.y - a.p.y) * u) / ab +
    g1 * u * (ab - u) -
    c.p.y -
    ((d.p.y - c.p.y) * v) / cd -
    g2 * v * (cd - v)
  let vy = (b.p.y - a.p.y) / ab + g1 * (ab - 2 * u) - (d.p.y - c.p.y) / cd - g2 * (cd - 2 * v)
  const accel = g2 - g1
  const n = Math.max(1, Math.ceil((to - from) * Math.sqrt(Math.abs(accel) / 0.014)))
  const step = (to - from) / n,
    limit = (radius + Math.abs(accel) * step * step * 0.25) ** 2
  for (let i = 0; i < n; i++) {
    const slope = vy + accel * step
    const closest = Math.min(
      step,
      Math.max(0, -(x * vx + y * slope + z * vz) / (vx * vx + slope * slope + vz * vz || 1)),
    )
    if ((x + vx * closest) ** 2 + (y + slope * closest) ** 2 + (z + vz * closest) ** 2 < limit) return true
    x += vx * step
    z += vz * step
    y += slope * step
    vy += 2 * accel * step
  }
  return false
}
function conflict(lane: Lane, hit: Routed, other: Routed) {
  const p = lane.path,
    q = (other.travel ?? other.lane).path
  const delta = other.time - hit.time
  if (delta + q.at(-2)!.t < p[1].t) return false
  const r = (lane.radius + (other.travel ?? other.lane).radius) * 1.017
  for (let a = 1; a < p.length - 2; a++) {
    for (let b = 1; b < q.length - 2; b++) {
      if (overlap(p[a], p[a + 1], q[b], q[b + 1], delta, r)) return true
    }
  }
  return false
}

// Keep the authored impact times fixed. First vary the speed at the source,
// then the return arc, and finally the contact point along the wood grain.
const timing = [0, 0.027, -0.027, 0.057, -0.052, 0.091, -0.074, 0.114]
export function separateFlights(events: Routed[]) {
  let start = 0
  for (let i = 0; i < events.length; i++) {
    const hit = events[i]
    while (start < i && events[start].time < hit.time - 2.27) start++
    // Keep huge MIDI files bounded. Dense clusters still get the physical
    // key assignment and fan-out, without a quadratic search for empty space.
    if (i - start > 104) continue
    const clear = (lane: Lane) => {
      for (let j = i - 1; j >= start; j--) if (conflict(lane, hit, events[j])) return false
      return true
    }
    const lane = hit.travel ?? hit.lane
    if (clear(lane)) continue
    const path = lane.path.slice(1, -1)
    const from = path[0],
      to = path.at(-1)!,
      target = path[1]
    const rail = hit.machine === 'rail',
      rotary = hit.machine === 'kit'
    const string = hit.machine === 'large' || hit.machine === 'small'
    const positions = rail
      ? [0, 0.148, -0.148, 0.232, -0.232]
      : rotary
        ? [0, 0.058, -0.058, 0.111, -0.111]
        : string
          ? [0, 0.113, -0.102]
          : [0]
    search: for (const offset of positions) {
      if (string && offset) {
        const pad = lane.path[4]
        path[3] = { ...pad, p: pad.p.clone().add(V(-0.025, 0, offset)) }
      }
      path[1] = offset && !string ? { ...target, p: target.p.clone().add(V(0, 0, offset)) } : target
      for (const out of [0, 0.032, -0.03, 0.068, -0.052, 0.098, -0.082]) {
        if (to.t + out <= path.at(-2)!.t + 0.12) continue
        path[path.length - 1] = { ...to, t: to.t + out }
        for (const lead of timing) {
          path[0] = { ...from, t: from.t - lead, gravity: rotary && offset ? 27 + offset * 62 : from.gravity }
          const trial = flight(path, lane.radius)
          if (clear(trial)) {
            hit.travel = trial
            break search
          }
        }
      }
    }
  }
}
