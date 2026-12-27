import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMediaFilename,
  buildMusicFilename,
  convertDanmakuToAss,
  msToAssTime,
  selectVideoUrls,
} from '../src/modules/downloader.js';
import { buildAria2Command, buildCurlCommand } from '../src/modules/downloader-launchers.js';

test('buildMediaFilename formats template and sanitizes unsafe characters', () => {
  const media = {
    awemeId: '7345678901234567890',
    desc: '测试视频: / * ? #摄影 #旅行',
    originDesc: '测试视频: / * ?',
    tags: ['摄影', '旅行'],
    createTime: new Date('2025-05-01T12:30:00Z').getTime(),
    author: { nickname: '摄影师|小王', uid: '10086' },
  };
  const name = buildMediaFilename(media, {
    template: '{nickname}_{short_id}_{tags}_{desc}',
    maxLength: 80,
  });
  assert.ok(name.includes('摄影师_小王'));
  assert.ok(name.includes('#摄影_#旅行'));
  assert.ok(!/[\\/:*?"<>|]/.test(name));

  const aliasName = buildMediaFilename(media, {
    template: '{id}_{create_time}',
    maxLength: 80,
  });
  assert.ok(aliasName.includes('7345678901234567890'));
  assert.ok(/20250501_\d{6}/.test(aliasName));
});

test('buildMusicFilename formats audio name', () => {
  const name = buildMusicFilename({ title: '夜曲/Live', author: '周杰伦', duration: 226 });
  assert.equal(name, '周杰伦-夜曲_Live-03m46s.mp3');
});

test('selectVideoUrls picks highest resolution and respects H264/H265 preference', () => {
  const media = {
    bitRates: [
      { width: 720, height: 1280, dataSize: 2000, isH265: false, urls: ['https://cdn.example/720-h264.mp4'] },
      { width: 1080, height: 1920, dataSize: 5000, isH265: true, urls: ['https://cdn.example/1080-h265.mp4'] },
      { width: 1080, height: 1920, dataSize: 6500, isH265: false, urls: ['https://cdn.example/1080-h264.mp4'] },
    ],
  };

  assert.equal(selectVideoUrls(media, { mode: 'max', codec: 'h265_prefer' })[0], 'https://cdn.example/1080-h265.mp4');
  assert.equal(selectVideoUrls(media, { mode: 'max', codec: 'h264_prefer' })[0], 'https://cdn.example/1080-h264.mp4');
  assert.equal(selectVideoUrls(media, { mode: '720P', codec: 'default' })[0], 'https://cdn.example/720-h264.mp4');
  assert.equal(selectVideoUrls(media, { mode: 'min_file', codec: 'default' })[0], 'https://cdn.example/720-h264.mp4');
});

test('ASS danmaku conversion formats timestamps and events', () => {
  assert.equal(msToAssTime(65430), '0:01:05.43');
  const ass = convertDanmakuToAss(
    [
      { text: '太好看了', offsetTime: 1200, color: '#FE2C55' },
      { text: '前方高能', offsetTime: 5000 },
    ],
    { title: '测试弹幕', width: 1920, height: 1080 },
  );
  assert.ok(ass.includes('[Script Info]'));
  assert.ok(ass.includes('Dialogue: 0,0:00:01.20'));
  assert.ok(ass.includes('太好看了'));
  assert.ok(ass.includes('前方高能'));
});

test('external launcher command builders escape quotes cleanly', () => {
  const curl = buildCurlCommand('https://cdn.example/v.mp4', 'demo.mp4', { Cookie: 'a="1";$x' });
  assert.ok(curl.includes('curl -L'));
  assert.ok(curl.includes('demo.mp4'));
  assert.ok(curl.includes('\\"1\\"'));
  assert.ok(curl.includes('\\$x'));
  const aria2 = buildAria2Command('https://cdn.example/v.mp4', 'demo.mp4');
  assert.ok(aria2.includes('aria2c'));
  assert.ok(aria2.includes('https://cdn.example/v.mp4'));
});
