/* Run with npm run icons:theme. The launcher and Windows icons share the same mark. */
const { app, BrowserWindow, nativeImage } = require('electron')
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

// Colorways taken from the supplied SVG logo variants.
const colorways = {
  verde: {
    bg: ['#001201', '#012501'],
    aro: ['#4fca47', '#68df56'],
    cupula: ['#53cb48', '#62db52'],
    aleta: ['#1e922b', '#21932e']
  },
  naranja: {
    bg: ['#180a00', '#391b00'],
    aro: ['#da7e2b', '#fa9a3c'],
    cupula: ['#dc7f2f', '#f89538'],
    aleta: ['#844611', '#874911']
  },
  azul: {
    bg: ['#001017', '#002934'],
    aro: ['#00b6da', '#00cae8'],
    cupula: ['#00b9db', '#00c7e5'],
    aleta: ['#007594', '#007897']
  },
  violeta: {
    bg: ['#0d001c', '#21053c'],
    aro: ['#8b42f8', '#a85cfa'],
    cupula: ['#8841f2', '#a655fc'],
    aleta: ['#4c1bb8', '#4d18bc']
  },
  blanco: {
    bg: ['#09090a', '#1b1a1a'],
    aro: ['#9c9c9f', '#cdccce'],
    cupula: ['#aaaaad', '#d1cfd1'],
    aleta: ['#474748', '#4a4a4c']
  },
  rojo: {
    bg: ['#150002', '#320006'],
    aro: ['#e2263c', '#f22e46'],
    cupula: ['#e92941', '#f12b44'],
    aleta: ['#880a1c', '#890b1d']
  }
}

// The active logo colorway follows the launcher theme.
const themeColorways = {
  aurora: 'verde',
  nether: 'naranja',
  sculk: 'azul',
  end: 'violeta',
  monochrome: 'blanco',
  redstone: 'rojo',
  copper: 'naranja'
}

const gradients = {
  bg: { x1: 209.4, y1: 298.5, x2: 92, y2: 2 },
  aro: { x1: 247.5, y1: 209.9, x2: 50.5, y2: 167.1 },
  cupula: { x1: 241.8, y1: 94.2, x2: 132.6, y2: 85.7 },
  aleta: { x1: 205.4, y1: 188.3, x2: 217, y2: 196.8 }
}

const sizes = [16, 24, 32, 48, 64, 128, 256]
const shapes = JSON.parse(readFileSync(join(__dirname, '..', 'src', 'shared', 'pleton-mark.json'), 'utf8'))

function makeSvg(colorway) {
  const defs = Object.entries(colorway).map(([tone, [from, to]]) => {
    const { x1, y1, x2, y2 } = gradients[tone]
    return `<linearGradient id="${tone}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`
  }).join('')
  const paths = shapes.map(({ tone, d }) => `<path fill="url(#${tone})" d="${d}"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 312 298" preserveAspectRatio="xMidYMid meet"><defs>${defs}</defs>${paths}</svg>`
}

function buildIco(image) {
  const entries = sizes.map((size) => ({ size, png: image.resize({ width: size, height: size, quality: 'best' }).toPNG() }))
  const header = Buffer.alloc(6 + entries.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(entries.length, 4)
  let offset = header.length
  entries.forEach(({ size, png }, index) => {
    const position = 6 + index * 16
    header.writeUInt8(size === 256 ? 0 : size, position)
    header.writeUInt8(size === 256 ? 0 : size, position + 1)
    header.writeUInt16LE(1, position + 4)
    header.writeUInt16LE(32, position + 6)
    header.writeUInt32LE(png.length, position + 8)
    header.writeUInt32LE(offset, position + 12)
    offset += png.length
  })
  return Buffer.concat([header, ...entries.map(({ png }) => png)])
}

async function generate() {
  const output = join(process.cwd(), 'build')
  const themes = join(output, 'icons')
  mkdirSync(themes, { recursive: true })
  const window = new BrowserWindow({ show: false, width: 512, height: 512 })
  try {
    await window.loadURL('data:text/html,<html><body></body></html>')
    for (const [theme, colorwayName] of Object.entries(themeColorways)) {
      const svg = 'data:image/svg+xml;base64,' + Buffer.from(makeSvg(colorways[colorwayName])).toString('base64')
      const png = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 512;
          canvas.getContext('2d').drawImage(image, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        };
        image.onerror = reject;
        image.src = ${JSON.stringify(svg)};
      })`)
      const image = nativeImage.createFromDataURL(png)
      const ico = buildIco(image)
      writeFileSync(join(themes, `theme-${theme}.ico`), ico)
      if (theme === 'aurora') {
        writeFileSync(join(output, 'icon.png'), image.toPNG())
        writeFileSync(join(output, 'icon.ico'), ico)
      }
      console.log(`Generado ${theme} (${colorwayName})`)
    }
  } finally {
    window.destroy()
  }
}

app.whenReady().then(generate).then(() => app.quit()).catch((error) => {
  console.error(error)
  app.exit(1)
})
