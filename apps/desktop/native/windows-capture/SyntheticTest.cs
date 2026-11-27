#if CAPTURE_TEST
using System;
using System.Drawing;
using System.Threading;
using System.Windows.Forms;

namespace Luxy.WindowsCapture
{
    internal static class SyntheticTest
    {
        private sealed class Pattern : Form
        {
            internal Color LeftColor = Color.FromArgb(203, 41, 70);
            protected override bool ShowWithoutActivation { get { return true; } }
            internal Pattern()
            {
                FormBorderStyle = FormBorderStyle.None;
                ShowInTaskbar = false;
                StartPosition = FormStartPosition.Manual;
                DesktopLocation = new Point(50, 50);
                ClientSize = new Size(160, 96);
                DoubleBuffered = true;
            }
            protected override void OnPaint(PaintEventArgs args)
            {
                args.Graphics.Clear(LeftColor);
                using (var brush = new SolidBrush(Color.FromArgb(29, 77, 191)))
                    args.Graphics.FillRectangle(brush, 80, 0, 80, 96);
                base.OnPaint(args);
            }
        }

        internal static IntPtr OpenWireWindow()
        {
            var ready = new ManualResetEvent(false);
            IntPtr ownHandle = IntPtr.Zero;
            var ui = new Thread(delegate()
            {
                using (var target = new Pattern())
                using (var decoy = new Form {
                    FormBorderStyle = FormBorderStyle.None, ShowInTaskbar = false, StartPosition = FormStartPosition.Manual,
                    Location = new Point(75, 72), ClientSize = new Size(42, 36), BackColor = Color.Lime
                })
                {
                    target.Shown += delegate
                    {
                        target.Refresh();
                        ownHandle = target.Handle;
                        // A second, solid green window overlaps the target. WGC is given only the target's handle.
                        decoy.Show(target);
                        decoy.Refresh();
                        ready.Set();
                    };
                    Application.Run(target);
                }
            });
            ui.IsBackground = true; ui.SetApartmentState(ApartmentState.STA); ui.Start();
            if (!ready.WaitOne(1900) || ownHandle == IntPtr.Zero) throw new CaptureFailure(5);
            ready.Dispose();
            return ownHandle;
        }

