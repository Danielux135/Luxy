using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Threading;

namespace Luxy.WindowsCapture
{
    internal static class Program
    {
        private static readonly AutoResetEvent requested = new AutoResetEvent(false);
        private static readonly Stopwatch clock = Stopwatch.StartNew();
        private static int pending;
        private static int requestMode;
        private static readonly SharedFrames shared = new SharedFrames();
        private static long lastRequestBegan = -1;

#if CAPTURE_TEST
        private static bool wireTest;
        private static bool motionTest;
        private static bool visibleTest;
#endif

        [MTAThread]
        private static int Main(string[] args)
        {
            try
            {
                if (args.Length > 0 && args[0].StartsWith("--island-", StringComparison.Ordinal))
                    return IslandContext.Run(args);
                if (args.Length == 1 && args[0] == "--border-status") return BorderlessCapture.Status();
                if (args.Length == 1 && args[0] == "--prepare-borderless") return BorderlessCapture.Request();
#if CAPTURE_TEST
                if (args.Length == 1 && args[0] == "--self-test") return SyntheticTest.Run();
                if (args.Length == 1 && args[0] == "--test-border-consent") return SyntheticTest.CheckBorderConsent();
                if (args.Length == 1 && args[0] == "--test-stalled-copy") return SyntheticTest.CheckInFlightRevocation();
                if (args.Length == 1 && (args[0] == "--wire-self-test" || args[0] == "--wire-motion-test" || args[0] == "--wire-motion-visible-test"))
                {
                    wireTest = true;
                    visibleTest = args[0] == "--wire-motion-visible-test";
                    motionTest = visibleTest || args[0] == "--wire-motion-test";
                    args = new string[] { "--monitor", "0", "0", "160", "96" };
                }
#endif
                int x, y, w, h;
                if (args.Length != 5 || (args[0] != "--monitor" && args[0] != "--monitor-standard") || !Parse(args[1], out x) || !Parse(args[2], out y) ||
                    !Parse(args[3], out w) || !Parse(args[4], out h) || w < 1 || h < 1 || w > 16384 || h > 16384) return 2;
                if (!MonitorBinding.SetProcessDpiAwarenessContext(new IntPtr(-4))) return 5;
                bool systemBorder = args[0] == "--monitor-standard";
                var worker = new Thread(delegate() { Produce(x, y, w, h, systemBorder); });
                worker.IsBackground = true;
                worker.SetApartmentState(ApartmentState.MTA);
                worker.Start();
                using (var timer = new Timer(WatchDeadline, null, 100, 100))
                using (var input = Console.OpenStandardInput())
                {
                    for (;;)
                    {
                        int b = input.ReadByte();
                        if (b == -1) return 0;
#if CAPTURE_TEST
                        if (b == 3 && motionTest)
                        {
                            Console.Error.WriteLine("paints=" + SyntheticTest.MotionPaints.ToString(CultureInfo.InvariantCulture));
                            continue;
                        }
#endif
                        if (b >= 4 && b < 4 + SharedFrames.Count) { shared.Release(b - 4); continue; }
                        if ((b != 1 && b != 2) || Interlocked.CompareExchange(ref pending, 1, 0) != 0) return 2;
                        requestMode = b;
                        requested.Set();
                    }
                }
            }
            catch { return 5; }
        }

        private static bool Parse(string s, out int n)
        {
            return Int32.TryParse(s, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out n);
        }

        private static void WatchDeadline(object state)
        {
            long begin = Interlocked.Read(ref lastRequestBegan);
            if (begin < 0) return;
            if (clock.ElapsedMilliseconds - begin >= 5000) Environment.Exit(5);
            // A stalled reader must release the live WGC session even between requests.
            // Check the desktop independently of a blocked WGC/WinRT call.
            try { DesktopGuard.Validate(); }
            catch { Environment.Exit(4); }
        }

        private static void Produce(int x, int y, int w, int h, bool systemBorder)
        {
            try
            {
                Action validate = null;
                FrameSource source = null;
                using (var output = new BinaryWriter(Console.OpenStandardOutput()))
                try
                {
                    for (;;)
                    {
                        requested.WaitOne();
                        Interlocked.Exchange(ref lastRequestBegan, clock.ElapsedMilliseconds);
                        if (source == null)
                        {
                            DesktopGuard.Validate();
                            DesktopEvents.Arm();
#if CAPTURE_TEST
                            if (wireTest)
                            {
                                IntPtr window = motionTest ? SyntheticTest.OpenMotionWindow(visibleTest) : SyntheticTest.OpenWireWindow();
                                source = FrameSource.ForOwnWindow(window);
                                w = source.TestSize.Width; h = source.TestSize.Height;
                                validate = motionTest ? SyntheticTest.ValidateTestMonitor(window) : DesktopGuard.Validate;
                            }
                            else
#endif
                            {
                                var monitor = MonitorBinding.Resolve(x, y, w, h);
                                source = FrameSource.ForMonitor(monitor.Handle, systemBorder);
                                validate = monitor.Validate;
                            }
                        }
                        int width, height;
                        var frame = source.Read(w, h, validate, out width, out height, requestMode == 2 ? shared : null);
                        // Read has just revalidated the desktop and monitor before releasing the frame.
                        // The next request can arrive as soon as the reader receives these bytes.
                        // It is processed only after this response is finished.
                        Interlocked.Exchange(ref pending, 0);
                        output.Write(width); output.Write(height);
                        if (frame != null && frame.Length == 0)
                        {
                            output.Write(0xf0000000u + (uint)shared.LastSlot);
                            output.Write(shared.LastHandle.ToInt64());
                            output.Write(source.FrameTimeMicroseconds);
                        }
                        else
                        {
                            output.Write(frame == null ? 0 : frame.Length);
                            if (frame != null) output.Write(frame);
                        }
                        output.Flush();
                    }
                }
                finally { if (source != null) source.Dispose(); shared.Dispose(); }
            }
            catch (CaptureFailure problem) { Environment.Exit(problem.Code); }
            catch { Environment.Exit(5); }
        }
    }
}
