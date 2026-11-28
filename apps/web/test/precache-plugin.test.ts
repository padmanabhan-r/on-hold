// The precache list the build writes for the service worker (Req 10.3).
import { describe, expect, it } from 'vitest';
import { precacheManifest } from '../vite/precache-plugin.ts';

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
