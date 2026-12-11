export const COMPANIONS = ['cat', 'hound', 'swallow', 'spirit', 'leaf', 'plane'] as const
export type Companion = typeof COMPANIONS[number]

export interface Pose {
  name: string
  duration: number
  lift: number
  tilt: number
}

const frame = (name: string, duration: number, lift = 0, tilt = 0): Pose => ({name, duration, lift, tilt})
type Clip = readonly Pose[]
const still = frame('', 1)
const walk = frame('walk', 1)
export const cycles: Record<Companion, Clip> = {
  cat: [walk], hound: [walk],
  swallow: [frame('', .875), frame('move', .25), frame('down', .25, 1), frame('move', .25)],
  spirit: [frame('', .75), frame('move', .375, -1), frame('', .5, -2), frame('move', .375, -1)],
  leaf: [frame('', 1.25, 0, -3), frame('move', 1, -1, 3), frame('', 1, 0, 1)],
  plane: [frame('', 1.75), frame('move', .75, -1, -3), frame('', 1)],
}
const specials: Record<Companion, readonly Clip[]> = {
  cat: [
    [frame('sit', .625), frame('lift', .5), frame('wash', .375), frame('lift', .375), frame('wash', .375), frame('sit', .5)],
    [frame('alert', .375), frame('stalk', .5), frame('crouch', .375, 1), frame('leap', .375, -5), frame('stalk', .25), still],
    [frame('sit', .5), frame('sit_tail', .375), frame('sit', .375), frame('sit_tail', .375), frame('blink', .375), walk],
  ],
  hound: [
    [frame('listen', .5), frame('bow', .75, 1), frame('bound', .375, -4), walk, frame('pant', .625)],
    [frame('sniff', .625, 1), frame('bow', .375), frame('sniff', .625, 2), frame('listen', .5)],
    [frame('listen', .625), frame('wag', .375), frame('listen', .375), frame('wag', .375), frame('pant', .5)],
  ],
  swallow: [
    [frame('move', .25), frame('down', .25, -1), frame('', .25, -2), frame('move', .25), frame('down', .25), still],
    [frame('move', .375, -2, -4), frame('tuck', .5, 0, 8), frame('tuck', .375, 4, 12), frame('down', .25, 3, 4), still],
    [frame('move', .25), frame('call', .375), still, frame('call', .25), frame('move', .375)],
  ],
  spirit: [
    [frame('move', .25), frame('curl', .375, 1), frame('reach', .5, -4), frame('move', .375, -2), still],
    [frame('sleep', .625), frame('curl', .5, 1), frame('sleep', .375), frame('reach', .375, -1)],
    [frame('move', .375, -1, -4), frame('reach', .5, -3, 5), frame('move', .375, -2, 3), still],
  ],
  leaf: [
    [frame('move', .375, 0, -4), frame('fold', .375, -2, -8), frame('edge', .25, -3, -9), frame('fold', .375, -2, -5), still],
    [frame('fold', .375, -1, 5), frame('move', .5, -3, 9), frame('', .625, 1, 6), still],
    [frame('move', .375, -2), frame('fold', .625, -3, -4), frame('', .75, 2, 4), still],
  ],
  plane: [
    [frame('move', .375, -1, -3), frame('bank', .625, -2, -9), frame('edge', .375, -2, -12), frame('move', .5, 0, -5), still],
    [frame('bank', .375, -1, -5), frame('', .625, -4, -8), frame('move', .5, -2, -3), still],
    [frame('move', .5, -2, 4), frame('edge', .375, 1, 9), frame('bank', .5, 4, 6), frame('', .375, 1, 2)],
  ],
}

