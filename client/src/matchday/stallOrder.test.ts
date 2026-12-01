import { describe, expect, it } from 'vitest'
import { MATCHDAY_PHASES } from '../../../shared/matchday'
import { CHICKEN_MENUS } from '../../../shared/venueOrders'
import { PUB_ITEMS } from '../../../shared/pubGames'
import { changeQuantity, cleanMarkName, cleanMarkNumber, FOOD_MENU, foodMenuFor, foodOptionsFor, foodSlots, freshOrder, goodsFor, goodsReward, LAST_STEP,
  MARKING_PRICE, markingOf, MAX_QUANTITY, nextStep, ORDER_STEPS, orderTotal, pickItem, previousStep, splitShare, toggleOption, withObject, won } from './stallOrder'

describe('order steps', () => {
  it('uses the same five-step frame for the truck and the stall', () => {
    expect(ORDER_STEPS.truck).toHaveLength(LAST_STEP)
    expect(ORDER_STEPS.stall).toHaveLength(LAST_STEP)
  })

  it('starts on the shop step and moves on only once an item is chosen', () => {
    const start = freshOrder('truck', 'pre')
    expect(start.step).toBe(1)
    expect(nextStep(start)).toBe(start)
    const chosen = pickItem(start, 'half')
    expect(chosen.step).toBe(2)
    expect(nextStep(nextStep(nextStep(chosen))).step).toBe(LAST_STEP)
  })

  it('goes back from steps 2-4 but not from the hand-off', () => {
    const chosen = pickItem(freshOrder('stall', 'pre'), 'jersey')
    expect(previousStep(chosen).step).toBe(1)
    const done = { ...chosen, step: LAST_STEP }
    expect(previousStep(done)).toBe(done)
    expect(nextStep(done)).toBe(done)
  })

  it('clears the options of the previous item when another item is picked', () => {
    const first = toggleOption(changeQuantity(pickItem(freshOrder('truck', 'pre'), 'fried'), 2), 'fries')
    const second = pickItem({ ...first, step: 1 }, 'set')
    expect(second).toMatchObject({ item: 'set', quantity: 1, options: [] })
  })
})

describe('food truck', () => {
  it('sells no alcohol', () => {
    for (const item of FOOD_MENU) expect(item.name + item.desc).not.toMatch(/맥주|치맥|소주|하이볼|beer/i)
  })

  it('offers a recommended delivery time in every matchday phase, chosen by default', () => {
    for (const phase of MATCHDAY_PHASES) {
      const slots = foodSlots(phase)
      expect(slots[0].recommended, phase).toBe(true)
      expect(freshOrder('truck', phase).fulfilment).toBe(slots[0].id)
      expect(new Set(slots.map(slot => slot.id)).size).toBe(slots.length)
    }
    expect(foodSlots('pre')[0].id).toBe('kickoff')
    expect(foodSlots('live')[0].id).toBe('halftime')
  })

  it('prices the menu with its extras per unit', () => {
    let order = pickItem(freshOrder('truck', 'pre'), 'half')
    expect(orderTotal('truck', order, 'anfield')).toBe(21000)
    order = changeQuantity(toggleOption(toggleOption(order, 'boneless'), 'fries'), 1)
    expect(orderTotal('truck', order, 'anfield')).toBe((21000 + 2000 + 3000) * 2)
    expect(orderTotal('truck', toggleOption(order, 'fries'), 'anfield')).toBe((21000 + 2000) * 2)
  })

  it('keeps the quantity between 1 and the limit', () => {
    let order = pickItem(freshOrder('truck', 'pre'), 'fried')
    expect(changeQuantity(order, -1).quantity).toBe(1)
    for (let i = 0; i < 20; i++) order = changeQuantity(order, 1)
    expect(order.quantity).toBe(MAX_QUANTITY)
  })

  it('splits a group order evenly, rounded up to 100 won', () => {
    expect(splitShare(26000, 4)).toBe(6500)
    expect(splitShare(21000, 4)).toBe(5300)
    expect(splitShare(21000, 0)).toBe(21000)
  })
})

