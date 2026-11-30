// The precache list the build writes for the service worker (Req 10.3).
import { describe, expect, it } from 'vitest';
import { isPrecachedPublicFile, precacheManifest } from '../vite/precache-plugin.ts';

const build = (js: string): Map<string, string> =>
  new Map([
    ['index.html', '<!doctype html>'],
    ['assets/index-abc.js', js],
    ['assets/index-abc.js.map', '{}'],
    ['manifest.webmanifest', '{}'],
  ]);

describe('precacheManifest', () => {
  it('lists / for index.html and every other file except source maps', () => {
    expect(precacheManifest(build('a')).files).toEqual(['/', '/assets/index-abc.js', '/manifest.webmanifest']);
  });

  it('gives a new version when a file changes, and the same version otherwise', () => {
    expect(precacheManifest(build('a')).version).toBe(precacheManifest(build('a')).version);
    expect(precacheManifest(build('a')).version).not.toBe(precacheManifest(build('b')).version);
  });
});

describe('isPrecachedPublicFile', () => {
  it('skips the worker, notes, host rules and crawler files, and keeps the rest', () => {
    for (const name of ['sw.js', 'PRODUCT.md', '_headers', '_redirects', '.well-known/assetlinks.json']) {
      expect(isPrecachedPublicFile(name)).toBe(false);
    }
    for (const name of ['manifest.webmanifest', 'icons/icon-192.png']) {
      expect(isPrecachedPublicFile(name)).toBe(true);
    }
  });
});
