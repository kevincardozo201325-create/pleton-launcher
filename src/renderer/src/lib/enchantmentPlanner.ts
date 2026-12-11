export type Gear = 'sword' | 'spear' | 'axe' | 'pickaxe' | 'shovel' | 'hoe' | 'bow' | 'crossbow' | 'trident' | 'mace' | 'helmet' | 'chestplate' | 'leggings' | 'boots' | 'elytra' | 'shield' | 'fishingRod' | 'shears' | 'flintAndSteel'

export interface EnchantmentDefinition {
  id: string
  max: number
  weight: 1 | 2 | 4 | 8
  gear: Gear[]
  conflicts?: string[]
}

const allTools: Gear[] = ['axe', 'pickaxe', 'shovel', 'hoe']
const armor: Gear[] = ['helmet', 'chestplate', 'leggings', 'boots']
const protectionConflicts = ['protection', 'fireProtection', 'blastProtection', 'projectileProtection']
const damageConflicts = ['sharpness', 'smite', 'baneOfArthropods']

export const GEAR: Gear[] = ['sword', 'spear', 'axe', 'pickaxe', 'shovel', 'hoe', 'bow', 'crossbow', 'trident', 'mace', 'helmet', 'chestplate', 'leggings', 'boots', 'elytra', 'shield', 'fishingRod', 'shears', 'flintAndSteel']

export const ENCHANTMENTS: EnchantmentDefinition[] = [
  { id: 'protection', max: 4, weight: 1, gear: armor, conflicts: protectionConflicts },
  { id: 'fireProtection', max: 4, weight: 2, gear: armor, conflicts: protectionConflicts },
  { id: 'blastProtection', max: 4, weight: 4, gear: armor, conflicts: protectionConflicts },
  { id: 'projectileProtection', max: 4, weight: 2, gear: armor, conflicts: protectionConflicts },
  { id: 'featherFalling', max: 4, weight: 2, gear: ['boots'] },
  { id: 'thorns', max: 3, weight: 8, gear: armor },
  { id: 'respiration', max: 3, weight: 4, gear: ['helmet'] },
  { id: 'aquaAffinity', max: 1, weight: 4, gear: ['helmet'] },
  { id: 'depthStrider', max: 3, weight: 4, gear: ['boots'], conflicts: ['frostWalker'] },
  { id: 'frostWalker', max: 2, weight: 4, gear: ['boots'], conflicts: ['depthStrider'] },
  { id: 'soulSpeed', max: 3, weight: 8, gear: ['boots'] },
  { id: 'swiftSneak', max: 3, weight: 8, gear: ['leggings'] },
  { id: 'sharpness', max: 5, weight: 1, gear: ['sword', 'spear', 'axe'], conflicts: damageConflicts },
  { id: 'smite', max: 5, weight: 2, gear: ['sword', 'spear', 'axe'], conflicts: damageConflicts },
  { id: 'baneOfArthropods', max: 5, weight: 2, gear: ['sword', 'spear', 'axe'], conflicts: damageConflicts },
  { id: 'knockback', max: 2, weight: 2, gear: ['sword', 'spear'] },
  { id: 'fireAspect', max: 2, weight: 4, gear: ['sword', 'spear'] },
  { id: 'looting', max: 3, weight: 4, gear: ['sword', 'spear'] },
  { id: 'sweepingEdge', max: 3, weight: 4, gear: ['sword'] },
  { id: 'efficiency', max: 5, weight: 1, gear: allTools },
  { id: 'silkTouch', max: 1, weight: 8, gear: allTools, conflicts: ['fortune'] },
  { id: 'fortune', max: 3, weight: 4, gear: allTools, conflicts: ['silkTouch'] },
  { id: 'unbreaking', max: 3, weight: 2, gear: [...armor, ...allTools, 'sword', 'spear', 'bow', 'crossbow', 'trident', 'mace', 'elytra', 'shield', 'fishingRod', 'shears', 'flintAndSteel'] },
  { id: 'mending', max: 1, weight: 4, gear: [...armor, ...allTools, 'sword', 'spear', 'bow', 'crossbow', 'trident', 'mace', 'elytra', 'shield', 'fishingRod', 'shears', 'flintAndSteel'], conflicts: ['infinity'] },
  { id: 'curseOfVanishing', max: 1, weight: 8, gear: [...armor, ...allTools, 'sword', 'spear', 'bow', 'crossbow', 'trident', 'mace', 'elytra', 'shield', 'fishingRod', 'shears', 'flintAndSteel'] },
  { id: 'curseOfBinding', max: 1, weight: 8, gear: armor },
  { id: 'power', max: 5, weight: 1, gear: ['bow'] },
  { id: 'punch', max: 2, weight: 4, gear: ['bow'] },
  { id: 'flame', max: 1, weight: 4, gear: ['bow'] },
  { id: 'infinity', max: 1, weight: 8, gear: ['bow'], conflicts: ['mending'] },
  { id: 'multishot', max: 1, weight: 4, gear: ['crossbow'], conflicts: ['piercing'] },
  { id: 'piercing', max: 4, weight: 1, gear: ['crossbow'], conflicts: ['multishot'] },
  { id: 'quickCharge', max: 3, weight: 2, gear: ['crossbow'] },
  { id: 'impaling', max: 5, weight: 4, gear: ['trident'] },
  { id: 'loyalty', max: 3, weight: 2, gear: ['trident'], conflicts: ['riptide'] },
  { id: 'riptide', max: 3, weight: 4, gear: ['trident'], conflicts: ['loyalty', 'channeling'] },
  { id: 'channeling', max: 1, weight: 8, gear: ['trident'], conflicts: ['riptide'] },
  { id: 'density', max: 5, weight: 2, gear: ['mace'], conflicts: ['breach'] },
  { id: 'breach', max: 4, weight: 4, gear: ['mace'], conflicts: ['density'] },
  { id: 'windBurst', max: 3, weight: 4, gear: ['mace'] },
  { id: 'lure', max: 3, weight: 4, gear: ['fishingRod'] },
  { id: 'luckOfTheSea', max: 3, weight: 4, gear: ['fishingRod'] },
  { id: 'lunge', max: 3, weight: 2, gear: ['spear'] }
]

