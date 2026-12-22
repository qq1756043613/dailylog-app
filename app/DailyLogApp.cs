using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DailyLogApp
{
    static class Program
    {
        private const string MutexName = "Local\\DailyLogApp_SingleInstance_v1";
        private const string ShowEventName = "Local\\DailyLogApp_ShowEvent_v1";
        private const string StopEventName = "Local\\DailyLogApp_StopEvent_v1";

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("shcore.dll")]
        private static extern int SetProcessDpiAwareness(int awareness);

        [STAThread]
        static void Main(string[] args)
        {
            // Disable .NET WPAD proxy auto-detection so local HTTP calls never stall
            WebRequest.DefaultWebProxy = null;

            try { SetProcessDpiAwareness(2); }
            catch
            {
                try { SetProcessDPIAware(); } catch { }
            }

            bool isStopCmd = args != null && args.Length > 0 &&
                (args[0].Equals("--stop", StringComparison.OrdinalIgnoreCase) ||
                 args[0].Equals("stop", StringComparison.OrdinalIgnoreCase));

            if (isStopCmd)
            {
                try
                {
                    using (var stopEv = EventWaitHandle.OpenExisting(StopEventName))
                    {
                        stopEv.Set();
                    }
                }
                catch
                {
                    MainForm.RequestServerShutdown();
                }
                return;
            }

            bool createdNew;
            using (var mutex = new Mutex(true, MutexName, out createdNew))
            {
                if (!createdNew)
                {
                    try
                    {
                        using (var showEv = EventWaitHandle.OpenExisting(ShowEventName))
                        {
                            showEv.Set();
                        }
                    }
                    catch { }
                    return;
                }

                // Kick off Node backend immediately before WinForms even finishes booting
                string appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
                string rootDir = Directory.GetParent(appDir).FullName;
                Task<bool> serverStartTask = Task.Run(() => MainForm.EnsureServerRunningFast(appDir, rootDir));

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainForm(ShowEventName, StopEventName, serverStartTask));
            }
        }
    }

    class MainForm : Form
    {
        private const int Port = 37215;
        private const string BaseUrl = "http://127.0.0.1:37215";
        private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;

        private readonly string _appDir;
        private readonly string _rootDir;
        private readonly string _recordsDir;
        private readonly string _webViewDataDir;
        private readonly string _iconPath;
        private readonly Task<bool> _serverStartTask;

        private readonly WebView2 _webView;
        private readonly Label _loadingLabel;
        private readonly NotifyIcon _notifyIcon;
        private readonly ToolStripMenuItem _toggleMenuItem;
        private readonly EventWaitHandle _showEvent;
        private readonly EventWaitHandle _stopEvent;
        private readonly ManualResetEvent _exitSignal;

        private bool _exiting = false;
        private bool _shownMinimizeTip = false;
        private bool _initialDark = false;
        private DateTime _lastDeactivatedUtc = DateTime.MinValue;
        private FormWindowState _lastNormalState = FormWindowState.Normal;

        public MainForm(string showEventName, string stopEventName, Task<bool> serverStartTask)
        {
            _appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            _rootDir = Directory.GetParent(_appDir).FullName;
            _recordsDir = Path.Combine(_rootDir, "records");
            _webViewDataDir = Path.Combine(_rootDir, ".webview2-data");
            _iconPath = Path.Combine(_appDir, "dailylog.ico");
            _serverStartTask = serverStartTask;

            _initialDark = ReadInitialDarkTheme(_rootDir);
            Color initialBg = _initialDark ? Color.FromArgb(18, 19, 22) : Color.White;
            Color initialMuted = _initialDark ? Color.FromArgb(111, 118, 133) : Color.FromArgb(139, 139, 150);

            _showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, showEventName);
            _stopEvent = new EventWaitHandle(false, EventResetMode.AutoReset, stopEventName);
            _exitSignal = new ManualResetEvent(false);

            this.Text = "DailyLog \u00B7 \u968F\u624B\u8BB0";
            this.Width = 480;
            this.Height = 760;
            this.MinimumSize = new Size(360, 480);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.BackColor = initialBg;

            Icon appIcon = File.Exists(_iconPath) ? new Icon(_iconPath) : SystemIcons.Application;
            this.Icon = appIcon;

            // System Tray Icon
            var menu = new ContextMenuStrip();
            _toggleMenuItem = new ToolStripMenuItem("\u663E\u793A / \u9690\u85CF\u7A97\u53E3", null, (s, e) => ToggleVisibility(true));
            _toggleMenuItem.Font = new Font(_toggleMenuItem.Font, FontStyle.Bold);
            var openFolderItem = new ToolStripMenuItem("\u6253\u5F00 records \u6587\u4EF6\u5939", null, (s, e) => OpenRecordsFolder());
            var exitItem = new ToolStripMenuItem("\u5F7B\u5E95\u9000\u51FA DailyLog", null, (s, e) => ExitCompletely());

            menu.Items.Add(_toggleMenuItem);
            menu.Items.Add(openFolderItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(exitItem);
            menu.Opening += (s, e) =>
            {
                _toggleMenuItem.Text = this.Visible && this.WindowState != FormWindowState.Minimized
                    ? "\u7F29\u5C0F\u5230\u53F3\u4E0B\u89D2\u6258\u76D8"
                    : "\u663E\u793A DailyLog \u7A97\u53E3";
            };

            _notifyIcon = new NotifyIcon
            {
                Icon = appIcon,
                Text = "DailyLog \u00B7 \u968F\u624B\u8BB0\uFF08\u5355\u51FB\u547C\u51FA\uFF09",
                ContextMenuStrip = menu,
                Visible = true
            };
            _notifyIcon.MouseClick += (s, e) =>
            {
                if (e.Button == MouseButtons.Left)
                {
                    ToggleVisibility(false);
                }
            };

            // Subtle theme-matched splash label while WebView2 finishes first paint
            _loadingLabel = new Label
            {
                Text = "DailyLog",
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleCenter,
                ForeColor = initialMuted,
                BackColor = initialBg,
                Font = new Font("Segoe UI", 12f, FontStyle.Regular)
            };

            // Embedded WebView2 (starts hidden until DOM renders to prevent white flash)
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = initialBg,
                Visible = false
            };

            this.Controls.Add(_webView);
            this.Controls.Add(_loadingLabel);

            this.HandleCreated += (s, e) => ApplyWindowTheme(_initialDark);
            this.Resize += OnFormResize;
            this.Deactivate += (s, e) => { _lastDeactivatedUtc = DateTime.UtcNow; };
            this.FormClosing += OnFormClosing;
            this.Load += async (s, e) => await InitializeAppAsync();

            StartSignalListener();
        }

        private static bool ReadInitialDarkTheme(string rootDir)
        {
            try
            {
                string cfg = Path.Combine(rootDir, "config.json");
                if (File.Exists(cfg))
                {
                    string txt = File.ReadAllText(cfg);
                    return Regex.IsMatch(txt, "\"theme\"\\s*:\\s*\"dark\"", RegexOptions.IgnoreCase);
                }
            }
            catch { }
            return false;
        }

        private void StartSignalListener()
        {
            var thread = new Thread(() =>
            {
                var handles = new WaitHandle[] { _showEvent, _stopEvent, _exitSignal };
                while (!_exiting)
                {
                    int idx = WaitHandle.WaitAny(handles);
                    if (idx == 0)
                    {
                        RunOnUi(RestoreFromTray);
                    }
                    else if (idx == 1)
                    {
                        RunOnUi(ExitCompletely);
                        break;
                    }
                    else
                    {
                        break;
                    }
                }
            });
            thread.IsBackground = true;
            thread.Start();
        }

        private void RunOnUi(Action action)
        {
            if (_exiting || this.IsDisposed || !this.IsHandleCreated) return;
            try { this.BeginInvoke(action); } catch { }
        }

        private async Task InitializeAppAsync()
        {
            try
            {
                Directory.CreateDirectory(_webViewDataDir);

                // Initialize WebView2 IN PARALLEL with Node server boot!
                var envTask = CoreWebView2Environment.CreateAsync(null, _webViewDataDir);
                var env = await envTask;
                var webViewInitTask = _webView.EnsureCoreWebView2Async(env);

                await Task.WhenAll(_serverStartTask, webViewInitTask);

                if (!_serverStartTask.Result)
                {
                    MessageBox.Show(
                        "\u65E0\u6CD5\u542F\u52A8 DailyLog \u672C\u5730\u670D\u52A1\uFF0C\u8BF7\u786E\u8BA4 Node.js \u5DF2\u5B89\u88C5\u3002",
                        "DailyLog",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    ExitCompletely();
                    return;
                }

                var settings = _webView.CoreWebView2.Settings;
                settings.IsStatusBarEnabled = false;
                settings.IsSwipeNavigationEnabled = false;
                settings.AreDefaultContextMenusEnabled = true;
                settings.IsZoomControlEnabled = false;

                _webView.CoreWebView2.NavigationCompleted += (s, e) =>
                {
                    if (!_webView.Visible)
                    {
                        _webView.Visible = true;
                        _loadingLabel.Visible = false;
                        _webView.Focus();
                    }
                };

                _webView.CoreWebView2.NewWindowRequested += (s, e) =>
                {
                    e.Handled = true;
                    if (!string.IsNullOrEmpty(e.Uri) &&
                        (e.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                         e.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase)))
                    {
                        try
                        {
                            Process.Start(new ProcessStartInfo
                            {
                                FileName = e.Uri,
                                UseShellExecute = true
                            });
                        }
                        catch { }
                    }
                };

                _webView.CoreWebView2.WebMessageReceived += (s, e) =>
                {
                    try
                    {
                        string msg = e.TryGetWebMessageAsString();
                        if (msg == "theme:dark")
                        {
                            ApplyWindowTheme(true);
                        }
                        else if (msg == "theme:light")
                        {
                            ApplyWindowTheme(false);
                        }
                        else if (msg == "shutdown")
                        {
                            ExitCompletely();
                        }
                    }
                    catch { }
                };

                _webView.CoreWebView2.Navigate(BaseUrl);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "\u521D\u59CB\u5316\u684C\u9762\u7A97\u53E3\u5931\u8D25\uFF1A" + ex.Message,
                    "DailyLog",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                ExitCompletely();
            }
        }

        private void ApplyWindowTheme(bool isDark)
        {
            try
            {
                int val = isDark ? 1 : 0;
                DwmSetWindowAttribute(this.Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref val, sizeof(int));
                Color bg = isDark ? Color.FromArgb(18, 19, 22) : Color.White;
                this.BackColor = bg;
                if (_loadingLabel != null && !_loadingLabel.IsDisposed) _loadingLabel.BackColor = bg;
                if (_webView != null && !_webView.IsDisposed) _webView.DefaultBackgroundColor = bg;
            }
            catch { }
        }

        private void OnFormResize(object sender, EventArgs e)
        {
            if (_exiting) return;
            if (this.WindowState == FormWindowState.Minimized)
            {
                MinimizeToTray(true);
            }
            else
            {
                _lastNormalState = this.WindowState;
            }
        }

        private void MinimizeToTray(bool showFirstTip)
        {
            this.Hide();
            this.ShowInTaskbar = false;

            if (showFirstTip && !_shownMinimizeTip)
            {
                _shownMinimizeTip = true;
                try
                {
                    _notifyIcon.ShowBalloonTip(
                        2000,
                        "DailyLog \u5DF2\u7F29\u5C0F\u5230\u53F3\u4E0B\u89D2\u6258\u76D8",
                        "\u5355\u51FB\u53F3\u4E0B\u89D2\u56FE\u6807\u5373\u53EF\u968F\u65F6\u547C\u51FA",
                        ToolTipIcon.None
                    );
                }
                catch { }
            }
        }

        private void RestoreFromTray()
        {
            this.ShowInTaskbar = true;
            this.Show();
            this.WindowState = _lastNormalState == FormWindowState.Maximized
                ? FormWindowState.Maximized
                : FormWindowState.Normal;
            this.TopMost = true;
            this.TopMost = false;
            this.Activate();
            if (_webView != null && !_webView.IsDisposed && _webView.Visible)
            {
                _webView.Focus();
            }
        }

        private void ToggleVisibility(bool fromMenu)
        {
            bool currentlyVisible = this.Visible && this.WindowState != FormWindowState.Minimized;
            if (!currentlyVisible)
            {
                RestoreFromTray();
                return;
            }

            if (fromMenu)
            {
                MinimizeToTray(false);
                return;
            }

            bool wasJustActive = this.Focused || (DateTime.UtcNow - _lastDeactivatedUtc).TotalMilliseconds < 350;
            if (wasJustActive)
            {
                MinimizeToTray(false);
            }
            else
            {
                RestoreFromTray();
            }
        }

        private void OpenRecordsFolder()
        {
            Directory.CreateDirectory(_recordsDir);
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = "explorer.exe",
                    Arguments = "\"" + _recordsDir + "\"",
                    UseShellExecute = false
                });
            }
            catch { }
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_exiting)
            {
                CleanupResources(stopServer: true);
            }
        }

        private void ExitCompletely()
        {
            if (_exiting) return;
            CleanupResources(stopServer: true);
            try { this.Close(); } catch { }
            Application.Exit();
        }

        private void CleanupResources(bool stopServer)
        {
            if (_exiting) return;
            _exiting = true;
            try { _exitSignal.Set(); } catch { }
            if (_notifyIcon != null)
            {
                _notifyIcon.Visible = false;
                _notifyIcon.Dispose();
            }
            if (stopServer)
            {
                RequestServerShutdown();
            }
            try { _showEvent.Dispose(); } catch { }
            try { _stopEvent.Dispose(); } catch { }
            try { _exitSignal.Dispose(); } catch { }
        }

        private static bool IsPortListening(int port)
        {
            try
            {
                var listeners = IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners();
                return listeners.Any(ep => ep.Port == port);
            }
            catch
            {
                return false;
            }
        }

        private static string FindNodeExe()
        {
            string defaultNode = @"C:\Program Files\nodejs\node.exe";
            if (File.Exists(defaultNode)) return defaultNode;
            return "node";
        }

        public static bool EnsureServerRunningFast(string appDir, string rootDir)
        {
            if (IsPortListening(Port)) return true;

            try
            {
                string serverJs = Path.Combine(appDir, "server.js");
                var psi = new ProcessStartInfo
                {
                    FileName = FindNodeExe(),
                    Arguments = "\"" + serverJs + "\"",
                    WorkingDirectory = rootDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                Process.Start(psi);
            }
            catch
            {
                return false;
            }

            // Poll kernel TCP listener table every 25ms (zero network stall!)
            for (int i = 0; i < 120; i++)
            {
                Thread.Sleep(25);
                if (IsPortListening(Port)) return true;
            }
            return false;
        }

        public static void RequestServerShutdown()
        {
            if (!IsPortListening(Port)) return;
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(BaseUrl + "/api/shutdown");
                req.Proxy = null;
                req.Method = "POST";
                req.Timeout = 600;
                req.ContentLength = 0;
                using (var res = (HttpWebResponse)req.GetResponse()) { }
            }
            catch { }
        }

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);
    }
}
