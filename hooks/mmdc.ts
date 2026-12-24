import { contrast } from './render'

export const MAX_MERMAID_CHARS = 8000
export const canRasterize = (text: string) =>
  text.length > 0 && text.length <= MAX_MERMAID_CHARS && text.split('\n', 81).length <= 80 &&
  !/^[ \t]*(?:---|%%\s*\{)|(?:https?|file|data):|\0/im.test(text)

export const chromeOptions = JSON.stringify({
  args: ['--disable-background-networking', '--disable-extensions', '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-bypass-list=<-loopback>', '--proxy-server=http://127.0.0.1:9'],
})

export const mermaidMode = (background = '#ffffff') =>
  /^#[\da-f]{6}$/i.test(background) && contrast(background, '#ffffff') > contrast(background, '#000000') ? 'dark' : 'default'

export const pngCommand = (folder: string, mode: string) => [
  'mmdc', '--input', '-', '--output', folder + '/diagram.png', '--puppeteerConfigFile', folder + '/chrome.json',
  ...(mode === 'dark' ? ['--theme', 'dark', '--backgroundColor', '#1e1e1e'] : []), '--scale', '2', '--quiet',
]
