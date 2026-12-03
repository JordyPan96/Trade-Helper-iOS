import type { Instrument } from './types'

export function searchMatches(query: string, value: string) {
  const key = query.trim().toLowerCase()
  const flat = (text: string) => text.replace(/[\s/]/g, '')
  const haystack = value.toLowerCase()
  return haystack.includes(key) || flat(haystack).includes(flat(key))
}

export const favoriteCurrencies = ['AUD', 'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'CHF', 'SGD', 'MYR']
const tickers = [
  'AED','AFN','ALL','AMD','ANG','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BGN','BHD','BIF','BMD','BND','BOB',
  'BRL','BSD','BTN','BWP','BYN','BZD','CAD','CDF','CHF','CLP','CNY','COP','CRC','CUP','CVE','CZK','DJF','DKK','DOP',
  'DZD','EGP','ERN','ETB','EUR','FJD','FKP','GBP','GEL','GHS','GIP','GMD','GNF','GTQ','GYD','HKD','HNL','HTG','HUF',
  'IDR','ILS','INR','IQD','IRR','ISK','JMD','JOD','JPY','KES','KGS','KHR','KMF','KPW','KRW','KWD','KYD','KZT','LAK',
  'LBP','LKR','LRD','LSL','LYD','MAD','MDL','MGA','MKD','MMK','MNT','MOP','MRU','MUR','MVR','MWK','MXN','MYR','MZN',
  'NAD','NGN','NIO','NOK','NPR','NZD','OMR','PAB','PEN','PGK','PHP','PKR','PLN','PYG','QAR','RON','RSD','RUB','RWF',
  'SAR','SBD','SCR','SDG','SEK','SGD','SHP','SLE','SOS','SRD','SSP','STN','SYP','SZL','THB','TJS','TMT','TND','TOP',
  'TRY','TTD','TWD','TZS','UAH','UGX','USD','UYU','UZS','VES','VND','VUV','WST','XAF','XCD','XCG','XOF','XPF','YER',
  'ZAR','ZMW','ZWG',
]
const names = new Intl.DisplayNames(['en'], { type: 'currency' })
export const currencies = [...new Set([...favoriteCurrencies, ...tickers])]
  .map(code => ({ code, name: names.of(code) ?? code }))

const symbols = [
  'EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD',
  'GBP/AUD','EUR/AUD','EUR/JPY','GBP/JPY','AUD/JPY','CAD/JPY','CHF/JPY','NZD/JPY','EUR/GBP',
  'GBP/CAD','GBP/CHF','GBP/NZD','EUR/CAD','EUR/CHF','EUR/NZD','AUD/CAD','AUD/NZD','AUD/CHF',
  'USD/SGD','USD/HKD','USD/MYR','USD/MXN','USD/ZAR','USD/NOK','USD/SEK','USD/PLN','EUR/PLN',
  'CAD/CHF','NZD/CAD','NZD/CHF','SGD/JPY',
]
export const catalog: Instrument[] = [
  { symbol: 'XAU/USD', name: 'Gold', quote: 'USD', units: '100', step: null, minimum: null, pip: '0.01' },
  ...symbols.map(symbol => {
    const [base, quote] = symbol.split('/')
    return { symbol, name: (names.of(base) ?? base) + ' / ' + (names.of(quote) ?? quote), quote,
      units: '100000', step: null, minimum: null, pip: quote === 'JPY' ? '0.01' : '0.0001' }
  }),
]

export const riskModes = [{ value: 'percentage', label: 'Percentage' }, { value: 'fixed', label: 'Fixed Amount' }] as const
export const conditionTypes = [{ value: 'text', label: 'Text' }, { value: 'single', label: 'Single Select' },
  { value: 'multi', label: 'Multi Select' }, { value: 'number', label: 'Number' }, { value: 'boolean', label: 'Yes / No' }] as const
export const icons = [
  { value: 'layers', label: '▱' }, { value: 'candles', label: '▥' }, { value: 'trend', label: '↗' },
  { value: 'breakout', label: '⬈' }, { value: 'range', label: '≈' }, { value: 'target', label: '◎' },
] as const
