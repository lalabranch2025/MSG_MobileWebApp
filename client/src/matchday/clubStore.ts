import { EQUIPMENT_LABELS, type Equipment } from '../../../shared/matchday'

/** 을 after a final consonant, 를 after a vowel: '치킨 응원봉을', '태극기를'. */
const objectParticle = (word: string) => ((word.charCodeAt(word.length - 1) - 0xac00) % 28 ? '을' : '를')

/** The club store's greeting: fans who entered without a prop are offered one, others a change. */
export function storeGreeting(worn: Equipment | null | undefined) {
  if (!worn) return '빈손으로 오셨네요! 오늘 응원에 들고 갈 소품을 하나 골라 보세요.'
  const label = EQUIPMENT_LABELS[worn]
  return `지금 ${label}${objectParticle(label)} 들고 계시네요. 다른 소품으로 바꿔 드릴까요?`
}