// Each study has an anticipatory pose, the main action and a return to standing.
const studies: Record<'cat' | 'hound', readonly string[][]> = {
  cat: [
    ['lift','paw_hover','paw_bat','paw_hover','stalk'], ['shoulder_rise','back_arch','long_stretch'],
    ['sit','wash','neck_nuzzle','paw_tuck'], ['alert','shoulder_rise','paw_hover','paw_touch'],
    ['stalk','nose_low','scent_air'], ['alert','ear_turn','chin_up'],
    ['lift','paw_touch','nose_paw'], ['stalk','paw_reach','land_soft'],
    ['alert','back_arch','tail_high'], ['crouch','long_stretch','stalk'],
    ['sit','paw_tuck','chin_rest'], ['sit','curl','look_over'],
    ['sit','flank_groom','wash'], ['lift','ear_wash','lift'],
    ['tail_high','tail_hook','alert'], ['sit','look_over','ear_turn'],
    ['crouch','spring_load','leap','land_soft'], ['alert','shake_dry','tail_hook'],
    ['sit','tail_hook','sit_tail'], ['sit','lift','nose_paw','paw_tuck'], ['stalk','ear_turn','paw_touch'],
    ['sit','look_over','flank_groom'], ['chin_rest','ear_turn','scent_air'], ['lift','paw_reach','nose_paw'],
    ['tail_high','back_arch','long_stretch'],
  ],
  hound: [
    ['listen','ear_prick','scent_air','nose_trace'], ['bow','play_invite','bound','land_soft'],
    ['sit','lie','foreleg_fold','chin_rest'], ['sniff','nose_trace','paw_touch','ear_prick'],
    ['sniff','nose_low','scent_air'], ['listen','ear_turn','chin_up'],
    ['paw_touch','nose_paw','pant'], ['bow','paw_reach','land_soft'],
    ['alert','back_arch','tail_high'], ['bow','long_stretch','pant'],
    ['lie','paw_tuck','chin_rest'], ['sit','lie','curl','lie'],
    ['sit','flank_groom','look_over'], ['sit','ear_scratch','sit'],
    ['tail_high','tail_hook','wag'], ['sit','look_over','ear_turn'],
    ['bow','spring_load','bound','land_soft'], ['listen','shake_dry','wag'],
    ['sit','tail_hook','wag'], ['lie','chin_rest','ear_turn'], ['sniff','nose_low','paw_touch'],
    ['sit','look_over','flank_groom'], ['listen','scent_air','wag'], ['bow','paw_reach','paw_tuck'],
    ['tail_high','back_arch','long_stretch'],
  ],
}
export const behaviours: Record<Companion, readonly Clip[]> = {...specials}
for (const role of ['cat','hound'] as const) {
  behaviours[role] = [...specials[role], ...studies[role].map(study => study.map((pose, i) =>
    frame(pose, pose === 'leap' || pose === 'bound' ? .38 : i === 1 ? .85 : .48,
          pose === 'leap' || pose === 'bound' ? -5 : 0)))]
}

const flights = [
  ['high','soar','sail'], ['dip','swoop','recover'], ['level','skim','rise'], ['skate','sweep','spread'],
  ['rise','roll','recover'], ['low','skim','flare'], ['check','spread','sail'], ['sail','taper','soar'],
  ['soar','high','dip'], ['sweep','break','recover'], ['low','swoop','rise'], ['flare','level','skate'],
  ['sail','roll','taper','spread'], ['rise','high','soar'], ['skim','check','flare'], ['dip','low','level'],
  ['spread','sail','skate'], ['break','taper','recover'], ['high','sweep','rise'],
  ['level','dip','swoop','flare'], ['recover','spread','soar'],
]
const signatureFlights = {
  swallow: [['half_tuck','wing_catch','climb_beat'], ['climb_beat','fan_brake','soar'],
            ['skim','half_tuck','spread'], ['wing_catch','climb_beat','sail']],
  spirit: [['bud_close','wing_cup','bud_open'], ['bud_open','root_trail','move'],
           ['wing_cup','root_trail','reach'], ['bud_close','sleep','bud_open']],
  leaf: [['cup','wind_catch','spread'], ['wind_catch','rim_curl','stem_lead'],
         ['stem_lead','rim_curl','cup'], ['cup','wind_catch','sail']],
  plane: [['bank_in','knife_edge','level_out'], ['nose_trim','rise','level_out'],
          ['level_out','bank_in','nose_trim'], ['bank_in','knife_edge','recover']],
}
for (const role of ['swallow','spirit','leaf','plane'] as const) {
  behaviours[role] = [...specials[role], ...[...flights,...signatureFlights[role]].map(maneuver => maneuver.map((pose, i) =>
    frame(pose, i === 1 ? .72 : .44, ['high','soar','rise'].includes(pose) ? -3 : pose === 'low' ? 2 : 0)))]
}

function duration(clip: Clip): number {
  return clip.reduce((sum, pose) => sum + pose.duration, 0)
}

function sample(clip: Clip, time: number): Pose {
  for (const pose of clip) {
    if (time < pose.duration) return pose
    time -= pose.duration
  }
  return clip[clip.length - 1]
}

// Specials use a shuffled bag, so each behaviour appears before any is repeated.
export class CompanionAnimator {
  private role: Companion | null = null
  private bag: number[] = []
  private previous = -1
  private next = 0
  private started = 0
  private clip: Clip | null = null

  constructor(private readonly random: () => number = Math.random) {}

  sample(role: Companion, time: number): Pose {
    if (this.role !== role) {
      this.role = role
      this.bag = []
      this.previous = -1
      this.clip = null
      this.next = time + 4 + this.random() * 2
    }
    if (time >= this.next) {
      if (!this.bag.length) this.bag = behaviours[role].map((_, i) => i)
      const choices = this.bag.filter(i => i !== this.previous)
      const index = choices[Math.floor(this.random() * choices.length)] ?? this.bag[0]
      this.previous = index
      this.bag.splice(this.bag.indexOf(index), 1)
      const picked = behaviours[role][index]
      this.clip = role === 'cat' || role === 'hound' ? [frame('brake', .375), ...picked] : picked
      this.started = time
      this.next = time + duration(this.clip) + 4 + this.random() * 3
    }
    if (this.clip && time - this.started < duration(this.clip)) return sample(this.clip, time - this.started)
    return sample(cycles[role], time % duration(cycles[role]))
  }
}