describe('merchandise stall', () => {
  it('sells at each ground only the items its fans can wear there', () => {
    expect(goodsFor('anfield').map(item => item.id)).toEqual(['jersey', 'muffler', 'cap'])
    expect(goodsFor('old-trafford').map(item => item.id)).toEqual(['jersey', 'cap', 'flag'])
    expect(goodsFor('emirates').map(item => item.id)).toEqual(['jersey', 'muffler', 'cap', 'flag'])
    expect(goodsFor('tottenham').map(item => item.id)).toEqual(['jersey', 'muffler', 'cap', 'flag'])
  })

  it('maps every item to the avatar item it gives', () => {
    expect(goodsReward('jersey', 'anfield')).toEqual({ kind: 'team' })
    expect(goodsReward('cap', 'anfield')).toEqual({ kind: 'hat' })
    expect(goodsReward('muffler', 'anfield')).toEqual({ kind: 'equip', equipment: 'scarf' })
    expect(goodsReward('flag', 'old-trafford')).toEqual({ kind: 'equip', equipment: 'flag-stripes' })
    expect(goodsReward('muffler', 'old-trafford')).toBeUndefined()
  })

  it('adds the marking price to shirts only', () => {
    const shirt = pickItem(freshOrder('stall', 'pre'), 'jersey')
    expect(orderTotal('stall', shirt, 'anfield')).toBe(89000)
    expect(orderTotal('stall', changeQuantity({ ...shirt, marking: 'p7' }, 1), 'anfield')).toBe((89000 + MARKING_PRICE) * 2)
    const cap = { ...pickItem(freshOrder('stall', 'pre'), 'cap'), marking: 'p7' }
    expect(orderTotal('stall', cap, 'anfield')).toBe(32000)
  })

  it('cleans own-name markings to ten capital letters and two digits', () => {
    expect(cleanMarkName('kim<script>12 min-jae!')).toBe('KIMSCRIPT ')
    expect(cleanMarkName('손흥민')).toBe('')
    expect(cleanMarkNumber('a7b12')).toBe('71')
    expect(markingOf({ marking: 'none', markName: 'KIM', markNumber: '7' })).toEqual({ name: '', number: '' })
    expect(markingOf({ marking: 'p10', markName: '', markNumber: '' })).toEqual({ name: 'PLAYER', number: '10' })
    expect(markingOf({ marking: 'mine', markName: '', markNumber: '' })).toEqual({ name: 'MY NAME', number: '00' })
    expect(markingOf({ marking: 'mine', markName: 'KIM', markNumber: '12' })).toEqual({ name: 'KIM', number: '12' })
  })
})

describe('chicken shop', () => {
  it('sells the table bell\'s own menu and prices it like any other food', () => {
    expect(foodMenuFor('chicken-shop').map(item => item.id)).toEqual([...CHICKEN_MENUS])
    expect(foodMenuFor('anfield')).toBe(FOOD_MENU)
    for (const item of foodMenuFor('chicken-shop')) expect(item.name + item.desc).not.toMatch(/맥주|치맥|소주|beer/i)
    const order = toggleOption(pickItem(freshOrder('truck', 'pre'), 'pa'), 'cola')
    expect(orderTotal('truck', order, 'chicken-shop')).toBe(21000 + 2500)
  })

  it('sells indoors only what a fan can wear there: the kit and the cap', () => {
    expect(goodsFor('chicken-shop').map(item => item.id)).toEqual(['jersey', 'cap'])
  })
})

describe('pub', () => {
  it('sells plates the bar also serves, with no alcohol, priced with the pub\'s own extras', () => {
    for (const item of foodMenuFor('corner-flag')) {
      expect(PUB_ITEMS as readonly string[]).toContain(item.id)
      expect(item.name + item.desc).not.toMatch(/맥주|에일|라거|파인트|beer|ale/i)
    }
    expect(foodOptionsFor('corner-flag').map(option => option.id)).toContain('mushy-peas')
    expect(foodOptionsFor('anfield')).not.toBe(foodOptionsFor('corner-flag'))
    const order = toggleOption(pickItem(freshOrder('truck', 'pre'), 'fish-chips'), 'mushy-peas')
    expect(orderTotal('truck', order, 'corner-flag')).toBe(16000 + 2000)
  })

  it('sells the kit, the cap and a scarf that is hung on the beams', () => {
    expect(goodsFor('corner-flag').map(item => item.id)).toEqual(['jersey', 'muffler', 'cap'])
    expect(goodsReward('muffler', 'corner-flag')).toEqual({ kind: 'hang' })
    expect(goodsReward('muffler', 'chicken-shop')).toBeUndefined()
  })
})

describe('wording', () => {
  it('formats won and picks the object particle by the final consonant', () => {
    expect(won(89000)).toBe('₩89,000')
    expect(withObject('응원 스카프')).toBe('응원 스카프를')
    expect(withObject('리버풀 홈 유니폼')).toBe('리버풀 홈 유니폼을')
    expect(withObject('응원 캡')).toBe('응원 캡을')
  })
})