        internal static int Run()
        {
            Pattern window = null;
            IntPtr handle = IntPtr.Zero;
            var ready = new ManualResetEvent(false);
            if (!MonitorBinding.SetProcessDpiAwarenessContext(new IntPtr(-4))) return 5;
            var ui = new Thread(delegate()
            {
                window = new Pattern();
                window.Shown += delegate { window.Refresh(); handle = window.Handle; ready.Set(); };
                Application.Run(window);
            });
            ui.SetApartmentState(ApartmentState.STA);
            ui.IsBackground = true;
            ui.Start();
            string phase = "create_window";
            try
            {
                if (!ready.WaitOne(5000) || handle == IntPtr.Zero) return 5;
                phase = "desktop_state";
                DesktopGuard.Validate();
                if (!DesktopGuard.IsUnlockedSession(1, 5, 0, 1, 5) ||
                    DesktopGuard.IsUnlockedSession(1, 5, 0, 0, 5) ||
                    DesktopGuard.IsUnlockedSession(1, 5, 0, -1, 5) ||
                    DesktopGuard.IsUnlockedSession(1, 5, 4, 1, 5) ||
                    DesktopGuard.IsUnlockedSession(1, 6, 0, 1, 5) ||
                    DesktopGuard.IsUnlockedSession(2, 5, 0, 1, 5) ||
                    DesktopGuard.IsUnlockedSession(1, 0, 0, 1, 0) ||
                    !DesktopGuard.IsStandardDesktop("Default") || DesktopGuard.IsStandardDesktop("Winlogon") ||
                    DesktopGuard.IsStandardDesktop(null)) return 5;
                if (DesktopEvents.ExitCodeForMessage(0x02B1) != 4 ||
                    DesktopEvents.ExitCodeForMessage(0x007E) != 3 || DesktopEvents.ExitCodeForMessage(0) != 0) return 5;
                DesktopEvents.Arm();
                var bounds = Screen.FromHandle(handle).Bounds;
                var binding = MonitorBinding.Resolve(bounds.X, bounds.Y, bounds.Width, bounds.Height);
                binding.Validate(); // reads only topology and the desktop name, never screen pixels.
                phase = "create_wgc_item";
                using (var source = FrameSource.ForOwnWindow(handle))
                {
                    Console.WriteLine("synthetic item: " + source.TestSize.Width + "x" + source.TestSize.Height);
                    int width, height;
                    phase = "copy_synthetic_frame";
                    var size = source.TestSize;
                    var frame = source.Read(size.Width, size.Height, delegate { }, out width, out height);
                    if (width != size.Width || height != size.Height || width < 160 || height < 96 ||
                        frame.Length != width * height * 4) return 5;
                    phase = "check_synthetic_colors";
                    if (!IsColor(frame, (48 * width + 40) * 4, 203, 41, 70) ||
                        !IsColor(frame, (48 * width + 120) * 4, 29, 77, 191)) return 5;
                    phase = "keep_wgc_session";
                    var firstSession = source.TestSession;
                    source.Read(size.Width, size.Height, delegate { }, out width, out height);
                    if (firstSession == null || !Object.ReferenceEquals(firstSession, source.TestSession))
                        throw new InvalidOperationException("capture_session_restarted");
                    phase = "repaint_synthetic_window";
                    window.Invoke(new Action(delegate { window.LeftColor = Color.Gold; window.Refresh(); }));
                    bool changed = false;
                    var limit = System.Diagnostics.Stopwatch.StartNew();
                    while (limit.ElapsedMilliseconds < 2000 && !changed)
                    {
                        var newer = source.Read(size.Width, size.Height, delegate { }, out width, out height);
                        changed = newer != null && IsColor(newer, (48 * width + 40) * 4, 255, 215, 0);
                        if (!changed) Thread.Sleep(10);
                    }
                    if (!changed) throw new InvalidOperationException("missing_repaint");
                    phase = "reject_changed_dimensions";
                    try { source.Read(size.Width - 1, size.Height, delegate { }, out width, out height); return 5; }
                    catch (CaptureFailure e) { if (e.Code != 3) return 5; }
                    phase = "check_revocation";
                    int count = 0;
                    try
                    {
                        source.Read(size.Width, size.Height, delegate {
                            if (++count > 1) throw new CaptureFailure(4);
                        }, out width, out height);
                        return 5;
                    }
                    catch (CaptureFailure e) { if (e.Code != 4) return 5; }
                }
                Console.WriteLine("WGC HWND propio: colores RGBA, repintado con la misma sesion y cancelacion comprobados.");
                return 0;
            }
            catch (Exception exc)
            {
                Console.Error.WriteLine(phase + "/" + exc.GetType().Name + "/0x" + exc.HResult.ToString("X8"));
                var failure = exc as CaptureFailure;
                if (failure != null) Console.Error.WriteLine("codigo=" + failure.Code);
                if (exc.InnerException != null)
                    Console.Error.WriteLine(exc.InnerException.GetType().Name + "/0x" + exc.InnerException.HResult.ToString("X8"));
                return 5;
            }
            finally
            {
                if (handle != IntPtr.Zero && window != null && window.IsHandleCreated)
                    window.BeginInvoke(new Action(window.Close));
                ui.Join(1000);
                ready.Dispose();
            }
        }

        private static bool IsColor(byte[] frame, int pos, int r, int g, int b)
        {
            return Math.Abs(frame[pos] - r) <= 5 && Math.Abs(frame[pos + 1] - g) <= 5 &&
                   Math.Abs(frame[pos + 2] - b) <= 5 && frame[pos + 3] == 255;
        }
    }
}
#endif
