// Diagnostic rules and roast baselines. Edit this file to tune the suggestions.
// How app.js uses it: sort by priority (1 = prep/hardware, 2 = heat/seal, 3 = extraction/grind),
// take the first rule whose conditions match the brew's tags, and show its actions.
const BREW_RULES = {
  equipment: {
    brewer: '6-cup Diego Moka Pot',
    grinder: 'Baratza Encore',
    typical_grind_range: [10, 16],
  },
  roast_baselines: {
    light: { water_temp_c: [95, 100], grind_bias: [10, 12], heat: 'very_low' },
    medium: { water_temp_c: [85, 95], grind_bias: [12, 14], heat: 'low_medium' },
    dark: { water_temp_c: [60, 80], grind_bias: [14, 16], heat: 'low_pull_early' },
  },
  // Nominal water capacity by pot "cup" size (a cup here is ~50 ml). Baskets and valve lines vary by model.
  pot_sizes_ml: { 1: 60, 3: 150, 6: 300, 9: 450, 12: 650 },
  // Notes by pot material. rule_tips are extra lines added to a suggestion when that rule matches.
  // These are inferences from general guidance (aluminum heats fast; stainless holds heat), not measured.
  pot_materials: {
    Aluminum: {
      note: 'Heats fast, so stay near the stove and lower the flame early. Needs an adapter on induction.',
      rule_tips: {
        sputtered_early: 'Aluminum heats fast: lower the flame as soon as the first drop shows.',
        bitter_tail_end: 'Aluminum heats fast and can overshoot quickly: watch the stream and pull at the first blond.',
      },
    },
    'Stainless steel': {
      note: 'Holds heat longer, so it keeps brewing after you pull it. Works on induction if the base is magnetic.',
      rule_tips: {
        sputtered_early: 'Stainless holds heat: drop the flame a little before the first drop shows.',
        bitter_tail_end: 'Stainless keeps brewing after you pull it: pull a bit earlier and cool the base right away.',
        sour_under_extracted: 'Stainless heats up slower: allow extra preheat time or start with hotter water.',
      },
    },
  },
  diagnostic_rules: [
    {
      id: 'channeling_mixed',
      priority: 1,
      conditions: { tags_all: ['sour', 'bitter'] },
      diagnosis: 'Channeling — water bypassed through a crack while over-extracting surrounding grounds.',
      primary_action: { variable: 'puck_prep', change: 'Distribute evenly by gently tapping the funnel side; do not tamp.' },
      secondary_action: { variable: 'seal', change: 'Wipe stray grounds off the basket rim before screwing shut.' },
    },
    {
      id: 'stalled_no_flow',
      priority: 1,
      conditions: { tags_any: ['no_flow', 'stalled'] },
      diagnosis: 'Choked puck or clogged filter screen.',
      primary_action: { variable: 'grind_size', delta: 2, direction: 'coarser' },
      secondary_action: { variable: 'puck_prep', change: 'Avoid packing/tamping and check the upper metal screen.' },
    },
    {
      id: 'sputtered_early',
      priority: 2,
      conditions: { tags_any: ['sputtered_early', 'violent_geyser'] },
      diagnosis: 'Heat too high or broken pressure seal.',
      primary_action: { variable: 'heat', change: 'Lower stove heat immediately once flow begins.' },
      secondary_action: { variable: 'seal', change: 'Check basket rim for grounds and inspect rubber gasket.' },
    },
    {
      id: 'bitter_low_yield',
      priority: 3,
      conditions: { tags_all: ['bitter', 'low_yield'] },
      diagnosis: 'Flow was choked, causing prolonged contact with superheated steam.',
      primary_action: { variable: 'grind_size', delta: 2, direction: 'coarser' },
      secondary_action: { variable: 'heat', change: 'Reduce heat once flow starts.' },
    },
    {
      id: 'bitter_tail_end',
      priority: 3,
      conditions: { tags_all: ['bitter'], tags_none: ['low_yield', 'sour'] },
      diagnosis: 'Over-extraction or late-stage sputtering/blonding.',
      primary_action: { variable: 'pull_timing', change: 'Pull off heat earlier (as stream turns pale/blond) and cool the base.' },
      secondary_action: { variable: 'grind_size', delta: 1, direction: 'coarser' },
    },
    {
      id: 'sour_under_extracted',
      priority: 3,
      conditions: { tags_all: ['sour'], tags_none: ['bitter'] },
      diagnosis: 'Under-extraction — water moved too fast or starting temp was too low.',
      primary_action: { variable: 'grind_size', delta: -1, direction: 'finer' },
      secondary_action: { variable: 'water_temp', change: 'Start with hotter water (off-boil for light/medium roasts) and steady low heat.' },
    },
  ],
};
