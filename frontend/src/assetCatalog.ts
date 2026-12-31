export type AssetItem = { name: string; path: string; url: string; group?: string }
export type ImageSize = { width: number; height: number }

export const CATEGORIES = {
  all: 'Вся библиотека',
  favorites: 'Избранное',
  retro: 'Крипто-ретро',
  crypto: 'Крипто и финансы',
  science: 'Наука и портреты',
  space: 'Космос',
  engineering: 'Инженерия',
  dev: 'Разработка',
  graphics: 'Графика',
  generated: 'Мои работы',
} as const

export type Category = keyof typeof CATEGORIES
type AssetCategory = Exclude<Category, 'all' | 'favorites' | 'retro'>

type Metadata = {
  title: string
  category: AssetCategory
  tags?: string
  tone?: 'amber' | 'paper' | 'violet' | 'green'
  medium?: string
  collection?: 'retro'
}

export type CatalogAsset = AssetItem & Metadata & { medium: string; search: string }

const CURATED: Record<string, Metadata> = {
  'assets/xi/ascii_bitcoin.png': { title: 'Bitcoin', category: 'crypto', tone: 'amber', tags: 'bitcoin btc биткоин биткойн биток монета криптовалюта деньги' },
  'assets/xi/ascii_einstein.png': { title: 'Альберт Эйнштейн', category: 'science', tone: 'paper', tags: 'einstein albert эйнштейн физик ученый портрет относительность' },
  'assets/xi/dots_einstein.png': { title: 'Эйнштейн · растр', category: 'science', tone: 'paper', tags: 'einstein albert эйнштейн физик ученый портрет точки' },
  'assets/xi/mono_einstein.png': { title: 'Эйнштейн · монохром', category: 'science', tone: 'paper', tags: 'einstein albert эйнштейн физик ученый портрет фото' },
  'assets/xi/dots_knight.png': { title: 'Шахматный конь', category: 'graphics', tone: 'paper', tags: 'шахматы chess knight стратегия фигура' },
  'assets/xi/ascii_ruble.png': { title: 'Российский рубль', category: 'crypto', tone: 'green', tags: 'rub ruble деньги валюта финансы' },
  'assets/xi/ascii_ruble_d.png': { title: 'Рубль · контур', category: 'crypto', tone: 'paper', tags: 'rub ruble деньги валюта финансы' },
  'assets/xi/ascii_brain.png': { title: 'Мозг в ASCII', category: 'science', tone: 'violet', tags: 'brain мышление нейро интеллект' },
  'assets/xi/art_astronaut.png': { title: 'Астронавт', category: 'space', tone: 'violet', tags: 'astronaut космонавт скафандр космонавтика' },
  'assets/xi/art_sputnik.png': { title: 'Спутник', category: 'space', tone: 'violet', tags: 'sputnik satellite орбита полет' },
  'assets/xi/art_earth_night.png': { title: 'Земля ночью', category: 'space', tone: 'violet', tags: 'earth planet планета мир глобус' },
  'assets/xi/earth.png': { title: 'Голубая планета', category: 'space', tone: 'violet', tags: 'earth земля мир глобус' },
  'assets/xi/moon.png': { title: 'Луна', category: 'space', tone: 'violet', tags: 'moon спутник планета' },
  'assets/xi/art_ssj.png': { title: 'Superjet в анфас', category: 'engineering', tags: 'ssj самолет авиация jet авиалайнер blueprint' },
  'assets/xi/art_engine.png': { title: 'Реактивный двигатель', category: 'engineering', tags: 'engine турбина самолет авиация blueprint' },
  'assets/xi/plane_dots.png': { title: 'Самолёт · растр', category: 'engineering', tone: 'paper', tags: 'plane авиация авиа' },
  'assets/xi/wire_tesseract.png': { title: 'Тессеракт', category: 'science', tone: 'violet', medium: 'Чертёж', tags: 'tesseract 4d гиперкуб геометрия математика проекция' },
  'assets/xi/wire_lorenz.png': { title: 'Аттрактор Лоренца', category: 'science', tone: 'green', medium: 'Траектория', tags: 'lorenz хаос математика динамика эффект бабочки' },
  'assets/xi/wire_pulsar.png': { title: 'Магнитное поле пульсара', category: 'space', tone: 'violet', medium: 'Чертёж', tags: 'pulsar звезда астрофизика магнитосфера' },
  'assets/xi/wire_orbit.png': { title: 'Карта орбит', category: 'space', tone: 'amber', medium: 'Чертёж', tags: 'orbital map орбита планета схема эклиптика' },
  'assets/xi/wire_ethereum.png': { title: 'Ethereum', category: 'crypto', tone: 'violet', medium: 'Чертёж', tags: 'eth эфириум этериум эфир криптовалюта ромб' },
  'assets/xi/wire_ledger.png': { title: 'Цепочка блоков', category: 'crypto', medium: 'Схема', tags: 'blockchain ledger блокчейн узлы распределенный реестр крипто' },
  'assets/xi/wire_market_depth.png': { title: 'Глубина рынка', category: 'crypto', tone: 'green', medium: 'Диаграмма', tags: 'order book market depth биржевой стакан ставки заявки bid ask рынок финансы' },
  'assets/xi/wire_mobius.png': { title: 'Лента Мёбиуса', category: 'science', tone: 'green', medium: 'Чертёж', tags: 'mobius moebius топология поверхность геометрия математика' },
  'assets/xi/wire_julia.png': { title: 'Множество Жюлиа', category: 'science', tone: 'violet', medium: 'Фрактал', tags: 'julia set множество жюлия комплексная динамика математика' },
  'assets/xi/wire_fourier.png': { title: 'Гармоники Фурье', category: 'science', medium: 'Диаграмма', tags: 'fourier сигнал синусоида волны частота спектр гармонический синтез' },
  'assets/xi/wire_saturn.png': { title: 'Кольца Сатурна', category: 'space', tone: 'amber', medium: 'Чертёж', tags: 'saturn кольца планета солнечная система' },
  'assets/xi/wire_event_horizon.png': { title: 'Горизонт событий', category: 'space', tone: 'amber', medium: 'Точечная графика', tags: 'black hole черная дыра аккреционный диск астрофизика' },
  'assets/xi/wire_voyager.png': { title: 'Зонд «Вояджер»', category: 'space', tone: 'violet', medium: 'Чертёж', tags: 'voyager вояжер аппарат антенна дальний космос nasa' },
  'assets/xi/wire_chip_die.png': { title: 'Кристалл микропроцессора', category: 'engineering', tone: 'green', medium: 'Чертёж', tags: 'chip die cpu чип процессор кремний микроэлектроника микросхема' },
  'assets/xi/retro_crt.png': { title: 'CRT-терминал', category: 'crypto', collection: 'retro', tone: 'green', medium: 'Ретро-графика', tags: 'crt монитор фосфор компьютер терминал рынок' },
  'assets/xi/retro_pixel_bitcoin.png': { title: 'Пиксельный Bitcoin', category: 'crypto', collection: 'retro', tone: 'amber', medium: 'Пиксель-арт', tags: 'bitcoin btc биткоин биткойн биток монета sprite' },
  'assets/xi/retro_wallet.png': { title: 'Аппаратный кошелёк', category: 'crypto', collection: 'retro', tone: 'violet', medium: 'Ретро-графика', tags: 'hardware wallet офлайн холодный кошелек устройство' },
  'assets/xi/retro_order_book.png': { title: 'Биржевой стакан · терминал', category: 'crypto', collection: 'retro', medium: 'Ретро-графика', tags: 'order book стакан глубина рынка заявки биржа демонстрационные данные' },
}

