'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const readline = require('readline');
const { spawn, execFileSync } = require('child_process');

const APP_DIR = __dirname;
const ROOT_DIR = path.resolve(APP_DIR, '..');
const PORT = 37215;

function findGit() {
  const candidates = [
    'D:\\Git\\cmd\\git.exe',
    'C:\\Program Files\\Git\\cmd\\git.exe',
    'C:\\Program Files (x86)\\Git\\cmd\\git.exe'
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return 'git';
}

const GIT = findGit();

function runGitCapture(args) {
  try {
    const out = execFileSync(GIT, args, {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    return { ok: true, out: out.trim() };
  } catch (err) {
    return {
      ok: false,
      out: String(err.stdout || '').trim(),
      err: String(err.stderr || err.message || '').trim()
    };
  }
}

function runGitInherit(args) {
  try {
    execFileSync(GIT, args, {
      cwd: ROOT_DIR,
      stdio: 'inherit'
    });
    return true;
  } catch (_) {
    return false;
  }
}

function ask(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    rl.question(question, ans => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function nowLabel() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function shutdownServer() {
  return new Promise(resolve => {
    const req = http.request(
      `http://127.0.0.1:${PORT}/api/shutdown`,
      { method: 'POST', timeout: 800 },
      res => {
        res.resume();
        res.on('end', () => resolve(true));
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

async function doPublish() {
  console.log('========================================');
  console.log('   DailyLog 程序发布更新（推送到 GitHub）');
  console.log('========================================\n');

  if (!fs.existsSync(path.join(ROOT_DIR, '.git'))) {
    console.log('[错误] 当前目录尚未初始化 Git 仓库。');
    await ask('\n按回车键关闭窗口...');
    process.exit(1);
  }

  let remote = runGitCapture(['remote', 'get-url', 'origin']);
  if (!remote.ok || !remote.out) {
    console.log('尚未绑定【程序仓库】的 GitHub 地址（注意：请使用单独的程序仓库，与 records 日记仓库分开）。');
    console.log('示例：https://github.com/你的用户名/dailylog-app.git\n');
    const url = await ask('请粘贴程序仓库 HTTPS 地址后回车: ');
    if (!url) {
      console.log('\n已取消。');
      await ask('按回车键关闭窗口...');
      return;
    }
    const added = runGitCapture(['remote', 'add', 'origin', url]);
    if (!added.ok) {
      console.log('\n[错误] 绑定远程仓库失败：' + (added.err || added.out));
      await ask('\n按回车键关闭窗口...');
      process.exit(1);
    }
    console.log(`\n已绑定程序仓库: ${url}\n`);
  } else {
    console.log(`当前程序仓库: ${remote.out}\n`);
  }

  const status = runGitCapture(['status', '--porcelain']);
  if (status.ok && status.out) {
    console.log('检测到以下程序文件变更：');
    runGitInherit(['status', '-s']);
    console.log('');
    const note = await ask('请输入本次更新说明（直接回车使用默认时间）: ');
    const msg = note || `update: ${nowLabel()}`;
    if (!runGitInherit(['add', '-A']) || !runGitInherit(['commit', '-m', msg])) {
      console.log('\n[错误] 提交变更失败。');
      await ask('\n按回车键关闭窗口...');
      process.exit(1);
    }
  } else {
    console.log('本地程序没有新的未提交改动，将直接推送到 GitHub...');
  }

  console.log('\n正在推送到 GitHub...');
  runGitCapture(['branch', '-M', 'main']);
  const pushed = runGitInherit(['push', '-u', 'origin', 'main']);
  if (!pushed) {
    console.log('\n[提示] 推送失败，请检查网络连接或 GitHub 登录授权。');
    await ask('\n按回车键关闭窗口...');
    process.exit(1);
  }

  console.log('\n[完成] 最新版 DailyLog 程序已发布到 GitHub！');
  console.log('在其他电脑上双击「更新程序.bat」即可自动同步升级。');
  await ask('\n按回车键关闭窗口...');
}

async function doUpdate() {
  console.log('========================================');
  console.log('     DailyLog 自动同步升级程序');
  console.log('========================================\n');

  if (!fs.existsSync(path.join(ROOT_DIR, '.git'))) {
    console.log('[错误] 当前目录不是通过 Git 管理的程序目录。');
    await ask('\n按回车键关闭窗口...');
    process.exit(1);
  }

  console.log('[1/3] 正在安全关闭运行中的 DailyLog（不会影响你的日记数据）...');
  const exePath = path.join(APP_DIR, 'DailyLog.exe');
  if (fs.existsSync(exePath)) {
    try { execFileSync(exePath, ['--stop'], { timeout: 3000, stdio: 'ignore' }); } catch (_) {}
  }
  await shutdownServer();
  await sleep(600);
  try { execFileSync('taskkill', ['/IM', 'DailyLog.exe', '/F'], { stdio: 'ignore' }); } catch (_) {}
  await sleep(400);

  console.log('[2/3] 正在从 GitHub 拉取最新版程序...');
  let pulled = runGitInherit(['pull', '--ff-only', 'origin', 'main']);
  if (!pulled) {
    console.log('\n快速合并未命中，尝试 rebase 拉取...');
    pulled = runGitInherit(['pull', '--rebase', 'origin', 'main']);
  }
  if (!pulled) {
    console.log('\n[错误] 拉取更新失败，请检查网络或本地是否有手动修改冲突。');
    await ask('\n按回车键关闭窗口...');
    process.exit(1);
  }

  console.log('\n[3/3] 更新完成，正在重新启动 DailyLog...');
  if (fs.existsSync(exePath)) {
    const child = spawn(exePath, [], {
      cwd: ROOT_DIR,
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  }

  console.log('\n[完成] 已成功升级到最新版本！');
  await sleep(1500);
}

const mode = process.argv[2] || 'publish';
(mode === 'update' ? doUpdate() : doPublish()).catch(async err => {
  console.error('\n[错误]', err.message || err);
  await ask('\n按回车键关闭窗口...');
  process.exit(1);
});
