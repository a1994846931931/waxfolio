/**
 * Landing page after WeCom card click (always opens in WeCom built-in browser).
 * Prompts the user to copy the real app URL into a system browser.
 */
export function renderOpenBrowserPage(input: {
  targetUrl: string
  appTitle: string
}): string {
  const targetUrl = JSON.stringify(input.targetUrl)
  const appTitle = escapeHtml(input.appTitle || 'waxfolio')
  const displayUrl = escapeHtml(input.targetUrl)

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>复制链接 · ${appTitle}</title>
  <style>
    :root {
      --ink: #1c1917;
      --muted: #78716c;
      --line: #e7e5e4;
      --bg: #fafaf9;
      --card: #ffffff;
      --accent: #2e7d6f;
      --accent-ink: #f0fdf9;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif;
      color: var(--ink);
      background:
        radial-gradient(1200px 500px at 10% -10%, rgba(46, 125, 111, 0.16), transparent 55%),
        radial-gradient(900px 420px at 100% 0%, rgba(154, 59, 74, 0.08), transparent 50%),
        var(--bg);
      display: grid;
      place-items: center;
      padding: 28px 18px;
    }
    .card {
      width: min(440px, 100%);
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 28px 24px 22px;
      box-shadow: 0 18px 40px rgba(28, 25, 23, 0.06);
    }
    .eyebrow {
      font-size: 12px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--accent);
      font-weight: 600;
      margin: 0 0 10px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 22px;
      line-height: 1.25;
      font-weight: 650;
    }
    p {
      margin: 0;
      color: var(--muted);
      font-size: 14px;
      line-height: 1.55;
    }
    .url {
      margin-top: 16px;
      padding: 12px 14px;
      border-radius: 12px;
      background: #f5f5f4;
      color: var(--ink);
      font-size: 13px;
      word-break: break-all;
      line-height: 1.45;
      user-select: all;
      -webkit-user-select: all;
    }
    .actions {
      display: grid;
      gap: 10px;
      margin-top: 20px;
    }
    button {
      appearance: none;
      border: 0;
      border-radius: 12px;
      padding: 13px 16px;
      font-size: 15px;
      font-weight: 600;
      text-align: center;
      cursor: pointer;
      background: var(--accent);
      color: var(--accent-ink);
    }
    button:active { opacity: 0.92; }
    .status {
      margin-top: 14px;
      font-size: 12px;
      color: var(--muted);
      min-height: 1.2em;
    }
    .status.is-ok { color: var(--accent); }
  </style>
</head>
<body>
  <main class="card">
    <p class="eyebrow">${appTitle}</p>
    <h1>请复制链接到浏览器打开</h1>
    <p>企微会在内置窗口打开链接，窗口较小且不便阅读。请复制下方地址，到 Chrome / Safari 等浏览器中粘贴打开。</p>
    <div class="url" id="urlBox">${displayUrl}</div>
    <div class="actions">
      <button type="button" id="copyBtn">复制链接</button>
    </div>
    <p class="status" id="status"></p>
  </main>
  <script>
    (function () {
      var target = ${targetUrl};
      var statusEl = document.getElementById('status');
      var copyBtn = document.getElementById('copyBtn');
      var urlBox = document.getElementById('urlBox');

      function setStatus(text, ok) {
        statusEl.textContent = text || '';
        statusEl.classList.toggle('is-ok', !!ok);
      }

      function fallbackSelectCopy() {
        try {
          var range = document.createRange();
          range.selectNodeContents(urlBox);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          var ok = document.execCommand('copy');
          sel.removeAllRanges();
          return ok;
        } catch (e) {
          return false;
        }
      }

      async function copyLink() {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(target);
            setStatus('已复制，请到浏览器粘贴打开', true);
            return;
          }
        } catch (e) { /* fall through */ }
        if (fallbackSelectCopy()) {
          setStatus('已复制，请到浏览器粘贴打开', true);
        } else {
          setStatus('复制失败，请长按上方地址手动复制');
        }
      }

      copyBtn.addEventListener('click', copyLink);
    })();
  </script>
</body>
</html>`
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
