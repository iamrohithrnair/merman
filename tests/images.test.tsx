import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { chromeOptions } from '../hooks/mmdc'
import { recordToasts, runResult } from './clipboard-env'
import { showcaseText } from '../hooks/help'
import { fitImage, imageFile } from '../hooks/latex'
import { parse } from '../hooks/markdown'
import { PRESETS } from '../hooks/presets'

const PNG_160x80 = 'iVBORw0KGgoAAAANSUhEUgAAAKAAAABQAQAAAAC2JkOZAAAAFklEQVR42mNgGAWjYBSMglEwCgYeAAAGkAAB8Q2GVgAAAABJRU5ErkJggg=='
const KITTY = { TERM: 'xterm-kitty', HOME: '/home/me' }

const reply = (text: string) => ({
  plugin: 'merman',
  component: 'AssistantMessage' as const,
  props: { text, isFirstOfReply: true },
  viewport: { columns: 120, rows: 40 },
  surface: 'terminal' as const,
})

const files = (on: On, found: Record<string, string> = {}, kinds: Record<string, 'file' | 'other'> = {}) => {
  const reads: string[] = []
  const unix = (path: string) => path.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
  on('fs.stat', (_, e) => {
    const path = unix(e.path)
    return path in found || path in kinds ? { value: { kind: kinds[path] ?? 'file', size: ((found[path] ?? '').length * 3) / 4, mtimeMs: 0, isLink: false } } : { deny: `no such file ${path}` }
  })
  on('fs.read', (_, e) => {
    const path = unix(e.path)
    reads.push(path)
    return path in found ? { value: { base64: found[path]! } } : { deny: `no such file ${path}` }
  })
  return reads
}

test('a local PNG on its own line draws as an image in kitty', async ($, on) => {
  mock.env(on, KITTY)
  const reads = files(on, { '/home/me/shot.png': PNG_160x80 })

  const ui = await $.ui.mount(reply('Here:\n\n![the screenshot](~/shot.png)'))

  const image = await ui.find({ type: 'Image' })
  expect(image?.props.alt).toBe('the screenshot')
  expect(image?.props.source).toEqual({ png: PNG_160x80 })
  expect(Number(image?.props.columns) / Number(image?.props.rows)).toBe(4)
  expect(reads).toEqual(['/home/me/shot.png'])
  await ui.unmount()
})

test('a PNG data URL draws without reading a file', async ($, on) => {
  mock.env(on, KITTY)
  const reads = files(on)

  const ui = await $.ui.mount(reply(`![dot](data:image/png;base64,${PNG_160x80})`))

  expect((await ui.find({ type: 'Image' }))?.props.alt).toBe('dot')
  expect(reads).toEqual([])
  await ui.unmount()
})

