// SPDX-License-Identifier: MIT
// Native Windows Desktop App, Splash Launcher & System Tray Controller for BMS SEO Portal
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("BMS SEO Portal")]
[assembly: AssemblyDescription("BMS SEO Portal Desktop App & Host Controller")]
[assembly: AssemblyProduct("BMS SEO Portal")]
[assembly: AssemblyCopyright("Copyright (c) 2026 Abhik Maitra (MIT)")]
[assembly: AssemblyVersion("1.2.0.0")]
[assembly: AssemblyFileVersion("1.2.0.0")]

namespace BmsDesktop
{
    internal static class Program
    {
        private const int HttpPort = 3000;
        private const int HttpsPort = 3443;
        private const int PgPort = 5432;

        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool runTray = false;
            bool runBoot = false;
            string customUrl = null;
            string pathSuffix = "";

            foreach (string raw in args)
            {
                string a = (raw ?? "").Trim();
                if (a.Equals("--tray", StringComparison.OrdinalIgnoreCase)) runTray = true;
                else if (a.Equals("--boot", StringComparison.OrdinalIgnoreCase)) runBoot = true;
                else if (a.Equals("--admin", StringComparison.OrdinalIgnoreCase)) pathSuffix = "/admin";
                else if (a.StartsWith("--url=", StringComparison.OrdinalIgnoreCase))
                {
                    customUrl = a.Substring(6).Trim().Trim('"');
                }
            }

            string bmsRoot = ResolveBmsRoot();

            if (runBoot)
            {
                if (string.IsNullOrEmpty(bmsRoot)) return 1;
                RunPowerShellHost(bmsRoot, "boot", true, false);
                return 0;
            }

            if (runTray)
            {
                RunTrayApp(bmsRoot);
                return 0;
            }

            OpenDesktopApp(bmsRoot, customUrl, pathSuffix);
            return 0;
        }

