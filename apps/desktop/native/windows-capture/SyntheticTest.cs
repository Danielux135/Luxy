#if CAPTURE_TEST
using System;
using System.Drawing;
using System.Threading;
using System.Windows.Forms;

namespace Luxy.WindowsCapture
{
    internal static class SyntheticTest
    {
        private static int motionPaints;
        internal static int MotionPaints { get { return Volatile.Read(ref motionPaints); } }
        private class TestWindow : Form
        {
            protected override bool ShowWithoutActivation { get { return true; } }
            protected override CreateParams CreateParams
            {
                get { var p = base.CreateParams; p.ExStyle |= 0x08000000; return p; } // WS_EX_NOACTIVATE
            }
        }

        private sealed class Pattern : TestWindow
        {
            internal Color LeftColor = Color.FromArgb(203, 41, 70);
            internal Pattern()
            {
                FormBorderStyle = FormBorderStyle.None;
                // WGC requires an unowned top-level HWND. TestWindow still prevents activation.
                ShowInTaskbar = true;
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

        private sealed class MotionPattern : TestWindow
        {
            [System.Runtime.InteropServices.DllImport("winmm.dll")]
            private static extern uint timeBeginPeriod(uint period);
            [System.Runtime.InteropServices.DllImport("winmm.dll")]
            private static extern uint timeEndPeriod(uint period);
            [System.Runtime.InteropServices.DllImport("user32.dll")]
            private static extern bool SetWindowPos(IntPtr hwnd, IntPtr insertAfter, int x, int y, int w, int h, uint flags);
            private bool preciseTimer;
            private readonly bool visiblePattern;
            private int sequence;
            private int lastPainted = -1;
            [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
            private static extern int DwmFlush();
            [System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
            private static extern Microsoft.Win32.SafeHandles.SafeWaitHandle CreateWaitableTimerEx(
                IntPtr attributes, string name, uint flags, uint access);
            [System.Runtime.InteropServices.DllImport("kernel32.dll")]
            private static extern bool SetWaitableTimer(Microsoft.Win32.SafeHandles.SafeWaitHandle timer,
                ref long due, int period, IntPtr completion, IntPtr argument, bool resume);
            private volatile bool animate;
            private int paintPending;
            protected override CreateParams CreateParams
            {
                get { var p = base.CreateParams; p.ExStyle |= 0x20; return p; } // WS_EX_TRANSPARENT
            }
            internal MotionPattern(bool visible)
            {
                FormBorderStyle = FormBorderStyle.None;
                ShowInTaskbar = false;
                StartPosition = FormStartPosition.Manual;
                var desktop = SystemInformation.VirtualScreen;
                // Keep a compositor surface without taking focus, input or visibly covering other windows.
                Location = new Point(desktop.Left, desktop.Top);
                visiblePattern = visible;
                Opacity = 0;
                ClientSize = new Size(1920, 1080);
                DoubleBuffered = true;
            }
            protected override void OnShown(EventArgs e)
            {
                // DWM may clip an off-screen window's pixels. Place our complete real
                // surface behind the user's windows without activating or moving them.
                if (visiblePattern && SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x13))
                    Opacity = 1;
                preciseTimer = timeBeginPeriod(1) == 0;
                animate = true;
                var painter = new Thread(PaintOnCompositorUpdates);
                painter.IsBackground = true;
                painter.Start();
                base.OnShown(e);
            }
            private void PaintOnCompositorUpdates()
            {
                using (var timer = new AutoResetEvent(false))
                using (var handle = CreateWaitableTimerEx(IntPtr.Zero, null, 2, 0x1f0003))
                {
                long due = -80000; // Start in 8 ms; clock independent of WinForms WM_TIMER.
                bool highResolution = !handle.IsInvalid;
                if (highResolution) timer.SafeWaitHandle = new Microsoft.Win32.SafeHandles.SafeWaitHandle(handle.DangerousGetHandle(), false);
                while (animate)
                {
                    if (highResolution && SetWaitableTimer(handle, ref due, 0, IntPtr.Zero, IntPtr.Zero, false)) timer.WaitOne(50);
                    else if (DwmFlush() != 0) Thread.Sleep(8);
                    if (!animate || Interlocked.CompareExchange(ref paintPending, 1, 0) != 0) continue;
                    try { BeginInvoke(new Action(delegate {
                        if (animate) { sequence = (sequence + 1) & 255; Refresh(); }
                        Interlocked.Exchange(ref paintPending, 0);
                    })); }
                    catch (InvalidOperationException) { return; }
                }
                }
            }
            protected override void Dispose(bool disposing)
            {
                if (disposing)
                {
                    animate = false;
                    if (preciseTimer) { timeEndPeriod(1); preciseTimer = false; }
                }
                base.Dispose(disposing);
            }
            protected override void OnPaint(PaintEventArgs args)
            {
                int w = ClientSize.Width, h = ClientSize.Height;
                if (sequence != lastPainted)
                {
                    lastPainted = sequence;
                    Interlocked.Increment(ref motionPaints);
                }
                args.Graphics.Clear(Color.Navy);
                args.Graphics.FillRectangle(Brushes.Gold, sequence * w / 256, h / 2, w / 8, h / 2);
                for (int bit = 0; bit < 8; bit++)
                {
                    int left = bit * w / 8, right = (bit + 1) * w / 8;
                    bool set = (sequence & (1 << bit)) != 0;
                    args.Graphics.FillRectangle(set ? Brushes.White : Brushes.Black, left, 0, right - left, h / 4);
                    args.Graphics.FillRectangle(set ? Brushes.Black : Brushes.White, left, h / 4, right - left, h / 4);
                }
            }
        }

        internal static IntPtr OpenMotionWindow(bool visible = false)
        {
            var ready = new ManualResetEvent(false);
            IntPtr ownHandle = IntPtr.Zero;
            var ui = new Thread(delegate()
            {
                using (var target = new MotionPattern(visible))
                {
                    target.Shown += delegate { target.Refresh(); ownHandle = target.Handle; ready.Set(); };
                    Application.Run(target);
                }
            });
            ui.IsBackground = true; ui.SetApartmentState(ApartmentState.STA); ui.Start();
            if (!ready.WaitOne(3000) || ownHandle == IntPtr.Zero) throw new CaptureFailure(5);
            ready.Dispose();
            return ownHandle;
        }

        // Applies the production identity/topology checks, but the captured item is exclusively our HWND.
        internal static Action ValidateTestMonitor(IntPtr window)
        {
            var bounds = Screen.FromHandle(window).Bounds;
            return MonitorBinding.Resolve(bounds.X, bounds.Y, bounds.Width, bounds.Height).Validate;
        }

        internal static int CheckInFlightRevocation()
        {
#if CAPTURE_R4_BENCH
            // Historical comparison builds only exercise the motion window. r4 had no WaitForCopy.
            return 2;
#else
            var pending = new System.Threading.Tasks.TaskCompletionSource<bool>();
            int checks = 0;
            try
            {
                FrameSource.WaitForCopy(pending.Task, System.Diagnostics.Stopwatch.StartNew(), delegate {
                    if (++checks == 2) throw new CaptureFailure(4);
                });
            }
            catch (CaptureFailure failure) { return failure.Code == 4 && checks == 2 ? 0 : 5; }
            return 5;
#endif
        }

        internal static IntPtr OpenWireWindow()
        {
            var ready = new ManualResetEvent(false);
            IntPtr ownHandle = IntPtr.Zero;
            var ui = new Thread(delegate()
            {
                using (var target = new Pattern())
                using (var decoy = new TestWindow {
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

        internal static int CheckBorderConsent()
        {
            foreach (int status in new int[] { 0, 20, 21, 22, 23 })
            {
                foreach (bool refused in new bool[] { true, false })
                {
                    bool border = true, started = false;
                    int failure = 0;
                    try {
                        BorderlessCapture.Start(status, delegate { if (!refused) border = false; },
                            delegate { return border; }, delegate { started = true; });
                    } catch (CaptureFailure reason) { failure = reason.Code; }
                    if (started != (status == 0 && !refused) ||
                        failure != (status != 0 ? status : refused ? BorderlessCapture.Forbidden : 0) ||
                        (status != 0 && !border)) return 5;
                }
            }
            return 0;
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
                    if (Windows.Foundation.Metadata.ApiInformation.IsPropertyPresent(
                        "Windows.Graphics.Capture.GraphicsCaptureSession", "IsBorderRequired") && !firstSession.IsBorderRequired)
                        throw new InvalidOperationException("missing_system_border");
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