test('a web image is never fetched and stays a link with its alt text', async ($, on) => {
  mock.env(on, KITTY)
  const reads = files(on)

  const ui = await $.ui.mount(reply('![build badge](https://example.com/badge.png)'))

  expect(await ui.find({ type: 'Image' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^build badge/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /!\[/ })).toBeUndefined()
  expect(reads).toEqual([])
  await ui.unmount()
})

test('other terminals show the alt text instead of the markdown', async ($, on) => {
  mock.env(on, { TERM: 'xterm-256color', HOME: '/home/me' })
  const reads = files(on, { '/home/me/shot.png': PNG_160x80 })

  const ui = await $.ui.mount(reply('![the screenshot](~/shot.png)'))

  expect(await ui.find({ type: 'Image' })).toBeUndefined()
  expect((await ui.findAll({ type: 'Text', text: /^the screenshot$/ })).map(n => n.props.color)).toContain(PRESETS['catppuccin-mocha'].link)
  expect(await ui.find({ type: 'Text', text: /!\[|shot\.png/ })).toBeUndefined()
  expect(reads).toEqual([])
  await ui.unmount()
})

test('a file that is not a PNG, or an image inside a sentence, stays text', async ($, on) => {
  mock.env(on, KITTY)
  const reads = files(on, { '/tmp/notes.txt': btoa('just some text, not a picture at all') }, { '/tmp/pipe.png': 'other' })

  for (const text of ['![notes](/tmp/notes.txt)', '![missing](/tmp/gone.png)', '![pipe](/tmp/pipe.png)', 'see ![the shot](/tmp/notes.txt) here']) {
    const ui = await $.ui.mount(reply(text))
    expect(await ui.find({ type: 'Image' })).toBeUndefined()
    await ui.unmount()
  }
  expect(reads).toEqual(['/tmp/notes.txt'])
})

const fileLinksOn = (on: On) => on('session.version', () => ({ value: { version: '2.1.289', base: '2.1.289' } }))

test('with file links on, a file:// image line still draws as an image and links nothing', async ($, on) => {
  mock.env(on, { ...KITTY, WSL_DISTRO_NAME: 'Ubuntu' })
  fileLinksOn(on)
  files(on, { '/home/me/shot.png': PNG_160x80 })

  for (const src of ['file:///home/me/shot.png', '~/shot.png', '/home/me/shot.png']) {
    const ui = await $.ui.mount(reply(`Here:\n\n![the screenshot](${src})`))
    expect((await ui.find({ type: 'Image' }))?.props.alt).toBe('the screenshot')
    expect(await ui.findAll({ type: 'Link' })).toHaveLength(0)
    await ui.unmount()
  }
})

test('with file links on, an image in a terminal without kitty graphics shows its alt text, not a hyperlink', async ($, on) => {
  mock.env(on, { TERM: 'xterm-256color', HOME: '/home/me', FORCE_HYPERLINK: '1' })
  fileLinksOn(on)
  files(on, { '/home/me/shot.png': PNG_160x80 })

  for (const text of ['![the screenshot](file:///home/me/shot.png)', 'see ![the screenshot](file:///home/me/shot.png) here']) {
    const ui = await $.ui.mount(reply(text))
    expect(await ui.find({ type: 'Image' })).toBeUndefined()
    expect(await ui.findAll({ type: 'Link' })).toHaveLength(0)
    expect((await ui.findAll({ type: 'Text', text: /^the screenshot$/ })).map(n => n.props.color)).toContain(PRESETS['catppuccin-mocha'].link)
    await ui.unmount()
  }
})

test('image sources resolve to local files or inline bytes only', async () => {
  expect(imageFile('file:///tmp/a%20b.png', '/h')).toEqual({ path: '/tmp/a b.png' })
  expect(imageFile('~/a.png', '/h')).toEqual({ path: '/h/a.png' })
  expect(imageFile('file://localhost/tmp/a.png', '/h')).toEqual({ path: '/tmp/a.png' })
  for (const src of ['file://host/share/a.png', 'file:////host/share/a.png', 'file://%2F%2Fhost/a.png', '//host/share/a.png', '\\\\host\\share\\a.png', '/\\host\\a.png', 'file:///tmp/%E0.png']) expect(imageFile(src, '/h')).toBeNull()
  expect(imageFile('docs/a.png', '/h')).toEqual({ path: 'docs/a.png' })
  for (const src of ['https://x.io/a.png', 'http://x.io/a.png', 'ftp://x.io/a.png', 'data:image/png;base64,abc', 'data:text/html;base64,PGh0bWw+PGh0bWw+PGh0bWw+PGh0bWw+PGh0bWw+']) expect(imageFile(src, '/h')).toBeNull()
  expect(fitImage({ width: 4000, height: 100 }, 80)).toEqual({ columns: 78, rows: 1 })
  expect(fitImage({ width: 400, height: 4000 }, 80).rows).toBe(20)
})

test('the demo carries an image sample', async () => {
  const blocks = parse(showcaseText([]), { numbers: false, paths: false })
  expect(blocks.some(b => b.kind === 'paragraph' && b.inline.length === 1 && b.inline[0]!.kind === 'image')).toBe(true)
})

const graph = 'flowchart LR\n  One --> Two'
const fence = (body: string) => '```mermaid\n' + body + '\n```'

const localCli = (on: On, exitCode = 0) => {
  const outputs: Record<string, string> = {}
  const calls: string[] = []
  files(on, outputs)
  on('fs.write', (_, e) => {
    if (e.text === '') delete outputs[e.path]
    return { value: undefined }
  })
  on('process.run', (_, e) => {
    const name = e.argv[e.argv.indexOf('--output') + 1]!
    if (e.argv[0] === 'mmdc' && e.argv.includes('-') && !e.argv.includes(graph)) {
      calls.push(e.init?.stdin ?? '')
      outputs[name.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')] = PNG_160x80
    }
    return { value: { exitCode, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return calls
}

test('Mermaid PNGs use stdin and reuse the same image across blocks and terminal widths', { options: { mermaidImages: true } }, async ($, on) => {
  mock.env(on, { ...KITTY, TMPDIR: '/tmp' })
  const clock = mock.clock(on)
  const calls = localCli(on)
  const text = [fence(graph), fence(graph)].join('\n\n')
  const ui = await $.ui.mount(reply(text))
  expect(await ui.find({ type: 'Image' })).toBeUndefined()
  await clock.settle()
  expect((await ui.findAll({ type: 'Image' })).map(node => node.props.alt)).toEqual([graph, graph])
  await ui.unmount()
  const resized = await $.ui.mount({ ...reply(text), viewport: { columns: 55, rows: 40 } })
  await clock.settle()
  expect((await resized.find({ type: 'Image' }))?.props.source).toEqual({ png: PNG_160x80 })
  expect(calls).toEqual([graph])
  await resized.unmount()
})

test('a failed PNG keeps text and is not retried on redraw', { options: { mermaidImages: true } }, async ($, on) => {
  mock.env(on, KITTY)
  const clock = mock.clock(on)
  const calls = localCli(on, 1)
  for (let i = 0; i < 2; i++) {
    const ui = await $.ui.mount(reply(fence(graph)))
    await clock.settle()
    expect(await ui.find({ type: 'Image' })).toBeUndefined()
    expect(await ui.find({ text: /One/ })).toBeDefined()
    await ui.unmount()
  }
  expect(calls).toEqual([graph])
})

for (const [name, options, term, text] of [
  ['default', {}, KITTY, fence(graph)],
  ['disabled', { mermaid: false, mermaidImages: true }, KITTY, fence(graph)],
  ['text terminal', { mermaidImages: true }, { TERM: 'dumb' }, fence(graph)],
  ['streaming', { mermaidImages: true }, KITTY, '```mermaid\n' + graph],
  ['external content', { mermaidImages: true }, KITTY, fence(graph + '\nclick One "https://example.org"')],
  ['oversized', { mermaidImages: true }, KITTY, fence('a'.repeat(8001))],
] as const) {
  test('Mermaid stays local without a renderer process for ' + name, { options }, async ($, on) => {
    mock.env(on, term)
    const clock = mock.clock(on)
    const calls = localCli(on)
    const ui = await $.ui.mount(reply(text))
    await clock.settle()
    expect(calls).toEqual([])
    await ui.unmount()
  })
}

test('scaled Mermaid PNGs fit the actual cell aspect ratio', () => {
  expect(fitImage({ width: 800, height: 400 }, 90, 0.6, 2)).toEqual({ columns: 40, rows: 12 })
})

for (const [reason, expected] of [
  ['spawn mmdc ENOENT', /npm install -g @mermaid-js\/mermaid-cli/],
  ['spawn mmdc EACCES', /permissions/],
  ['Error: Could not find chrome-headless-shell (ver. 158)', /PUPPETEER_EXECUTABLE_PATH/],
  ['Error: Failed to launch the browser process', /could not launch Chrome/],
  ['env: node: No such file or directory', /Node.js/],
] as const) {
  test('Mermaid reports one prerequisite failure for ' + reason, { options: { mermaidImages: true } }, async ($, on) => {
    mock.env(on, KITTY)
    const clock = mock.clock(on)
    const notices = recordToasts(on)
    let attempts = 0
    on('fs.write', () => ({ value: undefined }))
    on('process.run', () => {
      attempts++
      return reason.startsWith('spawn') ? { deny: reason } : runResult(1, reason)
    })
    const ui = await $.ui.mount(reply(fence(graph) + '\n\n' + fence(graph + ' --> Three')))
    await clock.settle()
    expect(attempts).toBe(1)
    expect(notices.length).toBe(1)
    expect(notices[0]).toMatch(expected)
    expect(await ui.find({ text: /Three/ })).toBeDefined()
    await ui.unmount()
  })
}

test('a Mermaid syntax error does not disable the next diagram or echo stderr', { options: { mermaidImages: true } }, async ($, on) => {
  mock.env(on, KITTY)
  const clock = mock.clock(on)
  const notices = recordToasts(on)
  let attempts = 0
  on('fs.write', () => ({ value: undefined }))
  on('process.run', () => {
    attempts++
    return runResult(1, 'Error: Parse error on line 1: private label')
  })
  const ui = await $.ui.mount(reply(fence(graph) + '\n\n' + fence(graph + ' --> Three')))
  await clock.settle()
  expect(attempts).toBe(2)
  expect(notices.length).toBe(1)
  expect(notices[0]).toMatch(/syntax/)
  expect(notices[0]).not.toContain('private label')
  await ui.unmount()
})

test('the browser uses a pipe tied to the renderer and skips the startup tab', () => {
  const launch = JSON.parse(chromeOptions)
  expect(launch.pipe).toBe(true)
  expect(launch.waitForInitialPage).toBe(false)
  expect(launch.args).toContain('--no-startup-window')
})
