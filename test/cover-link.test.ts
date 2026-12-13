import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  coverFileName, fitSize, imageSize, imageUrlInHtml, isAllowed, isForbiddenHost, kindOf, normalizeLink, oembedUrl, parseOEmbed, videoOf, youtubeThumbnails,
} from '../src/core/literature/cover-link.ts'

test('normalizeLink: ohne Schema wird https, sonst nur http/https', () => {
  assert.equal(normalizeLink(' youtube.com/watch?v=abcdefg ')?.href, 'https://youtube.com/watch?v=abcdefg')
  assert.equal(normalizeLink('<https://x.de/a.png>')?.href, 'https://x.de/a.png')
  assert.equal(normalizeLink('file:///etc/passwd'), null)
  assert.equal(normalizeLink('mailto:a@b.de'), null)
  assert.equal(normalizeLink('zwei wörter'), null)
  assert.equal(normalizeLink(''), null)
})

test('isAllowed: keine lokalen oder privaten Adressen', () => {
  for (const bad of ['http://localhost/', 'http://127.0.0.1/', 'http://0x7f.1/', 'http://2130706433/', 'http://10.1.2.3/',
    'http://192.168.0.1/', 'http://172.20.0.1/', 'http://169.254.1.1/', 'http://[::1]/', 'http://[fe80::1]/', 'http://[fd00::1]/',
    'http://[::ffff:127.0.0.1]/', 'http://drucker.local/', 'http://x.internal/', 'http://0.0.0.0/', 'http://100.64.0.1/']) {
    assert.equal(isAllowed(new URL(bad)), false, bad)
  }
  for (const ok of ['https://example.com/a.jpg', 'http://8.8.8.8/', 'https://[2001:db8::1]/', 'https://172.32.0.1/']) {
    assert.equal(isAllowed(new URL(ok)), true, ok)
  }
})

test('kindOf: Content-Type, sonst die ersten Bytes', () => {
  const bytes = (...b: number[]) => new Uint8Array(b)
  assert.deepEqual(kindOf('image/jpeg; charset=x', bytes()), { kind: 'image', ext: 'jpg' })
  assert.deepEqual(kindOf('application/pdf', bytes()), { kind: 'pdf' })
  assert.deepEqual(kindOf('text/html; charset=utf-8', bytes()), { kind: 'html' })
  assert.deepEqual(kindOf('application/octet-stream', bytes(0x89, 0x50, 0x4e, 0x47)), { kind: 'image', ext: 'png' })
  assert.deepEqual(kindOf(null, new TextEncoder().encode('%PDF-1.7')), { kind: 'pdf' })
  assert.deepEqual(kindOf('', new TextEncoder().encode('  <!DOCTYPE html><html>')), { kind: 'html' })
  assert.deepEqual(kindOf('application/zip', bytes(0x50, 0x4b)), { kind: 'other' })
})

test('videoOf: YouTube in allen Formen, Vimeo', () => {
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=10', 'https://m.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ']) {
    assert.deepEqual(videoOf(new URL(u)), { provider: 'youtube', id: 'dQw4w9WgXcQ' }, u)
  }
  assert.deepEqual(videoOf(new URL('https://vimeo.com/channels/staff/123456789')), { provider: 'vimeo', id: '123456789' })
  assert.equal(videoOf(new URL('https://example.com/watch?v=dQw4w9WgXcQ')), null)
  assert.deepEqual(youtubeThumbnails('abcdefg'), ['https://img.youtube.com/vi/abcdefg/maxresdefault.jpg', 'https://img.youtube.com/vi/abcdefg/hqdefault.jpg'])
  assert.equal(oembedUrl(new URL('https://youtu.be/abcdefg'))?.startsWith('https://www.youtube.com/oembed?format=json&url='), true)
})

test('parseOEmbed: Titel, Kanal, Vorschaubild', () => {
  assert.deepEqual(parseOEmbed('{"title":" Warum ","author_name":"Kanal","thumbnail_url":"https://i.vimeocdn.com/x.jpg"}'),
    { title: 'Warum', author: 'Kanal', thumbnail: 'https://i.vimeocdn.com/x.jpg' })
  assert.equal(parseOEmbed('kaputt'), null)
  assert.equal(parseOEmbed('{}'), null)
})

