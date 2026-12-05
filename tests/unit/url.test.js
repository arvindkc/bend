import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registrableDomain, siteKey, siteName, toUrl, sameDestination, displayUrl, isBlankUrl } from '../../src/lib/url.js';

test('registrableDomain handles subdomains and two-level suffixes', () => {
  assert.equal(registrableDomain('https://docs.github.com/en'), 'github.com');
  assert.equal(registrableDomain('https://www.bbc.co.uk/news'), 'bbc.co.uk');
  assert.equal(registrableDomain('https://foo.bar.example.com.au/'), 'example.com.au');
  assert.equal(registrableDomain('http://localhost:3000/x'), 'localhost');
  assert.equal(registrableDomain('http://192.168.1.1/'), '192.168.1.1');
});

test('siteKey keeps Google apps apart but merges ordinary subdomains', () => {
  assert.equal(siteKey('https://docs.google.com/document/d/1'), 'docs.google.com');
  assert.equal(siteKey('https://mail.google.com/mail/u/0'), 'mail.google.com');
  assert.equal(siteKey('https://gist.github.com/x'), 'github.com');
  assert.equal(siteKey('chrome://settings'), 'chrome');
});

test('siteName gives friendly names', () => {
  assert.equal(siteName('https://github.com/a/b'), 'GitHub');
  assert.equal(siteName('https://docs.google.com/x'), 'Google Docs');
  assert.equal(siteName('https://example.org/x'), 'Example');
});

test('toUrl distinguishes URLs from searches', () => {
  assert.equal(toUrl('github.com'), 'https://github.com');
  assert.equal(toUrl('localhost:8080/app'), 'http://localhost:8080/app');
  assert.equal(toUrl('https://x.y/z'), 'https://x.y/z');
  assert.equal(toUrl('how to cook rice'), null);
  assert.equal(toUrl('rice'), null);
});

test('sameDestination ignores protocol, www, trailing slash and hash', () => {
  assert.ok(sameDestination('https://www.example.com/a/', 'http://example.com/a#top'));
  assert.ok(!sameDestination('https://example.com/a', 'https://example.com/b'));
});

test('displayUrl and isBlankUrl', () => {
  assert.equal(displayUrl('https://www.example.com/'), 'example.com');
  assert.equal(displayUrl('https://example.com/a?b=1'), 'example.com/a?b=1');
  assert.ok(isBlankUrl('chrome://newtab/'));
  assert.ok(!isBlankUrl('https://example.com'));
});
