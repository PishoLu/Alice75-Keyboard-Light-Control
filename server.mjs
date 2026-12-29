#!/usr/bin/env node
/**
 * Tiny zero-dependency static server for Alice75 Light Studio.
 *
 * WebHID needs a secure context. Browsers treat http://127.0.0.1 as trustworthy,
 * while file:// pages are not allowed to use WebHID.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;
const args = process.argv.slice(2);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function optionValue(name) {
  const withEquals = args.find((a) => a.startsWith(`--${name}=`));
  if (withEquals) return withEquals.slice(name.length + 3);
  const index = args.indexOf(`--${name}`);
  if (index >= 0 && args[index + 1] && !args[index + 1].startsWith('--')) return args[index + 1];
  return undefined;
}

const hasFlag = (name) => args.includes(`--${name}`);
const portArg = optionValue('port') ?? process.env.PORT;
const explicitPort = portArg !== undefined;
const startPort = Number(portArg ?? DEFAULT_PORT);
if (!Number.isInteger(startPort) || startPort < 1 || startPort > 65535) {
  console.error(`无效的端口：${portArg}`);
  process.exit(1);
}

function safeResolve(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded.replace(/^\/+/, '') || 'index.html';
  if (relative.split('/').some((part) => part === '..' || part.startsWith('.'))) return null;
  const absolute = path.resolve(ROOT, relative);
  if (absolute !== ROOT && !absolute.startsWith(ROOT + path.sep)) return null;
  return absolute;
}

const server = createServer(async (req, res) => {
  const send = (status, headers, body) => {
    res.writeHead(status, {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': CSP,
      ...headers,
    });
    res.end(body);
  };

  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' }, 'Method Not Allowed');
      return;
    }

    const requestUrl = new URL(req.url || '/', `http://${HOST}`);
    if (requestUrl.pathname === '/favicon.ico') {
      send(302, { Location: '/assets/favicon.svg' }, '');
      return;
    }
    if (requestUrl.pathname === '/__health') {
      send(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify({ ok: true, app: 'alice75-light-studio' }));
      return;
    }

    const target = safeResolve(requestUrl.pathname);
    if (!target) {
      send(400, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad Request');
      return;
    }

    let info;
    try {
      info = await stat(target);
    } catch {
      send(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, 'Not Found');
      return;
    }
    if (!info.isFile()) {
      send(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, 'Not Found');
      return;
    }

    const data = await readFile(target);
    const type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
    send(200, {
      'Content-Type': type,
      'Content-Length': data.byteLength,
      'Cache-Control': 'no-store',
    }, req.method === 'HEAD' ? undefined : data);
  } catch (error) {
    console.error('Request failed:', error);
    if (!res.headersSent) send(500, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Internal Server Error');
    else res.end();
  }
});

function chromiumExecutable() {
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || '';
    const candidates = [
      path.join(process.env['ProgramFiles'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(process.env['ProgramFiles'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['ProgramFiles(x86)'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ];
    return candidates.find((candidate) => candidate && existsSync(candidate)) || null;
  }
  if (process.platform === 'darwin') {
    const candidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
    return candidates.find((candidate) => existsSync(candidate)) || null;
  }
  return null;
}

function openBrowser(url) {
  let command;
  let commandArgs;
  let options = { stdio: 'ignore', detached: true };
  const chromium = chromiumExecutable();
  if (chromium) {
    command = chromium;
    commandArgs = ['--new-window', url];
  } else if (process.platform === 'win32') {
    command = 'cmd';
    commandArgs = ['/c', 'start', '', url];
  } else if (process.platform === 'darwin') {
    command = 'open';
    commandArgs = [url];
  } else {
    command = 'xdg-open';
    commandArgs = [url];
  }
  try {
    const child = spawn(command, commandArgs, options);
    child.on('error', () => console.log(`未能自动打开浏览器，请手动访问：${url}`));
    child.unref();
  } catch {
    console.log(`未能自动打开浏览器，请手动访问：${url}`);
  }
}

async function listen(port) {
  await new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  });
}

async function start() {
  let port = startPort;
  let lastError = null;
  for (let attempt = 0; attempt < (explicitPort ? 1 : 25); attempt += 1) {
    try {
      await listen(port);
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      if (error.code !== 'EADDRINUSE') break;
      if (explicitPort) break;
      port += 1;
    }
  }
  if (lastError) {
    if (lastError.code === 'EADDRINUSE') {
      console.error(`端口 ${port} 已被占用。请关闭占用它的程序，或运行：node server.mjs --port 4180`);
    } else {
      console.error(`无法启动本地服务：${lastError.message}`);
    }
    process.exit(1);
  }

  const url = `http://${HOST}:${port}`;
  const portNote = port === DEFAULT_PORT ? '' : `（默认端口 ${DEFAULT_PORT} 被占用，已自动换端口）`;
  console.log('');
  console.log('  Alice75 Light Studio 已启动');
  console.log(`  ${url}${portNote}`);
  console.log('');
  console.log('  1. 用 USB 数据线连接 Feker Alice75（VIA 版）');
  console.log('  2. 在桌面版 Chrome / Edge 中点击「连接键盘」');
  console.log('  3. 调整灯光后点击「应用改动」写入键盘');
  console.log('');
  console.log('  按 Ctrl+C 停止服务。页面完全在本机运行，不上传数据。');
  console.log('');

  if (!hasFlag('no-open') && process.env.NO_OPEN !== '1') {
    setTimeout(() => openBrowser(url), 180);
  }

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 800).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

server.on('error', (error) => {
  console.error('Server error:', error);
});

start();