test('imageUrlInHtml: og:image vor twitter:image vor image_src, relativ aufgelöst', () => {
  const base = new URL('https://seite.de/artikel/1')
  assert.equal(imageUrlInHtml('<meta name="twitter:image" content="/t.jpg"><meta property="og:image" content="/og.jpg?a=1&amp;b=2">', base), 'https://seite.de/og.jpg?a=1&b=2')
  assert.equal(imageUrlInHtml('<link rel="image_src" href="bild.png">', base), 'https://seite.de/artikel/bild.png')
  assert.equal(imageUrlInHtml('<base href="https://cdn.de/x/"><meta property="og:image" content="a.jpg">', base), 'https://cdn.de/x/a.jpg')
  assert.equal(imageUrlInHtml('<script>var s = \'<meta property="og:image" content="/falsch.jpg">\'</script><body>', base), null)
  assert.equal(imageUrlInHtml('<meta property="og:image" content="javascript:alert(1)">', base), null)
  assert.equal(imageUrlInHtml('<meta content=\'/a>b.jpg\' property=\'og:image\'>', base), 'https://seite.de/a%3Eb.jpg')
})

test('coverFileName und fitSize', () => {
  assert.equal(coverFileName('Was: ist/das? [1]', 'jpg'), 'Cover Was ist das 1.jpg')
  assert.equal(coverFileName('', 'png'), 'Cover.png')
  assert.deepEqual(fitSize(3200, 1600, 1600), { width: 1600, height: 800 })
  assert.deepEqual(fitSize(800, 600, 1600), { width: 800, height: 600 })
})

test('Prüfung: Namen ohne Punkt und Heimnetz-Endungen sind lokal', () => {
  for (const h of ['router', 'nas', 'fritz.box', 'drucker.lan', 'wiki.intranet', 'x.corp', 'y.private']) assert.equal(isForbiddenHost(h), true, h)
  assert.equal(isForbiddenHost('example.com'), false)
})

test('Prüfung: 198.18/15 und IPv6-Übergänge mit privater IPv4 sind gesperrt', () => {
  assert.equal(isForbiddenHost('198.18.0.1'), true)
  assert.equal(isForbiddenHost('198.19.255.1'), true)
  assert.equal(isForbiddenHost('[64:ff9b::7f00:1]'), true)
  assert.equal(isForbiddenHost('[2002:c0a8:0101::1]'), true)
  assert.equal(isForbiddenHost('[64:ff9b::808:808]'), false)
})

test('Prüfung: oEmbed-Titel und Kanal ohne Zeilenumbrüche und Steuerzeichen', () => {
  const o = parseOEmbed(JSON.stringify({ title: 'A\nB C', author_name: 'Bob\ncover: x\n---\r\n# t‮' }))
  assert.equal(o?.title, 'A B C')
  assert.equal(o?.author, 'Bob cover: x --- # t')
})

test('Prüfung: Dateiname schneidet kein Emoji entzwei, ohne unsichtbare Zeichen', () => {
  const name = coverFileName(`${'a'.repeat(59)}😀 mehr`, 'jpg')
  assert.equal(name, `Cover ${'a'.repeat(59)}😀.jpg`)
  assert.equal(coverFileName('A‮b​c', 'png'), 'Cover Abc.png')
})

test('Prüfung: Bildgröße aus dem Dateikopf', () => {
  const png = new Uint8Array(32)
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x75, 0x30, 0, 0, 0x75, 0x30])
  assert.deepEqual(imageSize(png), { width: 30000, height: 30000 })
  const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x10, 0x00, 0x20, 0x00])
  assert.deepEqual(imageSize(gif), { width: 16, height: 32 })
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x01, 0x00, 0x02, 0x00, 3])
  assert.deepEqual(imageSize(jpg), { width: 512, height: 256 })
  assert.equal(imageSize(new Uint8Array([1, 2, 3])), null)
})
