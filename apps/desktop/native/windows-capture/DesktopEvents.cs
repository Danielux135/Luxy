using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace Luxy.WindowsCapture
{
    // The process owns no visible UI. A hidden top-level window receives broadcast
    // display changes as well as WTS notifications for its own interactive session.
    internal sealed class DesktopEvents : NativeWindow
    {
        [DllImport("wtsapi32.dll")] private static extern bool WTSRegisterSessionNotification(IntPtr hwnd, int scope);
        [DllImport("wtsapi32.dll")] private static extern bool WTSUnRegisterSessionNotification(IntPtr hwnd);
        private delegate void EventHook(IntPtr hook, uint eventId, IntPtr window, int obj,
            int child, uint thread, uint time);
        [DllImport("user32.dll")] private static extern IntPtr SetWinEventHook(uint first, uint last, IntPtr module,
            EventHook callback, uint process, uint thread, uint flags);
        [DllImport("user32.dll")] private static extern bool UnhookWinEvent(IntPtr hook);
        private const uint DesktopSwitch = 0x0020;
        private const int SessionChange = 0x02B1, DisplayChange = 0x007E;

        internal static void Arm()
        {
            var ready = new ManualResetEvent(false);
            bool started = false;
            var thread = new Thread(delegate()
            {
                var listener = new DesktopEvents();
                EventHook callback = delegate { Environment.Exit(4); };
                IntPtr hook = IntPtr.Zero;
                try
                {
                    listener.CreateHandle(new CreateParams {
                        Caption = "Luxy Capture", Style = unchecked((int)0x80000000), ExStyle = 0x80,
                        Width = 1, Height = 1
                    });
                    if (!WTSRegisterSessionNotification(listener.Handle, 0)) return;
                    hook = SetWinEventHook(DesktopSwitch, DesktopSwitch, IntPtr.Zero, callback, 0, 0, 0);
                    if (hook == IntPtr.Zero) return;
                    started = true;
                    ready.Set();
                    Application.Run();
                    // A terminated pump must never leave an unobserved capture alive.
                    Environment.Exit(4);
                }
                catch { if (started) Environment.Exit(4); }
                finally
                {
                    if (!started) ready.Set();
                    if (hook != IntPtr.Zero) UnhookWinEvent(hook);
                    if (listener.Handle != IntPtr.Zero)
                    {
                        WTSUnRegisterSessionNotification(listener.Handle);
                        listener.DestroyHandle();
                    }
                    GC.KeepAlive(callback);
                }
            });
            thread.SetApartmentState(ApartmentState.STA);
            thread.IsBackground = true;
            thread.Start();
            if (!ready.WaitOne(2500) || !started) throw new CaptureFailure(4);
            ready.Dispose();
        }

        internal static int ExitCodeForMessage(int message)
        {
            if (message == SessionChange) return 4;
            if (message == DisplayChange) return 3;
            return 0;
        }

        protected override void WndProc(ref Message m)
        {
            int code = ExitCodeForMessage(m.Msg);
            if (code != 0) Environment.Exit(code);
            base.WndProc(ref m);
        }
    }
}