        private static string ResolveBmsRoot()
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            var candidates = new List<string>
            {
                exeDir,
                Path.GetDirectoryName(exeDir) ?? "",
                @"C:\BMS",
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "BMS"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Desktop), "BMS")
            };

            foreach (string dir in candidates)
            {
                if (string.IsNullOrEmpty(dir)) continue;
                string hostPs1 = Path.Combine(dir, "scripts", "bms-host.ps1");
                if (File.Exists(hostPs1)) return dir;
            }
            return null;
        }

        private static Icon LoadAppIcon()
        {
            try
            {
                Icon ico = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (ico != null) return ico;
            }
            catch { }
            return SystemIcons.Application;
        }

        private static bool IsTcpOpen(string host, int port, int timeoutMs = 450)
        {
            try
            {
                using (var client = new TcpClient())
                {
                    IAsyncResult res = client.BeginConnect(host, port, null, null);
                    bool ok = res.AsyncWaitHandle.WaitOne(timeoutMs, false);
                    if (!ok) return false;
                    client.EndConnect(res);
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }

        private static bool IsBmsHealthOk()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + HttpPort + "/api/health");
                req.Timeout = 1500;
                req.ReadWriteTimeout = 1500;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream()))
                {
                    string body = sr.ReadToEnd();
                    return resp.StatusCode == HttpStatusCode.OK && body.Contains("\"ok\"");
                }
            }
            catch
            {
                return false;
            }
        }

        private static string GetPrimaryLanIp()
        {
            try
            {
                string fallback = null;
                foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    string n = (ni.Name + " " + ni.Description).ToLowerInvariant();
                    bool virt = n.Contains("vethernet") || n.Contains("wsl") || n.Contains("docker") ||
                                n.Contains("virtualbox") || n.Contains("vmware") || n.Contains("hyper-v") ||
                                n.Contains("tailscale");

                    foreach (UnicastIPAddressInformation ua in ni.GetIPProperties().UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                        string ip = ua.Address.ToString();
                        if (ip == "127.0.0.1" || ip.StartsWith("169.254.")) continue;
                        if (!virt && ip.StartsWith("192.168.")) return ip;
                        if (!virt && fallback == null) fallback = ip;
                        if (fallback == null) fallback = ip;
                    }
                }
                if (fallback != null) return fallback;
            }
            catch { }
            return "127.0.0.1";
        }

        private static int RunPowerShellHost(string bmsRoot, string action, bool waitForExit, bool elevate)
        {
            string hostPs1 = Path.Combine(bmsRoot, "scripts", "bms-host.ps1");
            var psi = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = string.Format("-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{0}\" -Action {1}", hostPs1, action),
                WorkingDirectory = bmsRoot,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                UseShellExecute = elevate
            };
            if (elevate) psi.Verb = "runas";

            using (var proc = Process.Start(psi))
            {
                if (proc == null) return 1;
                if (waitForExit)
                {
                    proc.WaitForExit();
                    return proc.ExitCode;
                }
                return 0;
            }
        }

        private static string FindAppBrowser()
        {
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string lad = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string[] candidates =
            {
                Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(lad, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe")
            };
            foreach (string path in candidates)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path)) return path;
            }
            return null;
        }

        private static void EnsureTrayRunning()
        {
            try
            {
                using (Mutex existing = Mutex.OpenExisting("Local\\BMS_SEO_Portal_Native_Tray"))
                {
                    return;
                }
            }
            catch
            {
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = Application.ExecutablePath,
                        Arguments = "--tray",
                        UseShellExecute = false
                    });
                }
                catch { }
            }
        }

        private static void OpenDesktopApp(string bmsRoot, string customUrl, string pathSuffix)
        {
            string targetUrl = customUrl;
            if (string.IsNullOrEmpty(targetUrl))
            {
                string urlCfg = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "bms-portal-url.txt");
                if (File.Exists(urlCfg))
                {
                    targetUrl = File.ReadAllText(urlCfg).Trim();
                }
            }

            if (!string.IsNullOrEmpty(bmsRoot))
            {
                bool ready = IsTcpOpen("127.0.0.1", PgPort) && IsBmsHealthOk();
                if (!ready)
                {
                    using (var splash = new Form())
                    {
                        splash.Text = "BMS SEO Portal";
                        splash.Icon = LoadAppIcon();
                        splash.Size = new Size(380, 130);
                        splash.StartPosition = FormStartPosition.CenterScreen;
                        splash.FormBorderStyle = FormBorderStyle.FixedDialog;
                        splash.MaximizeBox = false;
                        splash.MinimizeBox = false;
                        splash.TopMost = true;
                        splash.BackColor = Color.FromArgb(15, 23, 42);
                        splash.ForeColor = Color.White;

                        var lbl = new Label
                        {
                            Text = "Starting BMS Database, App Server & LAN HTTPS...\nPlease wait a moment.",
                            Dock = DockStyle.Top,
                            Height = 72,
                            TextAlign = ContentAlignment.MiddleCenter,
                            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular)
                        };
                        var pb = new ProgressBar
                        {
                            Dock = DockStyle.Bottom,
                            Height = 14,
                            Style = ProgressBarStyle.Marquee,
                            MarqueeAnimationSpeed = 25
                        };
                        splash.Controls.Add(lbl);
                        splash.Controls.Add(pb);

                        int startExit = -1;
                        var worker = new Thread(() =>
                        {
                            startExit = RunPowerShellHost(bmsRoot, "start", true, false);
                            try { splash.BeginInvoke((Action)(() => splash.Close())); } catch { }
                        });
                        worker.IsBackground = true;
                        worker.Start();
                        Application.Run(splash);

                        if (startExit != 0 && !IsBmsHealthOk())
                        {
                            MessageBox.Show(
                                "Could not start BMS Server or PostgreSQL 17. Inspect logs in " + Path.Combine(bmsRoot, "logs"),
                                "BMS SEO Portal",
                                MessageBoxButtons.OK,
                                MessageBoxIcon.Error
                            );
                            return;
                        }
                    }
                }

                EnsureTrayRunning();
                if (string.IsNullOrEmpty(targetUrl))
                {
                    targetUrl = "http://localhost:" + HttpPort;
                }
            }
            else if (string.IsNullOrEmpty(targetUrl))
            {
                targetUrl = "https://bms.local:" + HttpsPort;
            }

            if (!string.IsNullOrEmpty(pathSuffix) && !targetUrl.EndsWith(pathSuffix, StringComparison.OrdinalIgnoreCase))
            {
                targetUrl = targetUrl.TrimEnd('/') + pathSuffix;
            }

            string browser = FindAppBrowser();
            if (!string.IsNullOrEmpty(browser))
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = browser,
                    Arguments = "--app=\"" + targetUrl + "\"",
                    UseShellExecute = false
                });
            }
            else
            {
                Process.Start(new ProcessStartInfo { FileName = targetUrl, UseShellExecute = true });
            }
        }

        private static void RunTrayApp(string bmsRoot)
        {
            bool createdNew;
            using (var trayMutex = new Mutex(true, "Local\\BMS_SEO_Portal_Native_Tray", out createdNew))
            {
                if (!createdNew) return;

                if (!string.IsNullOrEmpty(bmsRoot))
                {
                    string stoppedFlag = Path.Combine(bmsRoot, ".host-stopped");
                    if (!File.Exists(stoppedFlag) && (!IsTcpOpen("127.0.0.1", PgPort) || !IsBmsHealthOk()))
                    {
                        var bootThread = new Thread(() => RunPowerShellHost(bmsRoot, "start", true, false));
                        bootThread.IsBackground = true;
                        bootThread.Start();
                    }
                }

                var notify = new NotifyIcon
                {
                    Icon = LoadAppIcon(),
                    Visible = true,
                    Text = "BMS SEO Portal"
                };

                var menu = new ContextMenuStrip();
                var statusItem = new ToolStripMenuItem("Status: Checking...") { Enabled = false };
                var openItem = new ToolStripMenuItem("Open BMS Desktop App") { Font = new Font("Segoe UI", 9f, FontStyle.Bold) };
                var openAdminItem = new ToolStripMenuItem("Open Admin Panel (/admin)");
                var copyHttpsItem = new ToolStripMenuItem("Copy Office HTTPS URL");
                var copyHttpItem = new ToolStripMenuItem("Copy Office HTTP URL");
                var startItem = new ToolStripMenuItem("Start All Services");
                var restartItem = new ToolStripMenuItem("Restart All Services");
                var stopItem = new ToolStripMenuItem("Stop All Services");
                var logsItem = new ToolStripMenuItem("View Server Logs");
                var repairItem = new ToolStripMenuItem("Setup / Repair Boot, HTTPS & Firewall");
                var exitOnlyItem = new ToolStripMenuItem("Hide Tray (Keep Server Running)");
                var exitStopItem = new ToolStripMenuItem("Stop All & Exit");

                menu.Items.Add(statusItem);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(openItem);
                menu.Items.Add(openAdminItem);
                menu.Items.Add(copyHttpsItem);
                menu.Items.Add(copyHttpItem);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(startItem);
                menu.Items.Add(restartItem);
                menu.Items.Add(stopItem);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(logsItem);
                menu.Items.Add(repairItem);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(exitOnlyItem);
                menu.Items.Add(exitStopItem);

                notify.ContextMenuStrip = menu;

                Action refresh = () =>
                {
                    bool pgUp = IsTcpOpen("127.0.0.1", PgPort, 300);
                    bool appUp = IsBmsHealthOk();
                    bool httpsUp = IsTcpOpen("127.0.0.1", HttpsPort, 300);
                    string lanIp = GetPrimaryLanIp();
                    string httpsUrl = "https://bms.local:" + HttpsPort;
                    string httpUrl = "http://" + lanIp + ":" + HttpPort;

                    statusItem.Text = string.Format(
                        "DB:{0} | App:{1} | TLS:{2}",
                        pgUp ? "UP" : "OFF",
                        appUp ? "UP" : "OFF",
                        httpsUp ? "UP" : "OFF"
                    );
                    copyHttpsItem.Text = "Copy HTTPS (" + httpsUrl + ")";
                    copyHttpItem.Text = "Copy HTTP (" + httpUrl + ")";
                    string tip = string.Format("BMS SEO Portal ({0})\n{1}", appUp ? "Online" : "Stopped", httpsUp ? httpsUrl : httpUrl);
                    notify.Text = tip.Length > 63 ? tip.Substring(0, 63) : tip;
                };

                openItem.Click += (s, e) => OpenDesktopApp(bmsRoot, null, "");
                notify.DoubleClick += (s, e) => OpenDesktopApp(bmsRoot, null, "");
                openAdminItem.Click += (s, e) => OpenDesktopApp(bmsRoot, null, "/admin");
                copyHttpsItem.Click += (s, e) =>
                {
                    string u = "https://bms.local:" + HttpsPort;
                    Clipboard.SetText(u);
                    notify.ShowBalloonTip(2500, "BMS SEO Portal", "Copied HTTPS URL: " + u, ToolTipIcon.Info);
                };
                copyHttpItem.Click += (s, e) =>
                {
                    string u = "http://" + GetPrimaryLanIp() + ":" + HttpPort;
                    Clipboard.SetText(u);
                    notify.ShowBalloonTip(2500, "BMS SEO Portal", "Copied HTTP URL: " + u, ToolTipIcon.Info);
                };

                startItem.Click += (s, e) =>
                {
                    if (!string.IsNullOrEmpty(bmsRoot)) RunPowerShellHost(bmsRoot, "start", true, false);
                    refresh();
                    notify.ShowBalloonTip(2500, "BMS SEO Portal", "All BMS services started.", ToolTipIcon.Info);
                };
                restartItem.Click += (s, e) =>
                {
                    if (!string.IsNullOrEmpty(bmsRoot))
                    {
                        int rc = RunPowerShellHost(bmsRoot, "restart", true, false);
                        if (rc != 0) RunPowerShellHost(bmsRoot, "restart", true, true);
                    }
                    refresh();
                    notify.ShowBalloonTip(2500, "BMS SEO Portal", "Services restarted cleanly.", ToolTipIcon.Info);
                };
                stopItem.Click += (s, e) =>
                {
                    if (!string.IsNullOrEmpty(bmsRoot))
                    {
                        int rc = RunPowerShellHost(bmsRoot, "stop", true, false);
                        if (rc != 0) RunPowerShellHost(bmsRoot, "stop", true, true);
                    }
                    refresh();
                    notify.ShowBalloonTip(2500, "BMS SEO Portal", "All services stopped cleanly.", ToolTipIcon.Warning);
                };
                logsItem.Click += (s, e) =>
                {
                    if (string.IsNullOrEmpty(bmsRoot)) return;
                    string lf = Path.Combine(bmsRoot, "logs", "server.log");
                    if (!File.Exists(lf)) File.WriteAllText(lf, "");
                    Process.Start("notepad.exe", "\"" + lf + "\"");
                };
                repairItem.Click += (s, e) =>
                {
                    if (string.IsNullOrEmpty(bmsRoot)) return;
                    string setup = Path.Combine(bmsRoot, "BMS-Setup.cmd");
                    if (File.Exists(setup))
                    {
                        Process.Start(new ProcessStartInfo { FileName = setup, WorkingDirectory = bmsRoot, Verb = "runas", UseShellExecute = true });
                    }
                };

                var ctx = new ApplicationContext();
                var timer = new System.Windows.Forms.Timer { Interval = 10000 };
                timer.Tick += (s, e) => refresh();
                timer.Start();
                refresh();

                exitOnlyItem.Click += (s, e) =>
                {
                    timer.Stop();
                    notify.Visible = false;
                    ctx.ExitThread();
                };
                exitStopItem.Click += (s, e) =>
                {
                    timer.Stop();
                    if (!string.IsNullOrEmpty(bmsRoot))
                    {
                        int rc = RunPowerShellHost(bmsRoot, "stop", true, false);
                        if (rc != 0) RunPowerShellHost(bmsRoot, "stop", true, true);
                    }
                    notify.Visible = false;
                    ctx.ExitThread();
                };

                Application.Run(ctx);
                notify.Dispose();
            }
        }
    }
}
