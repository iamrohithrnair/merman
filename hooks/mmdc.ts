import { contrast } from './render'

export const MAX_MERMAID_CHARS = 8000
export const canRasterize = (text: string) =>
  text.length > 0 && text.length <= MAX_MERMAID_CHARS && text.split('\n', 81).length <= 80 &&
  !/^[ \t]*(?:---|%%\s*\{)|(?:https?|file|data):|\0/im.test(text)

export const chromeOptions = JSON.stringify({
  pipe: true,
  waitForInitialPage: false,
  args: ['--no-startup-window', '--disable-background-networking', '--disable-extensions', '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-bypass-list=<-loopback>', '--proxy-server=http://127.0.0.1:9'],
})

export const mermaidMode = (background = '#ffffff') =>
  /^#[\da-f]{6}$/i.test(background) && contrast(background, '#ffffff') > contrast(background, '#000000') ? 'dark' : 'default'

export const pngCommand = (folder: string, mode: string) => [
  'mmdc', '--input', '-', '--output', folder + '/diagram.png', '--puppeteerConfigFile', folder + '/chrome.json',
  ...(mode === 'dark' ? ['--theme', 'dark', '--backgroundColor', '#1e1e1e'] : []), '--scale', '2', '--quiet',
]

export const pngFailure = (detail: string, launch = false) => {
  if (launch && /ENOBUFS/.test(detail)) return { message: 'mmdc exceeded the diagnostic output limit.', stop: false }
  if (launch && /ETIMEDOUT|timed out/i.test(detail)) return { message: 'Mermaid PNG timed out. Try a smaller diagram.', stop: false }
  if (launch && /ENOENT|command not found|executable not found/i.test(detail))
    return { message: 'Cannot find mmdc or its interpreter. Check PATH and Node.js. Install mermaid-cli with npm install -g @mermaid-js/mermaid-cli if missing.', stop: true }
  if (launch && /EACCES|EPERM|permission denied/i.test(detail))
    return { message: 'Cannot run mmdc. Check executable permissions.', stop: true }
  if (launch) return { message: 'mmdc did not complete. Check mmdc --version and execution permissions.', stop: true }
  if (/parse error|syntax error|no diagram type detected/i.test(detail))
    return { message: 'mmdc could not parse this Mermaid diagram. Check the syntax and diagram type.', stop: false }
  if (/^env: .*node.*(?:no such file|not found)/im.test(detail))
    return { message: 'mmdc could not find Node.js. Check node --version and PATH.', stop: true }
  if (/^(?:Error: )?(?:Could not find (?:Chrome|Chromium)|Tried to find the browser at the configured path|Browser was not found at the configured executablePath)/im.test(detail))
    return { message: 'Puppeteer could not find its browser. Check its Chrome installation or set PUPPETEER_EXECUTABLE_PATH to the Chrome executable.', stop: true }
  if (/^(?:Error: )?Failed to launch the browser/i.test(detail.trimStart()))
    return { message: 'Puppeteer could not launch Chrome. Check browser permissions and system dependencies.', stop: true }
  return { message: 'mmdc could not render this diagram. Check it with mmdc directly.', stop: false }
}