export const FEATURED_PATHS = [
  'assets/xi/ascii_bitcoin.png', 'assets/xi/ascii_einstein.png',
  'assets/xi/wire_ethereum.png', 'assets/xi/wire_julia.png',
  'assets/xi/wire_event_horizon.png', 'assets/xi/wire_chip_die.png',
]

const DEV_NAMES: Record<string, string> = {
  docker: 'Docker', githubactions: 'GitHub Actions', nginx: 'NGINX', nodedotjs: 'Node.js',
  python: 'Python', python_big: 'Python · крупный', react: 'React', server: 'Сервер',
  sqlite: 'SQLite', tailwindcss: 'Tailwind CSS', telegram: 'Telegram',
  typescript: 'TypeScript', vite: 'Vite', vitest: 'Vitest',
}

export function searchTerms(value: string) {
  return value.toLowerCase().replace(/ё/g, 'е').split(/[\s_.-]+/).filter(Boolean)
}

export function catalogAsset(asset: AssetItem): CatalogAsset {
  const name = asset.name.replace(/\.[^.]+$/, '')
  const label = name.replace(/^(art|ascii|mono|dots|logo|bg|px)_/, '').replace(/_/g, ' ')
  const devTitle = name.startsWith('ascii_') ? DEV_NAMES[name.slice(6)] : undefined
  const medium = /(^|_)ascii($|_)/.test(name) ? 'ASCII'
    : /(^|_)(dots|stipple|dither)($|_)/.test(name) ? 'Растр'
    : name.startsWith('mono_') ? 'Монохром'
    : name.endsWith('_blueprint') ? 'Чертёж'
    : 'Изображение'
  const generated = asset.group === 'gen'
  const category: AssetCategory = generated ? 'generated' : devTitle ? 'dev'
    : /engine|plane|helmet|apron|ssj|hellcat|gt3rs|siren/.test(name) ? 'engineering'
    : /earth|moon|planet|astronaut|sputnik/.test(name) ? 'space' : 'graphics'
  const meta: Metadata = CURATED[asset.path] ?? {
    category, title: devTitle || (label.charAt(0).toUpperCase() + label.slice(1)),
  }
  return {
    ...asset, ...meta, medium: meta.medium ?? medium,
    search: searchTerms(`${meta.title} ${asset.name} ${meta.tags ?? ''} ${meta.medium ?? medium} ${CATEGORIES[meta.category]} ${meta.collection ? CATEGORIES[meta.collection] : ''}`).join(' '),
  }
}