// A book's enchantment charge is half the ordinary enchantment value, rounded
// down, with a one-level minimum. This planner assumes fresh single-enchantment books.
export function bookCharge(weight: number, level: number): number {
  return Math.max(1, Math.floor(weight / 2)) * level
}

export function workPenalty(priorUses: number): number {
  return Math.pow(2, priorUses) - 1
}

export interface PlannedStep { kind: 'combine' | 'apply'; ids: string[]; targetIds?: string[]; sacrificeIds?: string[]; cost: number }

interface BookNode { mask: number; uses: number; left?: BookNode; right?: BookNode; cost?: number }
interface BookPlan { total: number; node: BookNode }

export function planEnchantments(
  selected: Array<{ id: string; level: number }>,
  existing: Record<string, number> = {}
): { steps: PlannedStep[]; total: number } | null {
  if (!selected.length) return { steps: [], total: 0 }
  // Enumerating every book grouping grows exponentially; cap the interactive search.
  if (selected.length > 12) return null

  const byId = new Map(ENCHANTMENTS.map((enchantment) => [enchantment.id, enchantment]))
  const bookCharges = selected.map(({ id, level }) => {
    const enchantment = byId.get(id)
    return enchantment ? bookCharge(enchantment.weight, level) : Infinity
  })
  const itemCharges = selected.map(({ id, level }) => {
    const enchantment = byId.get(id)
    if (!enchantment) return Infinity
    const currentLevel = existing[id] ?? 0
    const resultingLevel = currentLevel === level
      ? Math.min(enchantment.max, currentLevel + 1)
      : Math.max(currentLevel, level)
    return bookCharge(enchantment.weight, resultingLevel)
  })
  const count = selected.length
  const fullMask = (1 << count) - 1
  const chargeSums = new Array<number>(fullMask + 1).fill(0)
  for (let mask = 1; mask <= fullMask; mask += 1) {
    const bit = mask & -mask
    const index = 31 - Math.clz32(bit)
    chargeSums[mask] = chargeSums[mask ^ bit] + bookCharges[index]
  }
  const itemChargeSums = new Array<number>(fullMask + 1).fill(0)
  for (let mask = 1; mask <= fullMask; mask += 1) {
    const bit = mask & -mask
    const index = 31 - Math.clz32(bit)
    itemChargeSums[mask] = itemChargeSums[mask ^ bit] + itemCharges[index]
  }

  // For every subset of books, retain the cheapest way to make a combined
  // book for each resulting prior-work count.
  const books: Array<Map<number, BookPlan>> = Array.from({ length: fullMask + 1 }, () => new Map())
  for (let index = 0; index < count; index += 1) {
    const mask = 1 << index
    books[mask].set(0, { total: 0, node: { mask, uses: 0 } })
  }
  for (let mask = 1; mask <= fullMask; mask += 1) {
    if ((mask & (mask - 1)) === 0) continue
    const firstBit = mask & -mask
    for (let leftMask = (mask - 1) & mask; leftMask; leftMask = (leftMask - 1) & mask) {
      if (!(leftMask & firstBit)) continue
      const rightMask = mask ^ leftMask
      if (!rightMask) continue
      const leftOptions = books[leftMask]
      const rightOptions = books[rightMask]
      for (const [leftUses, leftPlan] of leftOptions) {
        for (const [rightUses, rightPlan] of rightOptions) {
          const uses = Math.max(leftUses, rightUses) + 1
          const leftCost = workPenalty(leftUses) + workPenalty(rightUses) + chargeSums[rightMask]
          if (leftCost < 40) keepBookPlan(books[mask], uses, leftPlan.total + rightPlan.total + leftCost, {
            mask, uses, left: leftPlan.node, right: rightPlan.node, cost: leftCost
          })
          const rightCost = workPenalty(leftUses) + workPenalty(rightUses) + chargeSums[leftMask]
          if (rightCost < 40) keepBookPlan(books[mask], uses, leftPlan.total + rightPlan.total + rightCost, {
            mask, uses, left: rightPlan.node, right: leftPlan.node, cost: rightCost
          })
        }
      }
    }
  }

  interface ItemState { total: number; previousMask: number; previousSteps: number; groupMask: number; book: BookNode; applicationCost: number }
  const itemPlans: Array<Map<number, ItemState>> = Array.from({ length: fullMask + 1 }, () => new Map())
  itemPlans[0].set(0, { total: 0, previousMask: -1, previousSteps: -1, groupMask: 0, book: { mask: 0, uses: 0 }, applicationCost: 0 })
  for (let mask = 0; mask <= fullMask; mask += 1) {
    if (!itemPlans[mask].size || mask === fullMask) continue
    for (const [steps, state] of itemPlans[mask]) {
      for (let groupMask = fullMask ^ mask; groupMask; groupMask = (groupMask - 1) & (fullMask ^ mask)) {
        for (const [bookUses, bookPlan] of books[groupMask]) {
          const cost = workPenalty(steps) + workPenalty(bookUses) + itemChargeSums[groupMask]
          if (cost >= 40) continue
          const nextMask = mask | groupMask
          const nextSteps = steps + 1
          const total = state.total + bookPlan.total + cost
          const existing = itemPlans[nextMask].get(nextSteps)
          if (!existing || total < existing.total) {
            itemPlans[nextMask].set(nextSteps, {
              total, previousMask: mask, previousSteps: steps, groupMask, book: bookPlan.node, applicationCost: cost
            })
          }
        }
      }
    }
  }

  const finalState = [...itemPlans[fullMask].values()].sort((a, b) => a.total - b.total)[0]
  if (!finalState) return null
  const groups: Array<{ mask: number; book: BookNode; applicationCost: number }> = []
  let finalSteps = [...itemPlans[fullMask].entries()].find(([, state]) => state === finalState)?.[0] ?? 0
  let mask = fullMask
  while (mask) {
    const state = itemPlans[mask].get(finalSteps)
    if (!state || state.previousMask < 0) return null
    groups.push({ mask: state.groupMask, book: state.book, applicationCost: state.applicationCost })
    mask = state.previousMask
    finalSteps = state.previousSteps
  }
  groups.reverse()

  const steps: PlannedStep[] = []
  for (const group of groups) {
    flattenBookActions(group.book, selected, steps)
    steps.push({ kind: 'apply', ids: idsForMask(group.mask, selected), cost: group.applicationCost })
  }
  return { steps, total: finalState.total }
}

function keepBookPlan(target: Map<number, BookPlan>, uses: number, total: number, node: BookNode): void {
  const existing = target.get(uses)
  if (!existing || total < existing.total) target.set(uses, { total, node })
}

function idsForMask(mask: number, selected: Array<{ id: string; level: number }>): string[] {
  return selected.filter((_, index) => mask & (1 << index)).map((item) => item.id)
}

function flattenBookActions(node: BookNode, selected: Array<{ id: string; level: number }>, output: PlannedStep[]): void {
  if (!node.left || !node.right || node.cost === undefined) return
  flattenBookActions(node.left, selected, output)
  flattenBookActions(node.right, selected, output)
  output.push({
    kind: 'combine',
    ids: idsForMask(node.mask, selected),
    targetIds: idsForMask(node.left.mask, selected),
    sacrificeIds: idsForMask(node.right.mask, selected),
    cost: node.cost
  })
}

function popcount(value: number): number {
  let count = 0
  for (let remaining = value; remaining; remaining &= remaining - 1) count += 1
  return count
}
